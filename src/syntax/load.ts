import coreURL from 'web-tree-sitter/web-tree-sitter.wasm?url';
import javascript from 'tree-sitter-javascript/tree-sitter-javascript.wasm?url';
import typescript from 'tree-sitter-typescript/tree-sitter-typescript.wasm?url';
import python from 'tree-sitter-python/tree-sitter-python.wasm?url';
import quint from 'virtual:tree-sitter-quint.wasm?url';

const grammars = { javascript, typescript, python, quint };

export async function loadRanges(text, language) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let timeout;
  try {
    return await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Syntax analysis timed out')), 30_000);
      worker.onerror = reject;
      worker.onmessage = ({ data }) =>
        data ? resolve(data) : reject(new Error('Analysis unavailable'));
      worker.postMessage({ text, language, coreURL, grammarURL: grammars[language] });
    });
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}
