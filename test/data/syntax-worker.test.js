import { expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
import { loadRanges } from '../../src/syntax/load.js';

it('analyzes only explicitly selected syntax in a worker and reports parse failure without partial ranges', async () => {
  const postMessage = vi.fn();
  vi.stubGlobal('self', { postMessage });
  await import('../../src/syntax/worker.js');
  const parse = (text) =>
    self.onmessage({
      data: {
        text,
        language: 'javascript',
        coreURL: resolve('node_modules/web-tree-sitter/web-tree-sitter.wasm'),
        grammarURL: resolve('node_modules/tree-sitter-javascript/tree-sitter-javascript.wasm'),
      },
    });
  await parse('/*x*/y;');
  expect(postMessage).toHaveBeenLastCalledWith({ comments: [[0, 5]], terminators: [[6, 7]] });
  await parse('let =');
  expect(postMessage).toHaveBeenLastCalledWith(null);
});

it.each(['javascript', 'typescript', 'python'])(
  'sends only the %s grammar URL and releases the worker',
  async (language) => {
    let worker;
    class FakeWorker {
      constructor() {
        worker = this;
      }
      postMessage = vi.fn();
      terminate = vi.fn();
    }
    vi.stubGlobal('Worker', FakeWorker);
    const pending = loadRanges('x', language);
    expect(worker.postMessage).toHaveBeenCalledWith({
      text: 'x',
      language,
      coreURL: expect.stringContaining('web-tree-sitter.wasm'),
      grammarURL: expect.stringContaining(`tree-sitter-${language}.wasm`),
    });
    const ranges = { comments: [], terminators: [] };
    worker.onmessage({ data: ranges });
    await expect(pending).resolves.toEqual(ranges);
    expect(worker.terminate).toHaveBeenCalledOnce();
  }
);
it.each(['parse', 'worker'])('releases the worker on %s failure', async (failure) => {
  let worker;
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        worker = this;
      }
      postMessage() {}
      terminate = vi.fn();
    }
  );
  const pending = loadRanges('broken', 'python');
  if (failure === 'parse') worker.onmessage({ data: null });
  else worker.onerror(new Error('Network failure'));
  await expect(pending).rejects.toThrow(
    failure === 'parse' ? 'Analysis unavailable' : 'Network failure'
  );
  expect(worker.terminate).toHaveBeenCalledOnce();
});
