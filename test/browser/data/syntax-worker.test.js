import { expect, it, vi } from 'vitest';
import coreURL from 'web-tree-sitter/web-tree-sitter.wasm?url';
import grammarURL from 'tree-sitter-javascript/tree-sitter-javascript.wasm?url';
import { loadRanges } from '../../../src/syntax/load.js';

it('loads the selected grammar in a real worker and rejects partial parses', async () => {
  await expect(loadRanges('/*x*/y;', 'javascript')).resolves.toEqual({
    comments: [[0, 5]],
    terminators: [[6, 7]],
  });
  await expect(loadRanges('let =', 'javascript')).rejects.toThrow('Analysis unavailable');
});

it('skips only Quint comments, preserving strings and optional declaration semicolons', async () => {
  const text = '// 🐈\nmodule M { val s = "//;"; /* tail */ }';
  const { comments, terminators } = await loadRanges(text, 'quint');
  expect(comments.map(([start, end]) => text.slice(start, end))).toEqual(['// 🐈', '/* tail */']);
  expect(terminators).toEqual([]);
});

it('returns ranges or a null failure through the worker message handler', async () => {
  const postMessage = vi.fn();
  vi.stubGlobal('self', { postMessage });
  await import('../../../src/syntax/worker.js');
  const parse = (text) =>
    self.onmessage({
      data: {
        text,
        language: 'javascript',
        coreURL,
        grammarURL,
      },
    });
  await parse('/*x*/y;');
  expect(postMessage).toHaveBeenLastCalledWith({ comments: [[0, 5]], terminators: [[6, 7]] });
  await parse('let =');
  expect(postMessage).toHaveBeenLastCalledWith(null);
});

it.each(['javascript', 'typescript', 'python', 'quint'])(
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
it('terminates a silent worker so a later practice can retry', async () => {
  const terminate = vi.fn();
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate;
      postMessage() {}
    }
  );
  vi.useFakeTimers();
  try {
    const result = expect(loadRanges('x', 'javascript')).rejects.toThrow('timed out');
    vi.advanceTimersByTime(30_000);
    await result;
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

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
