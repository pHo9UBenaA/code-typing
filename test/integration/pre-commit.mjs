import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');

test('git commit checks the index, not unstaged fixes, before creating a commit', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'code-typing-commit-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const path of [
    '.githooks',
    '.gitignore',
    '.oxfmtrc.json',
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
  const commit = () => spawnSync('git', ['commit', '-m', 'Check staged files'], options);
  git('init', '-q');
  git('config', 'core.hooksPath', '.githooks');
  git('config', 'user.name', 'Hook Test');
  git('config', 'user.email', 'hook@example.test');
  writeFileSync(
    join(cwd, 'example.test.ts'),
    "import { expect, it } from 'vitest';\nimport { example } from './example.ts';\n\nit('exports one', () => expect(example, 'invalid example').toBe(1));\n"
  );
  const source = join(cwd, 'example.ts');
  const fixed = 'export const example = 1;\n';
  for (const [staged, diagnostic] of [
    [`const unused = 1;\n${fixed}`, 'no-unused-vars'],
    ['export const example = 0;\n', 'invalid example'],
  ]) {
    writeFileSync(source, staged);
    git('add', '.');
    writeFileSync(source, fixed);
    const result = commit();
    const output = result.stdout + result.stderr;
    assert.equal(result.status, 1, output);
    assert.ok(output.includes(diagnostic), output);
    assert.equal(git('show', ':example.ts'), staged);
    assert.equal(readFileSync(source, 'utf8'), fixed);
  }
  git('add', 'example.ts');
  const result = commit();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(git('show', 'HEAD:example.ts'), fixed);
});
