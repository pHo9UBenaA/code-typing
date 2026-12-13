import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

const packages = JSON.stringify([{ dependencies: { demo: { version: '1.0.0' } } }]);

it.each([
  ['clean', packages, [{}], 0, 'No vulnerabilities found by OSV.'],
  ['findings', packages, [{ vulns: [{ id: 'OSV-test' }] }], 1, 'demo@1.0.0: OSV-test'],
  [
    'invalid response',
    packages,
    [],
    2,
    'OSV audit incomplete: OSV result count does not match queries',
  ],
  ['invalid stdin', '{', [], 2, 'OSV audit incomplete: Invalid JSON from pnpm'],
])(
  'reports %s through the CLI exit status and the appropriate stream',
  (_case, input, results, status, message) => {
    const stub = `globalThis.fetch = async () => Response.json(${JSON.stringify({ results })});`;
    const run = spawnSync(
      process.execPath,
      [
        `--import=data:text/javascript,${encodeURIComponent(stub)}`,
        'scripts/check-dependencies/osv.mts',
      ],
      { input, encoding: 'utf8' }
    );
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(status);
    expect(status === 2 ? run.stderr : run.stdout).toContain(message);
    expect(status === 2 ? run.stdout : run.stderr).toBe('');
  }
);
