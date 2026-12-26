import { decodeSource, maxSourceBytes, SourceError } from '../practice/source.ts';

type Repository = {
  owner: string;
  repo: string;
  root: string;
  api: string;
  path: string[];
  encodedPath: string[];
};
type Link = Repository & ({ kind: 'tree'; sha?: string } | { kind: 'blob'; sha: string });
type GitBlob = { type: 'blob'; path: string; sha: string; size: number };
type GitTree = { type: 'tree'; path: string; sha: string };
export type GitHubFile = {
  name: string;
  url: string;
  load: () => Promise<{ type: 'file'; name: string; text: string; permalink: string }>;
};
export type GitHubFolder = {
  name: string;
  children: GitHubEntry[] | null;
  load?: () => Promise<GitHubEntry[]>;
};
export type GitHubEntry = GitHubFile | GitHubFolder;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const fullSha = /^[a-f\d]{40}$/i;
const invalidLink = 'Enter a public GitHub repository URL or a full commit permalink.';
const invalidTree = 'GitHub did not return a complete, verifiable tree.';
const notRegular = 'This path is not a verified regular file or directory.';
const mismatch = 'The response does not match the pinned file.';

export function parseGitHubLink(input: string): Link {
  const match =
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/([^?#]*))?(?:#L\d+(?:-L\d+)?)?$/i.exec(
      input.trim()
    );
  if (!match) throw new SourceError(invalidLink);
  const [, owner, repo, rest = ''] = match;
  if (!owner || !repo || [owner, repo].some((name) => /^\.{1,2}$/.test(name)))
    throw new SourceError(invalidLink);
  const root = `https://github.com/${owner}/${repo}`;
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const repository = { owner, repo, root, api };
  if (!rest) return { ...repository, kind: 'tree', path: [], encodedPath: [] };
  const [kind, sha, ...encoded] = rest.replace(/\/$/, '').split('/');
  if (
    (kind !== 'tree' && kind !== 'blob') ||
    !sha ||
    !fullSha.test(sha) ||
    (kind === 'blob' && !encoded.length)
  )
    throw new SourceError(invalidLink);
  let path;
  try {
    path = encoded.map(decodeURIComponent);
  } catch {
    throw new SourceError(invalidLink);
  }
  if (!path.every(validName)) throw new SourceError(invalidLink);
  return { ...repository, kind, sha: sha.toLowerCase(), path, encodedPath: encoded };
}

export function isPinnedGitHubFile(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const { root, kind, sha, path } = parseGitHubLink(value);
    return (
      kind === 'blob' && value === `${root}/blob/${sha}/${path.map(encodeURIComponent).join('/')}`
    );
  } catch {
    return false;
  }
}

function validName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    !/[/\\\p{Cc}]/u.test(name) &&
    name !== '.' &&
    name !== '..'
  );
}

const names = new Intl.Collator('en', { numeric: true });
function compareEntries(a: GitHubEntry, b: GitHubEntry) {
  const aFile = 'url' in a;
  const bFile = 'url' in b;
  if (aFile !== bFile) return aFile ? 1 : -1;
  return names.compare(a.name, b.name);
}

function verifiedEntry(entry: unknown, name: unknown): GitBlob | GitTree | null {
  if (
    !isRecord(entry) ||
    !validName(name) ||
    typeof entry.sha !== 'string' ||
    !fullSha.test(entry.sha)
  )
    return null;
  if (entry.type === 'tree' && entry.mode === '040000')
    return { type: 'tree', path: name, sha: entry.sha };
  if (
    entry.type === 'blob' &&
    (entry.mode === '100644' || entry.mode === '100755') &&
    typeof entry.size === 'number' &&
    Number.isSafeInteger(entry.size) &&
    entry.size >= 0
  )
    return { type: 'blob', path: name, sha: entry.sha, size: entry.size };
  return null;
}

async function verifiedText(response: Response, entry: GitBlob) {
  if (!response.body) throw new SourceError(mismatch);
  const reader = response.body.getReader();
  const bytes = new Uint8Array(entry.size);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > bytes.length) {
      await reader.cancel();
      throw new SourceError(mismatch);
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== bytes.length) throw new SourceError(mismatch);
  const gitBlob = new Blob([`blob ${entry.size}\0`, bytes]);
  const digest = await crypto.subtle.digest('SHA-1', await gitBlob.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(
    ''
  );
  if (hex !== entry.sha) throw new SourceError(mismatch);
  const text = decodeSource(bytes);
  if (/^version https:\/\/git-lfs\.github\.com\/spec\/v1(?:\n|$)/.test(text))
    throw new SourceError('Git LFS pointers cannot be used for practice.');
  return text;
}

async function isRateLimited(response: Response) {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  if (response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0')
    return true;
  // A secondary limit need not exhaust the primary quota or include Retry-After.
  return /rate limit/i.test(await response.text());
}

export class RateLimitError extends SourceError {
  readonly retryAt: number;
  constructor(retryAt: number) {
    super('GitHub rate limit reached. Try again after {time}.');
    this.retryAt = retryAt;
  }
}

function retryDeadline(headers: Headers, now: number) {
  const retry = headers.get('retry-after') ?? '';
  const deadline = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry);
  const reset =
    headers.get('x-ratelimit-remaining') === '0'
      ? Number(headers.get('x-ratelimit-reset')) * 1000
      : 0;
  return Math.max(
    Number.isFinite(deadline) ? deadline : now + 60_000,
    Number.isFinite(reset) ? reset : 0
  );
}

export function createGitHubImporter(fetchResource = fetch, now = Date.now) {
  let retryAt = 0;
  async function request(url: string, accept = 'application/vnd.github+json') {
    if (retryAt > now()) throw new RateLimitError(retryAt);
    const response = await fetchResource(url, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: accept },
      signal: AbortSignal.timeout(30_000),
    });
    if (await isRateLimited(response)) {
      retryAt = retryDeadline(response.headers, now());
      throw new RateLimitError(retryAt);
    }
    if (!response.ok) throw new SourceError('This public GitHub resource is unavailable.');
    return response;
  }
  const json = async (url: string): Promise<unknown> => (await request(url)).json();
  function listing(api: string, tree: string): Promise<unknown[]>;
  function listing(api: string, tree: string, recursive: true): Promise<unknown[] | null>;
  async function listing(api: string, tree: string, recursive = false): Promise<unknown[] | null> {
    const data = await json(`${api}/git/trees/${tree}${recursive ? '?recursive=1' : ''}`);
    if (!isRecord(data) || data.sha !== tree || !Array.isArray(data.tree))
      throw new SourceError(invalidTree);
    if (recursive && data.truncated === true) return null;
    if (data.truncated !== false) throw new SourceError(invalidTree);
    const rows: unknown[] = data.tree;
    return rows;
  }

  async function resolvePath(link: Link) {
    // Without a ref, GitHub lists commits on the actual default branch (not necessarily main).
    const response = await json(
      link.sha ? `${link.api}/git/commits/${link.sha}` : `${link.api}/commits?per_page=1`
    );
    const commit: unknown = link.sha ? response : Array.isArray(response) ? response[0] : undefined;
    const sha = isRecord(commit) && commit.sha;
    const details = link.sha ? commit : isRecord(commit) && commit.commit;
    const root = isRecord(details) && isRecord(details.tree) && details.tree.sha;
    if (
      typeof sha !== 'string' ||
      typeof root !== 'string' ||
      !fullSha.test(sha) ||
      !fullSha.test(root) ||
      (link.sha && sha !== link.sha)
    )
      throw new SourceError('GitHub could not verify the requested commit.');
    let tree = root;
    for (const [depth, name] of link.path.entries()) {
      const rows = await listing(link.api, tree);
      const entry = verifiedEntry(
        rows.find((row) => isRecord(row) && row.path === name),
        name
      );
      const wantFile = depth === link.path.length - 1 && link.kind === 'blob';
      if (!entry || wantFile !== (entry.type === 'blob')) throw new SourceError(notRegular);
      if (entry.type === 'blob') return { sha, entry };
      tree = entry.sha;
    }
    return { sha, tree };
  }

  return async function open(input: string) {
    const link = parseGitHubLink(input);
    const { sha, tree, entry } = await resolvePath(link);
    const encoded = link.path.map(encodeURIComponent).join('/');
    function file(path: string, blob: GitBlob): GitHubFile {
      const url = `${link.root}/blob/${sha}/${path}`;
      return {
        name: blob.path,
        url,
        async load() {
          if (blob.size > maxSourceBytes) throw new SourceError('Choose a file of 1 MiB or less.');
          const raw = await request(
            `${link.api}/contents/${path}?ref=${sha}`,
            'application/vnd.github.raw+json'
          );
          return {
            type: 'file',
            name: blob.path,
            text: await verifiedText(raw, blob),
            permalink: url,
          };
        },
      };
    }
    if (entry) return file(encoded, entry).load();

    function buildTree(rows: readonly unknown[], prefix: string, lazy: boolean): GitHubEntry[] {
      const entries: GitHubEntry[] = [];
      const folders = new Map([['', entries]]);
      const nodes: { parent: string; node: GitHubEntry }[] = [];
      for (const row of rows) {
        if (!isRecord(row) || typeof row.path !== 'string') continue;
        const parts = lazy ? [row.path] : row.path.split('/');
        const item = verifiedEntry(row, parts.pop());
        if (!item || !parts.every(validName)) continue;
        const name = item.path;
        const path = prefix + [...parts, name].map(encodeURIComponent).join('/');
        const parent = parts.join('/');
        if (item.type === 'blob') {
          nodes.push({ parent, node: file(path, item) });
        } else {
          const children: GitHubEntry[] | null = lazy ? null : [];
          if (children) folders.set(row.path, children);
          const node: GitHubFolder = { name, children };
          if (lazy)
            node.load = async () => buildTree(await listing(link.api, item.sha), `${path}/`, true);
          nodes.push({ parent, node });
        }
      }
      // Only attach descendants of verified folders, regardless of API row order.
      for (const { parent, node } of nodes) folders.get(parent)?.push(node);
      for (const siblings of folders.values()) siblings.sort(compareEntries);
      return entries;
    }
    const recursive = await listing(link.api, tree, true);
    const lazy = recursive === null;
    const entries = buildTree(
      recursive ?? (await listing(link.api, tree)),
      encoded ? `${encoded}/` : '',
      lazy
    );
    const permalink = `${link.root}/tree/${sha}${encoded ? '/' + encoded : ''}`;
    return { type: 'directory' as const, permalink, entries, lazy };
  };
}
