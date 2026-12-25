import { loadPage } from './load-page.js';
import { expect, it, vi } from 'vitest';
import { mountHome } from '../../../src/ui/home/page.jsx';
import { mountPractice } from '../../../src/ui/practice/page.jsx';
import { loadHistory } from '../../../src/data/indexeddb-history.js';

const el = (id) => document.getElementById(id);
const repo = 'https://github.com/octo/demo';
const commit = '1'.repeat(40),
  tree = '2'.repeat(40);
async function mount(request) {
  vi.stubGlobal('fetch', request);
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
}
async function open(url) {
  el('github-url').value = url;
  el('github-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
}
it('opens the selected pinned file, treats markup as text, and reopens its version from history', async () => {
  const text = '<img>';
  const sha = new Uint8Array(
    await crypto.subtle.digest('SHA-1', new TextEncoder().encode('blob 5\0' + text))
  ).toHex();
  const request = vi.fn(async (url) => {
    if (url.endsWith('/commits?per_page=1'))
      return Response.json([{ sha: commit, commit: { tree: { sha: tree } } }]);
    if (url.endsWith('/git/commits/' + commit))
      return Response.json({ sha: commit, tree: { sha: tree } });
    if (url.endsWith('/git/trees/' + tree))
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
  expect(el('github-location').textContent).toBe('octo/demo · 1111111');
  expect(el('github-entries').options[0].textContent).toBe('demo.html');
  el('github-select').focus();
  el('github-select').click();
  el('github-select').blur();
  await vi.waitFor(() => expect(el('library').children).toHaveLength(2));
  expect(document.activeElement).toBe(el('github-select'));
  expect(el('github-url').value).toBe(repo);
  expect(el('github-directory').hidden).toBe(false);
  expect(el('notice').textContent).toBe('教材を保存しました：demo.html');
  const card = el('library').lastElementChild;
  expect(card.querySelector('.lesson-details p').textContent).toBe(
    `リポジトリ: octo/demo\nパス: demo.html\nコミット: ${commit}`
  );
  const hash = card.querySelector('a').hash;
  loadPage('lesson.html');
  await mountPractice(document, '?hl=ja', hash);
  expect(el('code').textContent).toBe(text);
  expect(el('code').querySelector('img')).toBeNull();
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: text, cancelable: true })
  );
  const pinned = `${repo}/blob/${commit}/demo.html`;
  await vi.waitFor(() => expect(el('saved').textContent).toContain('保存しました'));
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
  const reopen = el('history').querySelector('a');
  expect(reopen.textContent).toContain('demo.html');
  expect(reopen.pathname).toBe('/lesson.html');
  expect(el('history').querySelector('a:last-child').href).toBe(pinned);
  const records = await loadHistory();
  expect(records[0].permalink).toBe(pinned);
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
it('keeps the selected entry available for retry after a slow failure', async () => {
  const pending = Promise.withResolvers();
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ sha: commit, tree: { sha: tree } }))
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
  const selected = el('github-entries').value;
  expect(selected).toBe(`${repo}/tree/${commit}/src`);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  el('github-select').focus();
  el('github-select').click();
  el('github-select').blur();
  expect(el('github-controls').disabled).toBe(true);
  expect(el('github-controls').getAttribute('aria-busy')).toBe('true');
  expect(el('github-directory').hidden).toBe(false);
  expect(el('notice').textContent).toBe('');
  try {
    expect(el('github-select').hasAttribute('aria-label')).toBe(false);
    el('github-form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(request).toHaveBeenCalledTimes(3);
    vi.runOnlyPendingTimers();
    expect(el('github-select').getAttribute('aria-label')).toBe('読み込み中…');
  } finally {
    vi.useRealTimers();
  }
  pending.resolve(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
  expect(el('github-select').hasAttribute('aria-label')).toBe(false);
  expect(el('github-controls').hasAttribute('aria-busy')).toBe(false);
  expect(document.activeElement).toBe(el('github-select'));
  expect(el('github-entries').value).toBe(selected);
  expect(el('notice').textContent).toBe('指定した GitHub の公開リソースを取得できませんでした。');
  el('github-select').click();
  el('github-select').blur();
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
  expect(document.activeElement).toBe(el('github-open'));
  expect(el('notice').textContent).toBe('このフォルダーには選択できる項目がありません。');
  expect(el('github-location').textContent).toContain('octo/demo/src');
  expect(el('github-parent').hidden).toBe(false);
  expect(el('github-directory').hidden).toBe(true);
  expect(el('github-url').value).toBe(`${repo}/tree/${commit}`);
  request
    .mockResolvedValueOnce(Response.json({ sha: commit, tree: { sha: tree } }))
    .mockResolvedValueOnce(Response.json({ sha: tree, truncated: false, tree: [] }));
  el('github-parent').click();
  await vi.waitFor(() => expect(el('github-controls').disabled).toBe(false));
  expect(el('github-parent').hidden).toBe(true);
  expect(el('github-location').textContent).not.toContain('/src');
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
