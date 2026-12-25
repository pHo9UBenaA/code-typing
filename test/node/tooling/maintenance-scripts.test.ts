import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import fc from 'fast-check';
import { afterEach, expect, it } from 'vitest';

const projectRoot = resolve(import.meta.dirname, '../../..');
const temporaryDirectories: string[] = [];

const fixture = () => {
  const cwd = mkdtempSync(join(realpathSync(tmpdir()), 'code-typing-scripts-'));
  temporaryDirectories.push(cwd);
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  const trace = join(cwd, 'trace');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TRACE: trace };
  const stub = (name: string, body: string) =>
    writeFileSync(join(bin, name), `#!/bin/sh\nset -eu\n${body}\n`, { mode: 0o755 });
  return { cwd, bin, env, trace, stub };
};

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' });
const run = (cwd: string, env: NodeJS.ProcessEnv, script: string, ...args: string[]) =>
  spawnSync('/bin/bash', [resolve(projectRoot, script), ...args], { cwd, env, encoding: 'utf8' });

it('rejects a corrupt Quint archive without replacing an existing grammar', () => {
  const { cwd, env, stub } = fixture();
  const directory = join(cwd, '.cache/grammars');
  mkdirSync(directory, { recursive: true });
  const grammar = join(directory, 'tree-sitter-quint.wasm');
  writeFileSync(grammar, 'previous');
  stub('curl', 'while [ "$1" != -o ]; do shift; done; printf corrupt > "$2"');
  const result = run(
    cwd,
    { ...env, XDG_CACHE_HOME: cwd },
    'scripts/setup-quint-grammar.sh',
    '--rebuild'
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/SHA-256 mismatch for .*source\.tar\.gz/);
  expect(readFileSync(grammar, 'utf8')).toBe('previous');
});

const scanner = (command: 'dir' | 'filesystem') => `
if [ "\${1-}" = --help ]; then
  printf '%s\\n' '${command === 'dir' ? 'dir' : 'filesystem (fs)'}'
  exit 0
fi
printf '%s\\0' "$@" >> "$TRACE"
`;

const trackedArguments = (trace: string) => readFileSync(trace, 'utf8').split('\0').slice(0, -1);

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

it.each(['dir', 'filesystem'] as const)('passes only intact tracked filenames to %s', (command) => {
  const suffix = fc.array(fc.constantFrom('a', ' ', '\n', '\t', '-', 'é', '\\'), { maxLength: 8 });
  fc.assert(
    fc.property(fc.array(suffix, { minLength: 5, maxLength: 20 }), (suffixes) => {
      const { cwd, env, trace, stub } = fixture();
      stub('betterleaks', scanner(command));
      git(cwd, 'init', '-q');
      const tracked = suffixes.map((chars, i) => `-${i} \n${chars.join('')}.txt`);
      for (const path of tracked) writeFileSync(join(cwd, path), 'tracked');
      writeFileSync(join(cwd, 'untracked.txt'), 'untracked');
      git(cwd, 'add', '--', ...tracked);
      expect(run(cwd, env, 'scripts/check-secrets.sh').status).toBe(0);
      expect(trackedArguments(trace)).toEqual([
        command,
        '--no-banner',
        '--redact',
        '--',
        ...tracked.toSorted(),
      ]);
    }),
    { numRuns: 4 }
  );
});

it('does not scan an untracked directory replacing a tracked file', () => {
  const { cwd, env, trace, stub } = fixture();
  stub('betterleaks', scanner('dir'));
  git(cwd, 'init', '-q');
  const tracked = join(cwd, 'tracked');
  writeFileSync(tracked, 'tracked');
  git(cwd, 'add', '--', 'tracked');
  rmSync(tracked);
  mkdirSync(tracked);
  writeFileSync(join(tracked, 'untracked.txt'), 'untracked');

  expect(run(cwd, env, 'scripts/check-secrets.sh').status).toBe(0);
  expect(() => readFileSync(trace)).toThrow(/ENOENT/);
});

it('does not scan the working directory after a failed Git listing', () => {
  const { cwd, env, trace, stub } = fixture();
  stub('git', "printf 'fatal: index unavailable\\n' >&2; exit 128");
  stub('betterleaks', scanner('dir'));
  const result = run(cwd, env, 'scripts/check-secrets.sh');
  expect(result.status).toBe(128);
  expect(result.stderr).toContain('index unavailable');
  expect(() => readFileSync(trace)).toThrow(/ENOENT/);
});

it('fails with an installation hint when Betterleaks is missing', () => {
  const { cwd, bin, env } = fixture();
  const result = run(cwd, { ...env, PATH: bin }, 'scripts/check-secrets.sh');
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('pnpm setup:betterleaks');
});

it('uses a Git history range and rejects options and malformed revisions', () => {
  const { cwd, env, trace, stub } = fixture();
  stub('betterleaks', scanner('dir'));
  const base = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  const result = run(cwd, env, 'scripts/check-secrets.sh', 'history', '--all', head);
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('Usage:');
  expect(run(cwd, env, 'scripts/check-secrets.sh', 'history', base, head).status).toBe(0);
  expect(trackedArguments(trace)).toEqual([
    'git',
    '--no-banner',
    '--redact',
    `--log-opts=--diff-merges=first-parent ${base}..${head}`,
    '.',
  ]);
});

it('attempts both dependency audits but does not query OSV after a failed listing', () => {
  const { cwd, env, trace, stub } = fixture();
  mkdirSync(join(cwd, 'scripts/check-dependencies'), { recursive: true });
  cpSync(
    join(projectRoot, 'scripts/check-dependencies/osv.sh'),
    join(cwd, 'scripts/check-dependencies/osv.sh')
  );
  stub(
    'pnpm',
    `
    printf '%s\\n' "$1" >> "$TRACE"
    if [ "$1" = list ]; then printf '[{}]\\n'; fi
    exit 1
  `
  );
  stub('node', 'echo unexpected-node >> "$TRACE"');
  const result = run(cwd, env, 'scripts/check-dependencies/run.sh');
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('pnpm could not list locked dependencies');
  expect(readFileSync(trace, 'utf8').trim().split('\n').toSorted()).toEqual(['audit', 'list']);
});

it('continues the local Actions lint after a tool fails', () => {
  const { cwd, env, trace, stub } = fixture();
  mkdirSync(join(cwd, '.github/workflows'), { recursive: true });
  const workflow = join(cwd, '.github/workflows/with spaces.yaml');
  writeFileSync(workflow, 'name: fixture\n');
  stub('ghalint', 'echo ghalint >> "$TRACE"; exit 1');
  stub(
    'zizmor',
    'test -z "${ZIZMOR_OFFLINE-}${ZIZMOR_NO_ONLINE_AUDITS-}"; echo zizmor >> "$TRACE"'
  );
  stub('actionlint', 'printf "actionlint\\n%s\\n" "$1" >> "$TRACE"');
  stub('shellcheck', ':');
  const result = run(
    cwd,
    { ...env, GH_TOKEN: 'fixture', ZIZMOR_OFFLINE: '1', ZIZMOR_NO_ONLINE_AUDITS: '1' },
    'scripts/lint-actions.sh'
  );
  expect(result.status).toBe(1);
  const calls = readFileSync(trace, 'utf8').trim().split('\n');
  expect(calls.toSorted()).toEqual(['ghalint', 'zizmor', 'actionlint', workflow].toSorted());
  expect(result.stdout).not.toContain('All GitHub Actions checks passed.');
});
