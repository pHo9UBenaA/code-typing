import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  optimizeDeps: {
    rolldownOptions: { transform: { jsx: { importSource: 'preact' } } },
  },
  build: { rolldownOptions: { input: ['index.html', 'lessons.html', 'lesson.html'] } },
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
          include: ['test/browser/**/*.test.{js,ts}'],
          setupFiles: ['test/browser/setup.js'],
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
      thresholds: { perFile: true, statements: 85, branches: 85, functions: 85, lines: 85 },
    },
  },
});
