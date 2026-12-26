import coreURL from 'web-tree-sitter/web-tree-sitter.wasm?url';
import javascript from 'tree-sitter-javascript/tree-sitter-javascript.wasm?url';
import typescript from 'tree-sitter-typescript/tree-sitter-typescript.wasm?url';
import python from 'tree-sitter-python/tree-sitter-python.wasm?url';
import quint from 'virtual:tree-sitter-quint.wasm?url';

import type { Analysis } from './analyze.ts';
import type { LessonLanguage } from './languages.ts';

export type AnalysisRequest = {
  text: string;
  language: LessonLanguage;
  coreURL: string;
  grammarURL: string;
};

const grammars = { javascript, typescript, python, quint };

export async function loadRanges(text: string, language: LessonLanguage) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Analysis>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Syntax analysis timed out')), 30_000);
      worker.onerror = reject;
      worker.onmessage = ({ data }: MessageEvent<Analysis | null>) =>
        data ? resolve(data) : reject(new Error('Analysis unavailable'));
      worker.postMessage({
        text,
        language,
        coreURL,
        grammarURL: grammars[language],
      } satisfies AnalysisRequest);
    });
  } finally {
    clearTimeout(timeout);
    worker.terminate();
  }
}
