import { expect, inject, it, vi } from 'vitest';
import { loadHistory, saveResult } from '../../../src/data/indexeddb-history.js';
import { getSource, registerSource, resetProgress } from '../../../src/data/library.js';
import { fileProgress } from '../../../src/practice/progress.js';
import retry from '../../formal/retry.json';

function abortNextWrite() {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (row) {
    const request = put.call(this, row);
    request.onsuccess = () => this.transaction.abort();
    return request;
  });
}

async function replay(trace) {
  let current = await registerSource({ name: 'one.txt', text: 'x' });
  let pending;
  const saved = [];
  for (const [index, { event, ...state }] of trace.entries()) {
    if (event === 'finish') {
      pending = { id: String(index), fileKey: current.id, revision: current.revision, segment: 0 };
    } else if (event === 'reset') {
      await resetProgress(current);
    } else if (event === 'fail') {
      abortNextWrite();
      await expect(saveResult(pending)).rejects.toThrow('aborted');
    } else if (event === 'save') {
      await saveResult(pending);
      saved.push(pending);
      pending = undefined;
    } else if (event !== 'init') throw new Error(`Unknown event: ${event}`);

    const history = await loadHistory();
    current = await getSource(current.id);
    const progress = fileProgress(history, current.id, [{ sourceIndex: 0 }], current.revision);
    const status = pending?.revision === current.revision ? 'current' : 'stale';
    const context = `Step ${index}: ${event}`;
    expect(history, context).toEqual(expect.arrayContaining(saved));
    expect(history, context).toHaveLength(saved.length);
    expect(
      {
        pending: pending ? status : 'none',
        done: progress.completed === 1,
        scored: history.length > 0,
      },
      context
    ).toEqual(state);
    expect(progress.firstUnfinished, context).toBe(state.done ? -1 : 0);
  }
}

it('covers every adjacent pair of idle and pending save transitions across resets', async () => {
  await replay(retry);
  const edges = retry.slice(1).map(({ event }, i) => {
    if (event !== 'reset') return event;
    return retry[i].pending === 'none' ? 'idleReset' : 'pendingReset';
  });
  const pairs = new Set(edges.slice(1).map((edge, i) => `${edges[i]} → ${edge}`));
  const idle = ['finish', 'idleReset'];
  const pending = ['save', 'fail', 'pendingReset'];
  for (const edge of [...idle, ...pending]) {
    const next = edge === 'save' || edge === 'idleReset' ? idle : pending;
    for (const successor of next) expect(pairs).toContain(`${edge} → ${successor}`);
  }
});

for (const [name, trace] of Object.entries(inject('progressTraces') ?? {})) {
  it(`replays Quint ${name}`, async () => {
    if (name === 'retryTest') expect(trace).toEqual(retry);
    else await replay(trace);
  });
}
