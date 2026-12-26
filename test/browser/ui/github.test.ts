import { loadPage } from './load-page.ts';
import { el, find, required } from './elements.ts';
import { options } from 'preact';
import { expect, it, vi } from 'vitest';
import { mountHome } from '../../../src/ui/home/page.tsx';
import { mountPractice } from '../../../src/ui/practice/page.tsx';
import { loadHistory } from '../../../src/data/indexeddb-history.ts';

const repo = 'https://github.com/octo/demo';
const commit = '1'.repeat(40),
  tree = '2'.repeat(40);
async function mount(request: (url: string) => Promise<unknown>) {
  vi.stubGlobal('fetch', request);
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
}
async function open(url: string) {
  el('github-url').value = url;
  el('github-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await Promise.resolve();
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
}
it('limits updates to the changed branch and the selection summary in a large tree', async () => {
  const siblings = Array.from({ length: 1000 }, (_, i) => ({
    path: `${i}.js`,
    type: 'blob',
    mode: '100644',
    sha: tree,
    size: 1,
  }));
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([{ sha: commit, commit: { tree: { sha: tree } } }]))
    .mockResolvedValueOnce(
      Response.json({
        sha: tree,
        truncated: false,
        tree: [
          ...siblings,
          { path: 'src', type: 'tree', mode: '040000', sha: tree },
          { ...siblings[0], path: 'src/main.js' },
        ],
      })
    );
  await mount(request);
  const original = { ...options };
  const components: string[] = [];
  const inputs: unknown[] = [];
  const checkboxes = () => inputs.filter((type) => type === 'checkbox');
  options.diffed = (vnode) => {
    original.diffed?.(vnode);
    if (typeof vnode.type === 'function') components.push(vnode.type.name);
    if (vnode.type === 'input') inputs.push('type' in vnode.props ? vnode.props.type : undefined);
  };
  try {
    await open(repo);
    expect(components).not.toContain('History');
    expect(checkboxes()).toHaveLength(1000);
    components.length = inputs.length = 0;
    const folder = find('button', el('github-directory'));
    folder.click();
    await Promise.resolve();
    expect(components).toEqual(['GitHubTree', 'Folder']);
    expect(inputs).toHaveLength(1);
    components.length = inputs.length = 0;
    find('label', el('github-directory')).click();
    await Promise.resolve();
    expect(components).toEqual(['Selection']);
    expect(inputs).toHaveLength(0);
    expect(el('github-select').disabled).toBe(false);
    components.length = 0;
    folder.click();
    await Promise.resolve();
    expect(components).toEqual(['Folder']);
    expect(request).toHaveBeenCalledTimes(2);
    request.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await open(repo);
    expect(checkboxes()).toHaveLength(0);
    expect(el('notice').textContent).toContain('取得できませんでした');
    find('label', el('github-directory')).click();
    await Promise.resolve();
    expect(el('notice').textContent).toBe('');
  } finally {
    if (original.diffed)
      Object.defineProperty(
        options,
        'diffed',
        required(Object.getOwnPropertyDescriptor(original, 'diffed'))
      );
    else delete options.diffed;
  }
});

it('opens the selected pinned file, treats markup as text, and reopens its version from history', async () => {
  const text = '<img>';
  const sha = new Uint8Array(
    await crypto.subtle.digest('SHA-1', new TextEncoder().encode('blob 5\0' + text))
  ).toHex();
  const request = vi.fn(async (url: string) => {
    if (url.endsWith('/commits?per_page=1'))
      return Response.json([{ sha: commit, commit: { tree: { sha: tree } } }]);
    if (url.endsWith('/git/commits/' + commit))
      return Response.json({ sha: commit, tree: { sha: tree } });
    if (url.endsWith(`/git/trees/${tree}?recursive=1`) || url.endsWith(`/git/trees/${tree}`))
      return Response.json({
        sha: tree,
        truncated: false,
        tree: [{ type: 'blob', mode: '100755', size: 5, path: 'demo.html', sha }],
      });
    if (url.endsWith(`/contents/demo.html?ref=${commit}`)) return new Response(text);
    throw new Error(`Unexpected GitHub request: ${url}`);
  });
  await mount(request);
  await open(repo);
  expect(el('github-directory').hidden).toBe(false);
  expect(el('github-location').innerText).toBe('octo/demo · 1111111');
  expect(find('label', el('github-directory')).textContent).toBe('demo.html');
  expect(el('github-select').disabled).toBe(true);
  find('label', el('github-directory')).click();
  await Promise.resolve();
  el('github-select').focus();
  el('github-select').click();
  el('github-select').blur();
  await vi.waitFor(() => expect(el('library').children).toHaveLength(2));
  expect(document.activeElement).toBe(el('github-directory').querySelector('input'));
  expect(el('github-url').value).toBe(repo);
  expect(el('github-directory').hidden).toBe(false);
  expect(el('notice').textContent).toBe('教材を保存しました：demo.html');
  const pinned = `${repo}/blob/${commit}/demo.html`;
  await open(pinned);
  expect(el('notice').textContent).toContain('登録済み');
  expect(el('library').children).toHaveLength(2);
  const card = required(el('library').lastElementChild);
  expect(find('.lesson-details p', card).textContent).toBe(
    `リポジトリ: octo/demo\nパス: demo.html\nコミット: ${commit}`
  );
  const hash = find('a', card).hash;
  loadPage('lesson.html');
  await mountPractice(document, '?hl=ja', hash);
  expect(el('code').textContent).toBe(text);
  expect(el('code').querySelector('img')).toBeNull();
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: text, cancelable: true })
  );
  await vi.waitFor(() => expect(el('saved').textContent).toContain('保存しました'));
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
  const reopen = find('a', el('history'));
  expect(reopen.textContent).toContain('demo.html');
  expect(reopen.pathname).toBe('/lesson.html');
  expect(el('history').querySelector<HTMLAnchorElement>('a:last-child')?.href).toBe(pinned);
  const records = await loadHistory();
  expect(records[0]?.permalink).toBe(pinned);
  expect(JSON.stringify(records)).not.toContain(text);
  expect(reopen.hash).toBe(hash);
  request.mockClear();
  loadPage('lesson.html');
  await mountPractice(document, '?hl=ja', reopen.hash);
  expect(el('workspace').hidden).toBe(false);
  expect(el('code').textContent).toBe(text);
  expect(request).not.toHaveBeenCalled();
  expect(await loadHistory()).toEqual(records);
});
it('retains unprocessed selections after a partial batch and retries without downloading successes again', async () => {
  const sha = new Uint8Array(
    await crypto.subtle.digest('SHA-1', new TextEncoder().encode('blob 1\0a'))
  ).toHex();
  const blobs = ['a.js', 'b.js', 'c.js'].map((name) => ({
    type: 'blob',
    mode: '100644',
    size: 1,
    path: `src/${name}`,
    sha,
  }));
  const pending = Promise.withResolvers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([{ sha: commit, commit: { tree: { sha: tree } } }]))
    .mockResolvedValueOnce(
      Response.json({
        sha: tree,
        truncated: false,
        tree: [{ type: 'tree', mode: '040000', path: 'src', sha: tree }, ...blobs],
      })
    )
    .mockResolvedValueOnce(new Response('a'))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(new Response('a'))
    .mockResolvedValueOnce(new Response('a'));
  await mount(request);
  await open(repo);
  const directory = el('github-directory');
  expect(directory.querySelector('input')).toBeNull();
  find('button', directory).click();
  await Promise.resolve();
  const files = [...directory.querySelectorAll('input')];
  expect(files).toHaveLength(3);
  for (const file of files) file.click();
  const third = required(files[2]);
  third.click();
  expect(third.checked).toBe(false);
  third.click();
  await Promise.resolve();
  el('github-select').click();
  el('github-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(4));
  await vi.waitFor(
    () => expect(el('github-select').getAttribute('aria-label')).toBe('読み込み中…'),
    { timeout: 2000 }
  );
  pending.resolve(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
  expect(el('notice').textContent).toContain('src/b.js');
  expect(files.map((file) => file.checked)).toEqual([false, true, true]);
  el('github-select').click();
  await Promise.resolve();
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
  expect(el('notice').textContent).toContain('2 件追加');
  expect(files.every((file) => !file.checked)).toBe(true);
  expect(
    request.mock.calls.slice(2).map(([url]) => {
      if (typeof url !== 'string') throw new Error('Expected a GitHub URL');
      return new URL(url).pathname.split('/').pop();
    })
  ).toEqual(['a.js', 'b.js', 'b.js', 'c.js']);
});

it('keeps the selected entry available for retry after a slow failure', async () => {
  const pending = Promise.withResolvers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ sha: commit, tree: { sha: tree } }))
    .mockResolvedValueOnce(Response.json({ sha: tree, truncated: true, tree: [] }))
    .mockResolvedValueOnce(
      Response.json({
        sha: tree,
        truncated: false,
        tree: [{ type: 'tree', mode: '040000', path: 'src', sha: '3'.repeat(40) }],
      })
    )
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json({ sha: '3'.repeat(40), truncated: false, tree: [] }));
  await mount(request);
  await open(`${repo}/tree/${commit}`);
  const directory = el('github-directory');
  const warning = required(el('github-location').nextElementSibling);
  expect(warning.textContent).toContain('リポジトリが大きいため');
  expect(warning.nextElementSibling).toBe(directory);
  find('button', warning).click();
  const folder = find('[aria-expanded]', directory);
  expect(directory.querySelector('input')).toBeNull();
  folder.click();
  await Promise.resolve();
  expect(directory.textContent).toContain('読み込み中…');
  expect(el('github-controls').disabled).toBe(false);
  pending.resolve(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(directory.textContent).toContain('取得できませんでした'));
  expect(el('notice').textContent).toBe('');
  find('li button:not([aria-expanded])', directory).click();
  await vi.waitFor(() => expect(directory.textContent).toContain('選択できる項目がありません'));
  folder.click();
  folder.click();
  expect(directory.textContent).toContain('選択できる項目がありません');
  expect(request).toHaveBeenCalledTimes(5);
  expect(el('github-location').nextElementSibling).toBe(directory);
});
it('opens the parent of a pasted folder at the pinned commit and ignores a stale expansion', async () => {
  const pending = Promise.withResolvers();
  const root = {
    sha: tree,
    truncated: false,
    tree: [{ type: 'tree', mode: '040000', path: 'src', sha: tree }],
  };
  const pinned = { sha: commit, tree: { sha: tree } };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(pinned))
    .mockResolvedValueOnce(Response.json(root))
    .mockResolvedValueOnce(Response.json({ ...root, truncated: true }))
    .mockResolvedValueOnce(Response.json(root))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json(pinned))
    .mockResolvedValueOnce(Response.json(root));
  await mount(request);
  const origin = `${repo}/tree/${commit}/src`;
  await open(origin);
  const folder = find('[aria-expanded]', el('github-directory'));
  folder.click();
  folder.click();
  folder.click();
  expect(request).toHaveBeenCalledTimes(5);
  el('github-parent').focus();
  el('github-parent').click();
  el('github-parent').blur();
  await vi.waitFor(() => expect(el('github-parent').hidden).toBe(true));
  expect(request.mock.calls[5]?.[0]).toContain(`/git/commits/${commit}`);
  expect(el('github-url').value).toBe(origin);
  expect(el('github-location').nextElementSibling).toBe(el('github-directory'));
  pending.resolve(new Response(null, { status: 503 }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(find('[aria-expanded]', el('github-directory')).getAttribute('aria-expanded')).toBe(
    'false'
  );
  expect(el('notice').textContent).toBe('');
});

it('editing the origin hides obsolete choices and a pending request does not reclaim focus', async () => {
  const pending = Promise.withResolvers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ sha: commit, tree: { sha: tree } }))
    .mockResolvedValueOnce(
      Response.json({
        sha: tree,
        truncated: false,
        tree: [{ type: 'tree', mode: '040000', path: 'src', sha: tree }],
      })
    )
    .mockReturnValueOnce(pending.promise);
  await mount(request);
  await open(`${repo}/tree/${commit}`);
  expect(el('github-directory').hidden).toBe(false);
  el('github-url').value = repo;
  el('github-url').dispatchEvent(new Event('input'));
  await Promise.resolve();
  expect(el('github-directory').hidden).toBe(true);
  el('github-open').focus();
  el('github-open').click();
  el('theme').focus();
  pending.resolve(new Response(null, { status: 503 }));
  await vi.waitFor(() =>
    expect(el('notice').textContent).toBe('指定した GitHub の公開リソースを取得できませんでした。')
  );
  expect(document.activeElement).toBe(el('theme'));
});
it('reports an empty pinned folder and a localized rate-limit deadline', async () => {
  const now = 1700000000000;
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ sha: commit, tree: { sha: tree } }))
    .mockResolvedValueOnce(Response.json({ sha: tree, truncated: false, tree: [] }))
    .mockResolvedValue(
      new Response(null, {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': String(Date.now() / 1000 + 120),
        },
      })
    );
  await mount(request);
  await open(`${repo}/tree/${commit}`);
  expect(el('notice').textContent).toContain('選択できる項目がありません');
  expect(el('github-directory').hidden).toBe(true);
  await open(repo);
  const retryTime = new Date(now + 120000).toLocaleString('ja');
  expect(el('notice').textContent).toBe(
    `GitHub の利用上限に達しました。${retryTime} 以降にもう一度お試しください。`
  );
  expect(el('github-controls').disabled).toBe(false);
});
