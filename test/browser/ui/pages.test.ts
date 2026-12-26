import { createPageWindow, loadPage } from './load-page.js';
import { expect, it, vi } from 'vitest';
import { loadHistory, saveResult } from '../../../src/data/indexeddb-history.js';
import { registerSource, listSources } from '../../../src/data/library.js';
import { mountHome } from '../../../src/ui/home/page.jsx';
import { mountPractice } from '../../../src/ui/practice/page.jsx';

const el = (id) => document.getElementById(id);

it.each(['index.html', 'lesson.html'])('uses the brand as the only header link on %s', (file) => {
  loadPage(file);
  const links = document.querySelectorAll('header a');
  expect(links).toHaveLength(1);
  expect(links[0].textContent).toBe('Code / Typing');
  expect(links[0].getAttribute('href')).toBe('./index.html');
});

it('exposes the built-in lesson before storage returns without replacing its link', async () => {
  loadPage('index.html');
  const loading = mountHome(document, '');
  const sample = document.querySelector('.lesson-card a');
  expect(sample?.hash).toBe('#example-filter');
  const progress = sample.querySelector('small');
  expect(progress.style.visibility).toBe('hidden');
  sample.focus();
  await loading;
  expect(progress.style.visibility).toBe('');
  expect(document.activeElement).toBe(sample);
});

it('keeps source details separate from the practice link and the source picker', async () => {
  loadPage('index.html');
  await mountHome(document, '');
  const card = document.querySelector('.lesson-card');
  expect(card.querySelector('a').textContent).toContain('JavaScript');
  expect(card.querySelector('a strong').textContent).toBe('Filter an array');
  expect(card.querySelector('a small').textContent).toBe('Whole lesson: 0 / 1 complete');
  expect(card.querySelector('[popover] button')).toBeNull();
  const info = card.querySelector('.info');
  expect(info.getAttribute('aria-label')).toBe('Details: Filter an array');
  expect(info.closest('a')).toBeNull();
  expect(el(info.getAttribute('popovertarget')).textContent).toContain('Built-in example');
  expect(el('create').contains(el('source'))).toBe(true);
});

it.each([
  ['', 'bbbbbbb · octo/demo'],
  ['src utils', 'bbbbbbb · src utils · octo/demo'],
  ['100%/a%20b', 'bbbbbbb · 100%/a%20b · octo/demo'],
  ['1234567890123456789🐈', 'bbbbbbb · 1234567890123456789🐈 · octo/demo'],
  ['src/utils', 'bbbbbbb · src/utils · octo/demo'],
  ['12345678901234567890', 'bbbbbbb · 12345678901234567890 · octo/demo'],
  ['123456789012345678901', 'bbbbbbb · …3456789012345678901 · octo/demo'],
])(
  'disambiguates pinned cards in %j without shortening their details',
  async (directory, origin) => {
    const revision = 'b'.repeat(40);
    const path = [...(directory ? [directory] : []), 'index.js'].join('/');
    await registerSource({
      name: 'index.js',
      text: 'x',
      permalink: `https://github.com/octo/demo/blob/${revision}/${encodeURI(path)}`,
    });
    loadPage('index.html');
    await mountHome(document, '');
    const card = el('library').lastElementChild;
    expect(card.querySelector('a span').textContent).toBe(origin);
    expect(card.querySelector('[popover] p').textContent).toBe(
      `Repo: octo/demo\nPath: ${path}\nCommit: ${revision}`
    );
    expect(card.querySelector('[popover] button').textContent).toBe('Remove lesson');
  }
);

it('names a local source and excludes other files and repeated attempts from card progress', async () => {
  const { id, revision } = await registerSource({ name: 'index.js', text: 'x\n'.repeat(40) + 'x' });
  for (const [key, fileKey, segment, savedRevision = revision] of [
    ['a', id, 0],
    ['b', id, 1],
    ['c', id, 1],
    ['d', 'other', 2],
    ['e', id, 2, 'previous'],
  ]) {
    await saveResult({
      id: key,
      fileKey,
      revision: savedRevision,
      segment,
      date: 0,
      elapsed: 100,
      inputs: 1,
      corrections: 0,
      mistakes: 0,
    });
  }
  loadPage('index.html');
  await mountHome(document, '');
  const card = el('library').lastElementChild;
  expect(card.querySelector('a span').textContent).toBe(`Local file · ${id.slice(3, 10)}`);
  expect(card.querySelector('[popover] p').textContent).toBe('Local file: index.js');
  expect(card.querySelector('a small').textContent).toBe('Whole lesson: 2 / 3 complete');
  expect(el('history').querySelector('a').textContent).toContain('index.js');
  expect(el('history').querySelector('a').hash).toBe(`#${id}`);
  expect(el('totals').textContent).toMatch(/^Lessons: 5/);
});

it('links to a real lesson document and keeps input on the code surface', async () => {
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
  expect(el('entry')).toBeNull();
  expect(document.querySelector('.lesson-card a').getAttribute('href')).toBe(
    './lesson.html?hl=ja#example-filter'
  );
  loadPage('lesson.html');
  await mountPractice(document, '?hl=ja', '#example-filter');
  expect(el('workspace').hidden).toBe(false);
  expect(el('history')).toBeNull();
  expect(el('home-link').getAttribute('href')).toBe('./index.html?hl=ja');
  expect(el('code').parentElement).toBe(el('entry').parentElement);
  expect(el('entry').getAttribute('aria-label')).toBeTruthy();
});

it('ignores unknown theme values and responds to system theme changes', async () => {
  const preference = { matches: true };
  vi.stubGlobal('matchMedia', () => preference);
  loadPage('index.html');
  await mountHome(document, '?theme=unknown');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(el('home-link').search).toBe('?hl=en');
  preference.matches = false;
  preference.onchange();
  expect(document.documentElement.dataset.theme).toBe('light');
});

it('exposes the source shortcut destination and named icon controls', async () => {
  loadPage('index.html');
  await mountHome(document, '');
  expect(el('source-title').getAttribute('tabindex')).toBe('-1');
  expect(el('history-title').hasAttribute('tabindex')).toBe(false);
  for (const button of [
    el('settings'),
    el('theme'),
    document.querySelector('.lesson-card .info'),
  ]) {
    expect(button.classList.contains('icon-button')).toBe(true);
    expect(button.title).toBe(button.getAttribute('aria-label'));
  }
});

it('offers light mode on a dark OS and carries an explicit switch into navigation', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
  const button = el('theme');
  expect(button.tagName).toBe('BUTTON');
  expect(button.querySelector('svg')).not.toBeNull();
  expect(button.getAttribute('aria-label')).toBe('ライトモードに切り替える');
  button.click();
  expect(button.getAttribute('aria-label')).toBe('ダークモードに切り替える');
  expect(document.querySelector('.lesson-card a').getAttribute('href')).toBe(
    './lesson.html?hl=ja&theme=light#example-filter'
  );
});

it('refreshes cached history on Back, including when storage is unavailable', async () => {
  const window = createPageWindow();
  const { document } = window;
  const el = (id) => document.getElementById(id);
  loadPage('index.html', document);
  await mountHome(document, '?hl=ja&theme=dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(document.querySelector('.lesson-card a').getAttribute('href')).toBe(
    './lesson.html?hl=ja&theme=dark#example-filter'
  );
  const restored = () =>
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  await saveResult({ id: 'x', date: 5, elapsed: 0, inputs: 1, mistakes: 0, corrections: 0 });
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
  expect(el('history').children).toHaveLength(0);
  restored();
  await vi.waitFor(() => expect(el('history').children).toHaveLength(1));
  vi.stubGlobal('indexedDB', undefined);
  restored();
  await vi.waitFor(() => expect(el('totals').textContent).toContain('履歴を読み込めません'));
});

it('starts a home sample without a file picker or a network request', async () => {
  loadPage('index.html');
  await mountHome(document, '');
  const sample = document.querySelector('a[href*="#example-"]');
  expect(sample.pathname).toBe('/lesson.html');
  loadPage('lesson.html');
  vi.stubGlobal('fetch', vi.fn());
  await mountPractice(document, sample.search, sample.hash);
  expect(el('source')).toBeNull();
  expect(el('practice').hidden).toBe(false);
  expect(el('code').textContent.length).toBeGreaterThan(0);
  expect(fetch).not.toHaveBeenCalled();
});

it('can start a new lesson if a history bookmark no longer exists', async () => {
  loadPage('lesson.html');
  window.history.replaceState(null, '', '/lesson.html#missing');
  try {
    await import('../../../src/lesson-page.js');
  } finally {
    window.history.replaceState(null, '', '/');
  }
  expect(el('notice').textContent).toContain('no longer saved');
  expect(el('workspace').hidden).toBe(true);
});

it('removes only the selected snapshot and keeps its history and pinned reference', async () => {
  const dir = 'long-folder-name-for-lessons/src';
  const permalink = `https://github.com/octo/demo/blob/${'b'.repeat(40)}/${dir}/index.js`;
  const { id, revision } = await registerSource({ text: 'x', name: 'index.js', permalink });
  await saveResult({
    id: 'run',
    fileKey: id,
    revision,
    segment: 0,
    permalink,
    date: 0,
    elapsed: 1260,
    inputs: 1,
    mistakes: 0,
    corrections: 0,
  });
  loadPage('index.html');
  await mountHome(document, '');
  const card = el('library').lastElementChild;
  expect(el('history').textContent).toContain('1.3 s');
  expect(card.querySelector('a').textContent).toContain('bbbbbbb');
  expect(card.querySelector('a').textContent).toContain('1 / 1');
  expect(card.querySelector('[popover]').textContent).toContain(dir);
  const remove = card.querySelector('[popover] button');
  const confirm = vi.fn(() => false);
  vi.stubGlobal('confirm', confirm);
  remove.click();
  expect(confirm).toHaveBeenCalledWith(
    'Remove this lesson and its progress? Previous scores are kept.'
  );
  expect(await listSources()).toHaveLength(1);
  vi.stubGlobal('confirm', () => true);
  const db = indexedDB;
  vi.stubGlobal('indexedDB', undefined);
  remove.click();
  await vi.waitFor(() => expect(el('removal-notice').textContent).toContain('Could not remove'));
  vi.stubGlobal('indexedDB', db);
  remove.click();
  await vi.waitFor(() => expect(el('library').children).toHaveLength(1));
  expect(await listSources()).toHaveLength(0);
  expect(document.activeElement).toBe(document.querySelector('.add-shortcut'));
  expect(el('history').querySelector('a').href).toBe(permalink);
});

it('never advertises a snapshot after a failed save', async () => {
  vi.stubGlobal('indexedDB', undefined);
  loadPage('index.html');
  await mountHome(document, '');
  Object.defineProperty(el('source'), 'files', { value: [new File(['x'], 'demo.js')] });
  el('source').dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(el('notice').textContent).toContain('Could not save'));
  expect(el('library').children).toHaveLength(1);
});

it('orders history by practice time rather than database key', async () => {
  for (const [id, date, inputs] of [
    ['a', 2000, 2],
    ['b', 1000, 1],
    ['c', 3000, 3],
  ]) {
    await saveResult({ id, date, inputs, elapsed: 1000, mistakes: 0, corrections: 0 });
  }
  loadPage('index.html');
  await mountHome(document, '');
  expect(
    Array.from(el('history').children, (item) => item.textContent.match(/Inputs: (\d+)/)?.[1])
  ).toEqual(['3', '2', '1']);
});

it('does not discard saved results on cancellation or failed deletion', async () => {
  const row = { id: 'result', date: 1, elapsed: 23, inputs: 2, corrections: 0, mistakes: 0 };
  await saveResult(row);
  loadPage('index.html');
  await mountHome(document, '');
  vi.stubGlobal('confirm', () => false);
  el('clear').click();
  expect(await loadHistory()).toEqual([row]);
  vi.stubGlobal('confirm', () => true);
  const db = indexedDB;
  vi.stubGlobal('indexedDB', undefined);
  el('clear').click();
  await vi.waitFor(() => expect(el('totals').textContent).toBe('Could not clear local history.'));
  vi.stubGlobal('indexedDB', db);
  el('clear').click();
  await vi.waitFor(() => expect(el('clear').hidden).toBe(true));
  expect(await loadHistory()).toEqual([]);
});
