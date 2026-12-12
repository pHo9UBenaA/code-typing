// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { mountHome } from '../../src/ui/home.js';
import { mountPractice } from '../../src/ui/app.js';
import { loadHistory } from '../../src/data/indexeddb-history.js';

const el = (id) => document.getElementById(id);
const repo = 'https://github.com/octo/demo';
const commit = '1'.repeat(40),
  tree = '2'.repeat(40);
const html = readFileSync('lesson.html', 'utf8');
async function mount(request) {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('fetch', request);
  document.body.innerHTML = readFileSync('index.html', 'utf8')
    .split('<body>')[1]
    .split('</body>')[0];
  await mountHome(document, '?hl=ja');
}
afterEach(() => vi.unstubAllGlobals());
function open(url) {
  el('github-url').value = url;
  return el('github-form').onsubmit(new Event('submit', { cancelable: true }));
}
it('opens the selected pinned file, treats markup as text, and reopens its version from history', async () => {
  const text = '<img>';
  const sha = createHash('sha1')
    .update('blob 5\0' + text)
    .digest('hex');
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
    return new Response(text);
  });
  await mount(request);
  await open(repo);
  expect(el('github-directory').hidden).toBe(false);
  expect(el('github-entries').options[0].textContent).toBe('demo.html');
  await el('github-select').onclick();
  const card = el('library').lastElementChild;
  expect(card.querySelector('.lesson-details').textContent).toContain(commit);
  const hash = card.querySelector('a').hash;
  document.body.innerHTML = html.split('<body>')[1].split('</body>')[0];
  await mountPractice(document, '?hl=ja', hash);
  expect(el('code').textContent).toBe(text);
  expect(el('code').querySelector('img')).toBeNull();
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: text, cancelable: true })
  );
  const pinned = `${repo}/blob/${commit}/demo.html`;
  await vi.waitFor(() => expect(el('saved').textContent).toContain('保存しました'));
  document.body.innerHTML = readFileSync('index.html', 'utf8')
    .split('<body>')[1]
    .split('</body>')[0];
  await mountHome(document, '?hl=ja');
  const reopen = el('history').querySelector('a');
  expect(reopen.textContent).toBe(pinned);
  const records = await loadHistory();
  expect(records[0].permalink).toBe(pinned);
  expect(JSON.stringify(records)).not.toContain(text);
  request.mockResolvedValue(new Response(null, { status: 404 }));
  expect(reopen.hash).toBe(hash);
  request.mockClear();
  document.body.innerHTML = html.split('<body>')[1].split('</body>')[0];
  await mountPractice(document, '?hl=ja', reopen.hash);
  expect(el('workspace').hidden).toBe(false);
  expect(el('code').textContent).toBe(text);
  expect(request).not.toHaveBeenCalled();
  expect(await loadHistory()).toEqual(records);
});
it('reports an empty pinned folder and a localized rate-limit deadline', async () => {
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
  expect(el('notice').textContent).toContain('利用上限');
  expect(el('github-controls').disabled).toBe(false);
});
