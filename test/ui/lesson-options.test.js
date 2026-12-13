// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { loadPage } from './load-page.js';
import { mountHome } from '../../src/ui/home.js';
import { mountPractice } from '../../src/ui/app.js';
import { loadHistory, saveResult } from '../../src/data/indexeddb-history.js';
import { registerSource } from '../../src/data/library.js';
import { loadRanges } from '../../src/syntax/load.js';
vi.mock('../../src/syntax/load.js', () => ({ loadRanges: vi.fn() }));
beforeEach(() => vi.mocked(loadRanges).mockReset());
const el = (id) => document.getElementById(id);
async function mount(name, text) {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const source = await registerSource({ name, text });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${source.id}`);
  el('stop').click();
  return source;
}
async function toggle(option) {
  el(option).click();
  await vi.waitFor(() => expect(el('practice-options').disabled).toBe(false));
}
it('loads syntax on demand and reuses ranges across both independent options', async () => {
  const source = await mount('emoji.ts', '// 🐈\nx;');
  expect(el('practice-options').hidden).toBe(false);
  expect(loadRanges).not.toHaveBeenCalled();
  const pending = Promise.withResolvers();
  vi.mocked(loadRanges).mockReturnValueOnce(pending.promise);
  el('skip-comments').click();
  expect(el('start').disabled).toBe(true);
  expect(el('options-notice').textContent).toBe('Analyzing syntax…');
  pending.resolve({ comments: [[0, 5]], terminators: [[7, 8]] });
  await vi.waitFor(() => expect(el('start').disabled).toBe(false));
  expect(loadRanges).toHaveBeenCalledWith(source.text, 'typescript');
  await toggle('skip-terminators');
  el('start').click();
  expect(el('code').textContent).toBe(source.text);
  expect(el('code').querySelector('.cursor').textContent).toBe('x');
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', cancelable: true })
  );
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(await loadHistory()).toMatchObject([
    { fileKey: source.id, mode: 'both', inputs: 1, mistakes: 0 },
  ]);
  el('finish').click();
  await toggle('skip-comments');
  expect(el('progress').textContent).toBe('0 / 1 segments saved');
  el('start').click();
  expect(el('code').querySelector('.cursor').textContent).toBe('/');
  el('stop').click();
  await toggle('skip-comments');
  expect(el('progress').textContent).toBe('1 / 1 segments saved');
  expect(loadRanges).toHaveBeenCalledTimes(1);
  await saveResult({
    fileKey: source.id,
    segment: 0,
    id: 'full',
    date: 1,
    inputs: 8,
    mistakes: 2,
    corrections: 0,
    elapsed: 100,
  });
  loadPage('index.html');
  await mountHome(document, '');
  expect(el('totals').textContent).toContain('Full text: Lessons: 1 · Inputs: 8');
  expect(el('totals').textContent).toContain(
    'Skip comments and statement semicolons: Lessons: 1 · Inputs: 1'
  );
  expect(el('history').firstElementChild.textContent).toContain(
    'Skip comments and statement semicolons'
  );
});
it.each([
  ['comments', ['skip-comments'], 'x;', 'Skip comments'],
  ['terminators', ['skip-terminators'], '// note\nx', 'Skip statement semicolons'],
  [undefined, ['skip-comments', 'skip-comments'], '// note\nx;', 'Full text'],
])('saves precisely the selected mode: %s', async (mode, switches, target, label) => {
  const text = '// note\nx;';
  const source = await mount('lesson.js', text);
  vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [[0, 7]], terminators: [[9, 10]] });
  for (const option of switches) await toggle(option);
  expect(el('options-notice').textContent).toBe('');
  expect(el('hint').textContent).toContain(' Stop to change practice options.');
  expect(el('skip-terminators').parentElement.hidden).toBe(false);
  el('start').click();
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–2' + (mode ? ` · ${label}` : ''));
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: target, cancelable: true })
  );
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  const [row] = await loadHistory();
  expect(row.fileKey).toBe(source.id);
  expect(row.mode).toBe(mode);
  expect(row.inputs).toBe([...target].length);
  loadPage('index.html');
  await mountHome(document, '');
  expect(el('library').lastElementChild.querySelector('small').textContent).toBe(
    `${mode ? 0 : 1} / 1 segments saved`
  );
  if (mode) expect(el('history').textContent).toContain(label);
});

it('removes a fully skipped segment from numbering without treating the whole file as empty', async () => {
  const intro = '/*' + 'a\n'.repeat(20) + '*/';
  await mount('multi.js', intro + '\nx');
  vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [[0, intro.length]], terminators: [] });
  await toggle('skip-comments');
  expect(el('segment').options).toHaveLength(1);
  expect(el('segment').value).toContain('lines 21–22');
  expect(el('progress').textContent).toBe('0 / 1 segments saved');
  expect(el('options-notice').textContent).toBe('');
});

it('keeps full text available for unsupported and unparsable sources', async () => {
  await mount('readme.txt', '// a');
  expect(el('practice-options').hidden).toBe(true);
  await mount('readme.py', '# a');
  expect(el('skip-terminators').parentElement.hidden).toBe(true);
  vi.mocked(loadRanges).mockRejectedValueOnce(new Error('failed'));
  await toggle('skip-comments');
  expect(el('start').disabled).toBe(true);
  expect(el('options-notice').textContent).toContain('Could not analyze');
  await toggle('skip-comments');
  expect(el('start').disabled).toBe(false);
  vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [[0, 3]], terminators: [] });
  await toggle('skip-comments');
  expect(el('segment').options).toHaveLength(0);
  expect(el('start').disabled).toBe(true);
  expect(el('options-notice').textContent).toContain('Nothing to type');
});
