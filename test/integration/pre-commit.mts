import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');

function stagedCommitFixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'code-typing-commit-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const path of [
    '.githooks',
    '.gitignore',
    '.oxfmtrc.json',
    'oxlint.config.mts',
    'package.json',
    'patches',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'scripts',
  ]) {
    cpSync(join(root, path), join(cwd, path), { recursive: true });
  }
  const env = {
    ...process.env,
    PATH: `${join(root, '.tools/bin')}:${process.env.PATH}`,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const options = { cwd, env, encoding: 'utf8' };
  const git = (...args) => execFileSync('git', args, options);
  const commit = () =>
    new Promise((resolve) => {
      execFile('git', ['commit', '-m', 'Check staged files'], options, (error, stdout, stderr) => {
        resolve({ status: error ? error.code : 0, output: stdout + stderr });
      });
    });
  git('init', '-q');
  git('config', 'core.hooksPath', '.githooks');
  git('config', 'user.name', 'Hook Test');
  git('config', 'user.email', 'hook@example.test');
  writeFileSync(
    join(cwd, 'example.test.ts'),
    "import { expect, it } from 'vitest';\nimport { example } from './example.ts';\n\nit('exports one', () => expect(example, 'invalid example').toBe(1));\n"
  );
  const source = join(cwd, 'example.ts');
  return { source, git, commit };
}

const fixed = 'export const example = 1;\n';

async function rejectUnstagedFix(t, staged, ...diagnostics) {
  const { source, git, commit } = stagedCommitFixture(t);
  writeFileSync(source, staged);
  git('add', '.');
  writeFileSync(source, fixed);
  const { status, output } = await commit();
  assert.equal(status, 1, output);
  for (const message of diagnostics) assert.ok(output.includes(message), output);
  assert.equal(git('show', ':example.ts'), staged);
  assert.equal(readFileSync(source, 'utf8'), fixed);
  return { git, commit };
}

test('git commit checks the index, not unstaged fixes', { concurrency: true }, async (t) => {
  await Promise.all([
    t.test('checks staged Preact hooks alongside the default lint rules', (caseTest) =>
      rejectUnstagedFix(
        caseTest,
        `import { useState } from 'preact/hooks';

const unused = 1;
export function useRows(rows: string[]) {
  if (rows.length) return useState(rows.map(String));
  return null;
}
${fixed}`,
        'no-unused-vars',
        'rules-of-hooks',
        'rerender-lazy-state-init'
      )
    ),
    t.test('rejects a failing staged test, then commits the staged repair', async (caseTest) => {
      const { git, commit } = await rejectUnstagedFix(
        caseTest,
        'export const example = 0;\n',
        'invalid example'
      );
      git('add', 'example.ts');
      const { status, output } = await commit();
      assert.equal(status, 0, output);
      assert.equal(git('show', 'HEAD:example.ts'), fixed);
    }),
  ]);
});
