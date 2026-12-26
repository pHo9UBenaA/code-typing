import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

type LockedPackage = { name: string; version: string };
type OsvQuery = {
  package: { ecosystem: 'npm'; name: string };
  version: string;
  page_token?: string;
};

const auditTimeoutMs = 60_000;
const maxResponseBytes = 4 * 1024 * 1024;
const batchSize = 100;
const maxPages = 100;
const maxPageTokenLength = 4096;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const requireObject = (value: unknown): Record<string, unknown> => {
  if (!isObject(value)) throw new Error('Expected a JSON object');
  return value;
};

const requireArray = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new Error('Expected a JSON array');
  return value;
};

const parseJson = (json: string, source: string): unknown => {
  try {
    return JSON.parse(json);
  } catch {
    throw new Error(`Invalid JSON from ${source}`);
  }
};

const escapeLogText = (value: string): string =>
  stripVTControlCharacters(value)
    .replaceAll('::', '\\u{3a}\\u{3a}')
    .replace(/[\p{Cc}\p{Cf}]/gu, (character) => `\\u{${character.codePointAt(0)?.toString(16)}}`);

const parseLockedPackage = (alias: string, entry: Record<string, unknown>): LockedPackage => {
  const name = entry.from === undefined ? alias : entry.from;
  const version = entry.version;
  const validName =
    typeof name === 'string' &&
    name.length <= 214 &&
    /^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/.test(name);
  const validVersion =
    typeof version === 'string' &&
    version.length <= 256 &&
    /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version);
  if (!validName || !validVersion) throw new Error('Unsupported locked package name or version');
  return { name, version };
};

const readLockedPackages = (input: unknown): LockedPackage[] => {
  const pending = requireArray(input).map(requireObject);
  const packages = new Map<string, LockedPackage>();
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      if (node[group] === undefined) continue;
      for (const [alias, value] of Object.entries(requireObject(node[group]))) {
        const entry = requireObject(value);
        const pkg = parseLockedPackage(alias, entry);
        packages.set(`${pkg.name}@${pkg.version}`, pkg);
        pending.push(entry);
      }
    }
  }
  if (packages.size === 0) throw new Error('No locked packages found');
  return [...packages.values()];
};

const queryOsv = async (
  queries: readonly OsvQuery[],
  signal: AbortSignal,
  request: typeof fetch
): Promise<unknown[]> => {
  // Do not send the lockfile or paths from pnpm's dependency report.
  const response = await request('https://api.osv.dev/v1/querybatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ queries }),
    redirect: 'error',
    credentials: 'omit',
    signal,
  });
  if (
    response.status !== 200 ||
    !response.headers.get('content-type')?.includes('application/json')
  ) {
    await response.body?.cancel();
    throw new Error(`Unexpected OSV response (HTTP ${response.status})`);
  }
  if (!response.body) throw new Error('Empty OSV response');

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxResponseBytes) throw new Error('OSV response exceeds 4 MiB');
    chunks.push(chunk);
  }
  const report = requireObject(parseJson(Buffer.concat(chunks).toString('utf8'), 'OSV'));
  if ('error' in report) throw new Error('OSV returned an error');
  const results = requireArray(report.results);
  if (results.length !== queries.length) throw new Error('OSV result count does not match queries');
  return results;
};

const parseOsvResult = (value: unknown) => {
  const result = requireObject(value);
  if (Object.keys(result).some((key) => key !== 'vulns' && key !== 'next_page_token')) {
    throw new Error('Unexpected OSV query result');
  }
  const vulnerabilities = requireArray(result.vulns === undefined ? [] : result.vulns);
  const ids = vulnerabilities.map((value) => {
    const id = requireObject(value).id;
    if (typeof id !== 'string' || !id.trim()) throw new Error('Missing OSV vulnerability ID');
    return id;
  });
  const nextPageToken = result.next_page_token === undefined ? '' : result.next_page_token;
  if (typeof nextPageToken !== 'string') throw new Error('Invalid OSV pagination token');
  return { ids, nextPageToken };
};

const scanBatch = async (
  queries: OsvQuery[],
  signal: AbortSignal,
  request: typeof fetch
): Promise<Set<string>> => {
  const findings = new Set<string>();
  const seenTokens = new Set<string>();
  let pending = queries;
  for (let page = 0; pending.length > 0; page++) {
    if (page >= maxPages) throw new Error('Too many OSV pages');
    const results = await queryOsv(pending, signal, request);
    const next: OsvQuery[] = [];
    for (const [index, query] of pending.entries()) {
      const value = results[index];
      const identity = `${query.package.name}@${query.version}`;
      const { ids, nextPageToken } = parseOsvResult(value);
      for (const id of ids) findings.add(`${identity}: ${escapeLogText(id)}`);
      if (!nextPageToken) continue;
      const tokenKey = `${identity}:${nextPageToken}`;
      if (nextPageToken.length > maxPageTokenLength || seenTokens.has(tokenKey)) {
        throw new Error('Invalid OSV pagination');
      }
      seenTokens.add(tokenKey);
      next.push({ ...query, page_token: nextPageToken });
    }
    pending = next;
  }
  return findings;
};

export const auditDependencies = async (
  input: unknown,
  request: typeof fetch = fetch
): Promise<string[]> => {
  const packages = readLockedPackages(input);
  const signal = AbortSignal.timeout(auditTimeoutMs);
  const findings: string[] = [];
  for (let offset = 0; offset < packages.length; offset += batchSize) {
    const queries: OsvQuery[] = packages
      .slice(offset, offset + batchSize)
      .map(({ name, version }) => ({
        package: { ecosystem: 'npm', name },
        version,
      }));
    findings.push(...(await scanBatch(queries, signal, request)));
  }
  return findings;
};

if (import.meta.main) {
  try {
    const findings = await auditDependencies(parseJson(readFileSync(0, 'utf8'), 'pnpm'));
    if (findings.length === 0) {
      console.log('No vulnerabilities found by OSV.');
    } else {
      console.log(`OSV found ${findings.length} vulnerability entries:`);
      for (const finding of findings) console.log(`  - ${finding}`);
      process.exitCode = 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`OSV audit incomplete: ${escapeLogText(message)}`);
    process.exitCode = 2;
  }
}
