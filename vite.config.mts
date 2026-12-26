import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import type retry from './test/formal/retry.json';

declare module 'vitest' {
  interface ProvidedContext {
    progressTraces: Record<string, typeof retry>;
  }
}

const quintGrammar = {
  name: 'quint-grammar',
  resolveId(id: string) {
    if (id !== 'virtual:tree-sitter-quint.wasm?url') return undefined;
    execFileSync('bash', ['scripts/setup-quint-grammar.sh'], { stdio: 'inherit' });
    return join(import.meta.dirname, '.cache/grammars/tree-sitter-quint.wasm') + '?url';
  },
};

function parseStep(step: unknown) {
  if (
    !step ||
    typeof step !== 'object' ||
    !('event' in step) ||
    typeof step.event !== 'string' ||
    !('state' in step)
  )
    throw new Error('Invalid Quint step');
  const { event, state } = step;
  if (
    !state ||
    typeof state !== 'object' ||
    !('done' in state) ||
    typeof state.done !== 'boolean' ||
    !('scored' in state) ||
    typeof state.scored !== 'boolean' ||
    !('pending' in state) ||
    typeof state.pending !== 'string'
  )
    throw new Error('Invalid Quint state');
  return { event, done: state.done, scored: state.scored, pending: state.pending };
}

function progressTraces(directory: string | undefined): Record<string, typeof retry> {
  if (!directory) return {};
  const names = ['retryTest', ...Array.from({ length: 8 }, (_, i) => `run-${i}`)];
  return Object.fromEntries(
    names.map((name) => {
      const trace: unknown = JSON.parse(readFileSync(join(directory, `${name}.json`), 'utf8'));
      if (
        !trace ||
        typeof trace !== 'object' ||
        !('states' in trace) ||
        !Array.isArray(trace.states)
      )
        throw new Error(`Invalid Quint trace: ${name}`);
      return [name, trace.states.map(parseStep)];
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
