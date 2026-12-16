import { expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createHash } from 'node:crypto';
import { createGitHubImporter, isPinnedGitHubFile } from '../../../src/data/github.js';

const repo = 'https://github.com/octo/demo';
const commit = '1'.repeat(40),
  root = '2'.repeat(40),
  sub = '3'.repeat(40);
const fileUrl = `${repo}/blob/${commit}/src/a%20b.js`;
function fixture({
  bytes = Buffer.from('hello\r\n'),
  size = bytes.length,
  truncated = false,
} = {}) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  const file = { path: 'a b.js', type: 'blob', mode: '100644', size, sha };
  const folder = { path: 'src', type: 'tree', mode: '040000', sha: sub };
  const routes = new Map([
    ['/commits?per_page=1', [{ sha: commit, commit: { tree: { sha: root } } }]],
    [`/git/commits/${commit}`, { sha: commit, tree: { sha: root } }],
    [
      `/git/trees/${root}`,
      {
        sha: root,
        truncated: false,
        tree: [
          folder,
          { ...file, path: 'link', mode: '120000' },
          { ...file, path: 'submodule', mode: '160000', type: 'commit' },
        ],
      },
    ],
    [`/git/trees/${sub}`, { sha: sub, truncated, tree: [file] }],
    [`/contents/src/a%20b.js?ref=${commit}`, bytes],
  ]);
  const request = vi.fn(async (url, options) => {
    expect(url.startsWith('https://api.github.com/repos/octo/demo/')).toBe(true);
    expect(options).toMatchObject({
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    const route = routes.get(url.slice('https://api.github.com/repos/octo/demo'.length));
    if (route instanceof Response) return route;
    if (Buffer.isBuffer(route)) {
      expect(options.headers.Accept).toContain('raw');
      return new Response(route);
    }
    expect(options.headers.Accept).toBe('application/vnd.github+json');
    if (route === undefined) throw new Error(`Unexpected GitHub request: ${url}`);
    return Response.json(route);
  });
  return { request, routes, open: createGitHubImporter(request), file };
}

it('pins the default tip and navigates trees without fetching unselected source', async () => {
  const { open, routes, request } = fixture();
  const directory = await open(repo);
  expect(directory).toMatchObject({ type: 'directory', permalink: `${repo}/tree/${commit}` });
  expect(directory.entries).toEqual([{ name: 'src/', url: `${repo}/tree/${commit}/src` }]);
  routes.delete('/commits?per_page=1');
  const nested = await open(directory.entries[0].url);
  expect(nested.entries).toEqual([{ name: 'a b.js', url: fileUrl }]);
  expect(request.mock.calls.some(([url]) => url.includes('/contents/'))).toBe(false);
  expect(await open(fileUrl)).toMatchObject({
    type: 'file',
    name: 'a b.js',
    text: 'hello\n',
    permalink: fileUrl,
  });
});

it.each(['link', 'submodule', 'missing'])(
  'rejects an unverifiable direct file: %s',
  async (name) => {
    await expect(fixture().open(`${repo}/blob/${commit}/${name}`)).rejects.toThrow('regular file');
  }
);
it('rejects incomplete trees, wrong commits and wrong file content', async () => {
  await expect(fixture({ truncated: true }).open(fileUrl)).rejects.toThrow('tree');
  const { open, routes } = fixture();
  routes.set(`/contents/src/a%20b.js?ref=${commit}`, Buffer.from('other\r\n'));
  await expect(open(fileUrl)).rejects.toThrow('match');
  routes.set(`/contents/src/a%20b.js?ref=${commit}`, Buffer.from('short'));
  await expect(open(fileUrl)).rejects.toThrow('match');
  routes.set(`/git/commits/${commit}`, { sha: sub, tree: { sha: root } });
  await expect(open(fileUrl)).rejects.toThrow('commit');
});
it('enforces both the advertised size and the streaming limit before decoding', async () => {
  const limit = 1024 * 1024;
  expect((await fixture({ bytes: Buffer.alloc(limit, 97) }).open(fileUrl)).text.length).toBe(limit);
  const oversized = fixture({ size: limit + 1 });
  await expect(oversized.open(fileUrl)).rejects.toThrow('1 MiB');
  expect(oversized.request.mock.calls.some(([url]) => url.includes('/contents/'))).toBe(false);
  await expect(fixture({ bytes: Buffer.from('abc'), size: 2 }).open(fileUrl)).rejects.toThrow(
    'match'
  );
});
it.each([
  [Buffer.from([255]), 'UTF-8'],
  [Buffer.from([0]), 'control'],
  [
    Buffer.from(
      'version https://git-lfs.github.com/spec/v1\noid sha256:' + '1'.repeat(64) + '\nsize 10\n'
    ),
    'LFS',
  ],
])('rejects untypable verified blobs', async (bytes, message) => {
  await expect(fixture({ bytes }).open(fileUrl)).rejects.toThrow(message);
});
it('makes no requests for arbitrary non-GitHub URLs or mutable file refs', async () => {
  const request = vi.fn();
  const open = createGitHubImporter(request);
  await fc.assert(
    fc.asyncProperty(fc.string(), async (path) => {
      await expect(open(`https://example.org/${encodeURIComponent(path)}`)).rejects.toThrow();
    })
  );
  for (const url of [
    'https://github.com/../demo',
    'https://github.com/octo/.',
    `${repo}/tree/${commit}/%`,
    `${repo}/tree/${commit}/%2E%2E`,
    `${repo}/blob/feature/ui/a.js`,
    `${repo}/blob/${commit}`,
    `${repo}/blob/${commit}/a%2Fb`,
    'not a URL',
  ])
    await expect(open(url)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
it('recognizes canonical pinned history links across generated filenames', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('a', '猫', ' ', '%', '#', '?', '🐈'), { minLength: 1 }),
      (chars) => {
        const path = chars.join('');
        const link = `${repo}/blob/${commit}/${encodeURIComponent(path)}`;
        expect(isPinnedGitHubFile(link)).toBe(true);
        for (const other of [
          link + '#L1',
          link.replace('/blob/', '/tree/'),
          link.replace(commit, 'main'),
          null,
        ])
          expect(isPinnedGitHubFile(other)).toBe(false);
      }
    )
  );
});

it('lists zero-byte files but omits malformed entries without discarding valid siblings', async () => {
  const { open, routes, file } = fixture({ bytes: Buffer.alloc(0) });
  const invalid = [
    { path: null },
    { path: '' },
    { path: '.' },
    { path: '..' },
    { path: 'one/two' },
    { sha: 'missing' },
    { type: 'commit' },
    { type: 'tree' },
    { size: -1 },
    { size: 0.5 },
  ];
  routes.set(`/git/trees/${sub}`, {
    sha: sub,
    truncated: false,
    tree: [...invalid.map((change) => ({ ...file, ...change })), file],
  });
  expect((await open(`${repo}/tree/${commit}/src`)).entries).toEqual([
    { name: file.path, url: fileUrl },
  ]);
});

it('rejects an incomplete commit or mismatched tree without treating it as an empty directory', async () => {
  const { open, routes } = fixture();
  routes.set(`/git/trees/${root}`, { sha: sub, truncated: false, tree: [] });
  await expect(open(repo)).rejects.toThrow('complete, verifiable tree');
  for (const response of [
    [],
    [{}],
    [{ sha: commit, commit: {} }],
    [{ sha: 'bad', commit: { tree: { sha: root } } }],
  ]) {
    routes.set('/commits?per_page=1', response);
    await expect(open(repo)).rejects.toThrow('verify the requested commit');
  }
});

it('honors a later primary reset rather than the shorter retry delay', async () => {
  let now = 1000;
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, {
        status: 403,
        headers: { 'retry-after': '2', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '120' },
      })
    )
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  const open = createGitHubImporter(request, () => now);
  await expect(open(repo)).rejects.toMatchObject({ retryAt: 120000 });
  now = 119999;
  await expect(open(repo)).rejects.toMatchObject({ retryAt: 120000 });
  expect(request).toHaveBeenCalledTimes(1);
  now++;
  await expect(open(repo)).rejects.toThrow('unavailable');
});

it('distinguishes secondary rate limits from access denied', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }))
    .mockResolvedValueOnce(new Response('secondary rate limit', { status: 403 }));
  const open = createGitHubImporter(request, () => 1000);
  await expect(open(repo)).rejects.toThrow('unavailable');
  await expect(open(repo)).rejects.toMatchObject({ retryAt: 61000 });
});

it('stops requests until the rate-limit retry time', async () => {
  let now = 1000;
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '2' } }))
    .mockResolvedValue(new Response(null, { status: 404 }));
  const open = createGitHubImporter(request, () => now);
  await expect(open(repo)).rejects.toMatchObject({ retryAt: 3000 });
  now = 2999;
  await expect(open(repo)).rejects.toMatchObject({ retryAt: 3000 });
  expect(request).toHaveBeenCalledTimes(1);
  now = 3000;
  await expect(open(repo)).rejects.toThrow('unavailable');
});
