import { playwright } from '@vitest/browser-playwright';
import { configDefaults, defineConfig } from 'vitest/config';

const browserTests = [
  'test/ui/**/*.test.js',
  'test/data/{indexeddb-history,library,syntax-worker}.test.js',
  'test/practice/syntax.test.js',
];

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
        test: { name: 'node', exclude: [...configDefaults.exclude, ...browserTests] },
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
          include: browserTests,
          setupFiles: ['test/browser-setup.js'],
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
