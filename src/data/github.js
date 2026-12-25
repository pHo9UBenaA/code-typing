import { decodeSource, maxSourceBytes, SourceError } from '../practice/source.js';

const fullSha = /^[a-f\d]{40}$/i;
const invalidLink = 'Enter a public GitHub repository URL or a full commit permalink.';
const invalidTree = 'GitHub did not return a complete, verifiable tree.';
const notRegular = 'This path is not a verified regular file or directory.';
const mismatch = 'The response does not match the pinned file.';

export function parseGitHubLink(input) {
  const match =
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)(?:\/([^?#]*))?(?:#L\d+(?:-L\d+)?)?$/i.exec(
      input.trim()
    );
  if (!match) throw new SourceError(invalidLink);
  const [, owner, repo, rest = ''] = match;
  if ([owner, repo].some((name) => /^\.{1,2}$/.test(name))) throw new SourceError(invalidLink);
  const root = `https://github.com/${owner}/${repo}`;
  const api = `https://api.github.com/repos/${owner}/${repo}`;
  const repository = { owner, repo, root, api };
  if (!rest) return { ...repository, kind: 'tree', path: [], encodedPath: [] };
  const [kind, sha, ...encoded] = rest.replace(/\/$/, '').split('/');
  if (
    !['tree', 'blob'].includes(kind) ||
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

export function isPinnedGitHubFile(value) {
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

function validName(name) {
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    !/[/\\\p{Cc}]/u.test(name) &&
    name !== '.' &&
    name !== '..'
  );
}

const names = new Intl.Collator('en', { numeric: true });
function compareEntries(a, b) {
  const aFile = a.children === undefined;
  const bFile = b.children === undefined;
  if (aFile !== bFile) return aFile ? 1 : -1;
  return names.compare(a.name, b.name);
}

function entryKind(entry) {
  if (!validName(entry.path) || !fullSha.test(entry.sha)) return null;
  if (entry.type === 'tree' && entry.mode === '040000') return 'tree';
  if (
    entry.type === 'blob' &&
    ['100644', '100755'].includes(entry.mode) &&
    Number.isSafeInteger(entry.size) &&
    entry.size >= 0
  )
    return 'blob';
  return null;
}

async function verifiedText(response, entry) {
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

async function isRateLimited(response) {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  if (response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0')
    return true;
  // A secondary limit need not exhaust the primary quota or include Retry-After.
  return /rate limit/i.test(await response.text());
}

export class RateLimitError extends SourceError {
  constructor(retryAt) {
    super('GitHub rate limit reached. Try again after {time}.');
    this.retryAt = retryAt;
  }
}

function retryDeadline(headers, now) {
  const retry = headers.get('retry-after');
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
  async function request(url, accept = 'application/vnd.github+json') {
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
  const json = async (url) => (await request(url)).json();
  async function listing(api, tree, recursive = false) {
    const data = await json(`${api}/git/trees/${tree}${recursive ? '?recursive=1' : ''}`);
    if (data.sha !== tree || !Array.isArray(data.tree)) throw new SourceError(invalidTree);
    if (recursive && data.truncated === true) return null;
    if (data.truncated !== false) throw new SourceError(invalidTree);
    return data.tree;
  }

  async function resolvePath(link) {
    // Without a ref, GitHub lists commits on the actual default branch (not necessarily main).
    const commit = link.sha
      ? await json(`${link.api}/git/commits/${link.sha}`)
      : (await json(`${link.api}/commits?per_page=1`))[0];
    const sha = commit?.sha;
    let tree = link.sha ? commit?.tree?.sha : commit?.commit?.tree?.sha;
    if (!fullSha.test(sha) || !fullSha.test(tree) || (link.sha && sha !== link.sha))
      throw new SourceError('GitHub could not verify the requested commit.');
    for (const [depth, name] of link.path.entries()) {
      const rows = await listing(link.api, tree);
      const entry = rows.find((row) => row.path === name);
      const wantFile = depth === link.path.length - 1 && link.kind === 'blob';
      if (!entry || entryKind(entry) !== (wantFile ? 'blob' : 'tree'))
        throw new SourceError(notRegular);
      if (wantFile) return { sha, entry };
      tree = entry.sha;
    }
    return { sha, tree };
  }

  return async function open(input) {
    const link = parseGitHubLink(input);
    const { sha, tree, entry } = await resolvePath(link);
    const encoded = link.path.map(encodeURIComponent).join('/');
    function file(path, blob) {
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

    function buildTree(rows, prefix, lazy) {
      const entries = [];
      const folders = new Map([['', entries]]);
      const nodes = [];
      for (const row of rows) {
        if (typeof row?.path !== 'string') continue;
        const parts = lazy ? [row.path] : row.path.split('/');
        const name = parts.pop();
        const kind = entryKind({ ...row, path: name });
        if (!kind || !parts.every(validName)) continue;
        const path = prefix + [...parts, name].map(encodeURIComponent).join('/');
        const parent = parts.join('/');
        if (kind === 'blob') {
          nodes.push({ parent, node: file(path, { ...row, path: name }) });
        } else {
          const children = lazy ? null : [];
          if (!lazy) folders.set(row.path, children);
          const node = { name, children };
          if (lazy)
            node.load = async () => buildTree(await listing(link.api, row.sha), `${path}/`, true);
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
    return { type: 'directory', permalink, entries, lazy };
  };
}
