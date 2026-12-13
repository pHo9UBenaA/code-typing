import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { clearHistory, loadHistory, saveResult } from '../../src/data/indexeddb-history.js';

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));

it('retries idempotently and clears results with their checkpoints', async () => {
  const row = { id: 'one', fileKey: 'v1:key', segment: 1 };
  await saveResult(row);
  await saveResult(row);
  expect(await loadHistory()).toEqual([row]);
  await clearHistory();
  expect(await loadHistory()).toEqual([]);
});

it('does not report a write as saved when its transaction later aborts', async () => {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (row) {
    const request = put.call(this, row);
    request.onsuccess = () => this.transaction.abort();
    return request;
  });
  await expect(saveResult({ id: 'aborted' })).rejects.toThrow('aborted');
  expect(await loadHistory()).toEqual([]);
});

const opened = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Unexpected open connection'));
  });

it('releases a blocked upgrade after the other tab closes', async () => {
  const legacy = indexedDB.open('code-typing', 1);
  legacy.onupgradeneeded = () => legacy.result.createObjectStore('lessons', { keyPath: 'id' });
  const otherTab = await opened(legacy);
  try {
    await expect(loadHistory()).rejects.toThrow('Close other practice tabs and retry.');
  } finally {
    otherTab.close();
  }
  expect(await loadHistory()).toEqual([]);
  const upgraded = await opened(indexedDB.open('code-typing', 3));
  upgraded.close();
});

it('propagates a database version error instead of reporting empty history', async () => {
  const newer = await opened(indexedDB.open('code-typing', 3));
  newer.close();
  await expect(loadHistory()).rejects.toMatchObject({ name: 'VersionError' });
});

it('rejects if browser storage is unavailable', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await expect(saveResult({ id: 'unavailable' })).rejects.toThrow();
});
