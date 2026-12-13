import coreURL from 'web-tree-sitter/web-tree-sitter.wasm?url';
import javascript from 'tree-sitter-javascript/tree-sitter-javascript.wasm?url';
import typescript from 'tree-sitter-typescript/tree-sitter-typescript.wasm?url';
import python from 'tree-sitter-python/tree-sitter-python.wasm?url';

const grammars = { javascript, typescript, python };

export async function loadRanges(text, language) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      worker.onerror = reject;
      worker.onmessage = ({ data }) =>
        data ? resolve(data) : reject(new Error('Analysis unavailable'));
      worker.postMessage({ text, language, coreURL, grammarURL: grammars[language] });
    });
  } finally {
    worker.terminate();
  }
}
