import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const quintGrammar = {
  name: 'quint-grammar',
  resolveId(id) {
    if (id !== 'virtual:tree-sitter-quint.wasm?url') return;
    execFileSync('bash', ['scripts/setup-quint-grammar.sh'], { stdio: 'inherit' });
    return join(import.meta.dirname, '.cache/grammars/tree-sitter-quint.wasm') + '?url';
  },
};

function progressTraces(directory) {
  if (!directory) return {};
  const names = ['retryTest', ...Array.from({ length: 8 }, (_, i) => `run-${i}`)];
  return Object.fromEntries(
    names.map((name) => {
      const { states } = JSON.parse(readFileSync(join(directory, `${name}.json`), 'utf8'));
      return [name, states.map(({ event, state }) => ({ event, ...state }))];
    })
  );
}

export default defineConfig({
  base: './',
  plugins: [quintGrammar],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  optimizeDeps: {
    rolldownOptions: { transform: { jsx: { importSource: 'preact' } } },
  },
  build: { rolldownOptions: { input: ['index.html', 'lesson.html'] } },
  test: {
    maxWorkers: '50%',
    restoreMocks: true,
    unstubGlobals: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['test/node/**/*.test.{js,ts}'],
          benchmark: { include: ['test/bench/**/*.bench.{js,ts}'] },
        },
      },
      {
        extends: true,
        optimizeDeps: {
          include: [
            'fast-check',
            'preact',
            'preact/hooks',
            'preact/jsx-dev-runtime',
            'web-tree-sitter',
          ],
        },
        test: {
          name: 'browser',
          provide: { progressTraces: progressTraces(process.env.QUINT_TRACES) },
          include: ['test/browser/**/*.test.{js,ts}'],
          setupFiles: ['test/browser/setup.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['{src,scripts}/**/*.{js,jsx,mjs,ts,tsx,mts}'],
      thresholds: { perFile: true, statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
