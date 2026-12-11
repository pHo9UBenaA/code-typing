// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { loadHistory, saveResult } from '../../src/data/indexeddb-history.js';
import { mountHome } from '../../src/ui/home.js';
import { mountPractice } from '../../src/ui/app.js';

const el = (id) => document.getElementById(id);
function loadPage(file) {
  document.body.innerHTML = readFileSync(file, 'utf8').split('<body>')[1].split('</body>')[0];
}
beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

it('links to a real lesson document and keeps input on the code surface', async () => {
  loadPage('index.html');
  await mountHome(document, '?hl=ja');
  expect(el('entry')).toBeNull();
  expect(el('lesson-link').getAttribute('href')).toBe('./lessons.html?hl=ja');
  expect(el('create-link').getAttribute('href')).toBe('./lesson.html?hl=ja#create');
  loadPage('lesson.html');
  await mountPractice(document, '?hl=ja');
  expect(el('history')).toBeNull();
  expect(el('home-link').getAttribute('href')).toBe('./index.html?hl=ja');
  expect(el('code').parentElement).toBe(el('entry').parentElement);
  expect(el('entry').getAttribute('aria-label')).toBeTruthy();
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
  expect(el('create-link').getAttribute('href')).toBe('./lesson.html?hl=ja&theme=light#create');
});

it('refreshes cached history on Back, including when storage is unavailable', async () => {
  loadPage('index.html');
  await mountHome(document, '?hl=ja&theme=dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(el('lesson-link').getAttribute('href')).toBe('./lessons.html?hl=ja&theme=dark');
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

it('starts a catalog lesson without a file picker or a network request', async () => {
  loadPage('lessons.html');
  await import('../../src/catalog-page.js');
  const sample = document.querySelector('a[href*="#example-"]');
  expect(sample.pathname).toBe('/lesson.html');
  loadPage('lesson.html');
  vi.stubGlobal('fetch', vi.fn());
  await mountPractice(document, sample.search, sample.hash);
  expect(el('source-setup').hidden).toBe(true);
  expect(el('practice').hidden).toBe(false);
  expect(el('code').textContent.length).toBeGreaterThan(0);
  expect(fetch).not.toHaveBeenCalled();
});

it('can start a new lesson if a history bookmark no longer exists', async () => {
  loadPage('lesson.html');
  await mountPractice(document, '', '#missing');
  expect(el('notice').textContent).toContain('no longer in local history');
  expect(el('source-setup').hidden).toBe(false);
});

it('does not discard saved results on cancellation or failed deletion', async () => {
  const row = { id: 'result', date: 1, elapsed: 23, inputs: 2, corrections: 0, mistakes: 0 };
  await saveResult(row);
  loadPage('index.html');
  await mountHome(document, '');
  vi.stubGlobal('confirm', () => false);
  await el('clear').onclick();
  expect(await loadHistory()).toEqual([row]);
  vi.stubGlobal('confirm', () => true);
  const db = indexedDB;
  vi.stubGlobal('indexedDB', undefined);
  await el('clear').onclick();
  expect(el('totals').textContent).toBe('Could not clear local history.');
  vi.stubGlobal('indexedDB', db);
  await el('clear').onclick();
  expect(await loadHistory()).toEqual([]);
  expect(el('clear').disabled).toBe(true);
});
