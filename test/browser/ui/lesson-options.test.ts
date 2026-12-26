import { beforeEach, expect, it, vi } from 'vitest';
import { createPageWindow, loadPage } from './load-page.ts';
import { el, required, find } from './elements.ts';
import type { Analysis } from '../../../src/syntax/analyze.ts';
import { mountHome } from '../../../src/ui/home/page.tsx';
import { mountPractice } from '../../../src/ui/practice/page.tsx';
import { clearHistory, loadHistory, saveResult } from '../../../src/data/indexeddb-history.ts';
import { registerSource } from '../../../src/data/library.ts';
import { loadRanges } from '../../../src/syntax/load.ts';
vi.mock('../../../src/syntax/load.ts', () => ({ loadRanges: vi.fn() }));
beforeEach(() => {
  vi.mocked(loadRanges).mockReset();
  localStorage.setItem('code-typing:practice-mode', '');
});
async function mount(name: string, text: string) {
  const source = await registerSource({ name, text });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${source.id}`);
  el('stop').click();
  return source;
}
async function toggle(option: string) {
  el(option).click();
  await vi.waitFor(() => expect(el('options-notice').textContent).not.toBe('Analyzing syntax…'));
}

it.each([
  ['code', true, 'a b\nc\n'],
  ['none', true, 'a bc'],
  ['all', true, 'a b\n\nc\n'],
  ['code', false, '  a b\n\tc\n'],
  ['none', false, '  a b\tc'],
  ['all', false, '  a b\n\n\tc\n'],
])(
  'practices plain text with Enter on %s lines and skip indentation=%s',
  async (enter, indent, target) => {
    const text = '  a b\n \t\n\tc\n';
    await mount('example.txt', text);
    expect(el('enter-code').checked).toBe(true);
    expect(el('skip-indentation').checked).toBe(true);
    await toggle(`enter-${enter}`);
    if (!indent) await toggle('skip-indentation');
    el('start').click();
    expect(el('code').textContent).toBe(text);
    type(target);
    await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
    expect((await loadHistory())[0]?.inputs).toBe(target.length);
    expect(loadRanges).not.toHaveBeenCalled();
    el('finish').click();
    await toggle(enter === 'code' ? 'enter-none' : 'enter-code');
    expect(el('progress').textContent).toBe('1 / 1 segments saved');
  }
);

function type(text: string) {
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: text, cancelable: true })
  );
}
it('ignores unrelated fields in an existing lesson’s segment limits', async () => {
  const limits = {
    maxLines: 2,
    maxPoints: 10,
    typeIndent: true,
    enterLines: 'none',
    comments: true,
  };
  const source = await registerSource({ name: 'limits.txt', text: '  a\nb' }, { limits });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${source.id}`);
  expect(loadRanges).not.toHaveBeenCalled();
  type('a\nb');
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
});

it('applies deferred settings to the next attempt after another tab clears history', async () => {
  const source = await registerSource({ name: 'clear.js', text: '// note\nx' });
  loadPage('lesson.html');
  const practice = required(await mountPractice(document, '', `#${source.id}`));
  vi.mocked(loadRanges).mockResolvedValue({ comments: [[0, 7]], terminators: [] });
  el('skip-comments').click();
  expect(loadRanges).not.toHaveBeenCalled();
  await clearHistory();
  await practice.refresh();
  el('start').click();
  expect(el('active-segment').textContent).toContain('Skip comments');
  type('x');
  await vi.waitFor(async () =>
    expect(await loadHistory()).toMatchObject([{ mode: 'comments', inputs: 1 }])
  );
});

it('loads syntax on demand and reuses ranges across both independent options', async () => {
  const source = await mount('emoji.ts', '// 🐈\nx;');
  expect(loadRanges).not.toHaveBeenCalled();
  const pending = Promise.withResolvers<Analysis>();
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
  expect(find('.cursor', el('code')).textContent).toBe('x');
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', cancelable: true })
  );
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(await loadHistory()).toMatchObject([
    { fileKey: source.id, mode: 'comments+terminators', inputs: 1, mistakes: 0 },
  ]);
  el('finish').click();
  await toggle('skip-comments');
  expect(el('progress').textContent).toBe('1 / 1 segments saved');
  el('start').click();
  expect(find('.cursor', el('code')).textContent).toBe('/');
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
  expect(el('totals').textContent).toContain('No syntax skipping: Lessons: 1 · Inputs: 8');
  expect(el('totals').textContent).toContain(
    'Skip comments and statement semicolons: Lessons: 1 · Inputs: 1'
  );
  expect(el('history').firstElementChild?.textContent).toContain(
    'Skip comments and statement semicolons'
  );
});
it('uses the latest settings if preferences change while syntax analysis is pending', async () => {
  await mount('lesson.js', '// note\nx;');
  const pending = Promise.withResolvers<Analysis>();
  vi.mocked(loadRanges).mockReturnValueOnce(pending.promise);
  el('skip-comments').click();
  await vi.waitFor(() => expect(loadRanges).toHaveBeenCalledTimes(1));
  el('skip-terminators').click();
  el('skip-comments').click();
  pending.resolve({ comments: [[0, 7]], terminators: [[9, 10]] });
  await vi.waitFor(() => expect(el('start').disabled).toBe(false));
  el('start').click();
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–2 · Skip statement semicolons');
  expect(find('.cursor', el('code')).textContent).toBe('/');
  expect(loadRanges).toHaveBeenCalledTimes(1);
});

it('discards projected segments if skipping is turned off during analysis', async () => {
  await mount('lesson.js', '// note\nx;');
  const pending = Promise.withResolvers<Analysis>();
  vi.mocked(loadRanges).mockReturnValueOnce(pending.promise);
  el('skip-comments').click();
  await vi.waitFor(() => expect(loadRanges).toHaveBeenCalledTimes(1));
  el('skip-comments').click();
  pending.resolve({ comments: [[0, 7]], terminators: [] });
  // Let the resolved parser result propagate through the lesson preparation.
  await new Promise((resolve) => setTimeout(resolve, 0));
  el('start').click();
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–2');
  expect(find('.cursor', el('code')).textContent).toBe('/');
});

it('uses newly saved preferences from the next source segment without rewriting the result', async () => {
  const { text } = await mount('lesson.js', ['a;', ...Array<string>(19).fill(''), 'b;'].join('\n'));
  vi.mocked(loadRanges).mockResolvedValueOnce({
    comments: [],
    terminators: [
      [1, 2],
      [text.length - 1, text.length],
    ],
  });
  el('start').click();
  type('a');
  el('skip-terminators').click();
  expect(el('entry').value).toBe('a');
  expect(loadRanges).not.toHaveBeenCalled();
  type(';\n');
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(required((await loadHistory())[0]).mode).toBeUndefined();
  el('next').click();
  await vi.waitFor(() =>
    expect(el('active-segment').textContent).toBe('2/2 · lines 21–21 · Skip statement semicolons')
  );
  type('b');
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(await loadHistory()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ segment: 1, mode: 'terminators', inputs: 1 }),
    ])
  );
});

it('prepares the new mode on stop but does not steal focus from settings during analysis', async () => {
  await mount('lesson.js', 'x;');
  const pending = Promise.withResolvers<Analysis>();
  vi.mocked(loadRanges).mockReturnValueOnce(pending.promise);
  el('start').click();
  el('skip-terminators').click();
  expect(loadRanges).not.toHaveBeenCalled();
  el('stop').click();
  expect(el('start').disabled).toBe(true);
  el('settings').focus();
  pending.resolve({ comments: [], terminators: [[1, 2]] });
  await vi.waitFor(() => expect(el('start').disabled).toBe(false));
  expect(document.activeElement).toBe(el('settings'));
  el('start').click();
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–1 · Skip statement semicolons');
});

it.each([
  ['comments', ['skip-comments'], 'x;', 'Skip comments'],
  ['terminators', ['skip-terminators'], '// note\nx', 'Skip statement semicolons'],
  [undefined, ['skip-comments', 'skip-comments'], '// note\nx;', 'No syntax skipping'],
])('saves precisely the selected mode: %s', async (mode, switches, target, label) => {
  const text = '// note\nx;';
  const source = await mount('lesson.js', text);
  vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [[0, 7]], terminators: [[9, 10]] });
  for (const option of switches) await toggle(option);
  expect(el('options-notice').textContent).toBe('');
  el('start').click();
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–2' + (mode ? ` · ${label}` : ''));
  el('entry').dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: target, cancelable: true })
  );
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  const row = required((await loadHistory())[0]);
  expect(row.fileKey).toBe(source.id);
  expect(row.mode).toBe(mode);
  expect(row.inputs).toBe(Array.from(target).length);
  loadPage('index.html');
  await mountHome(document, '');
  expect(find('small', required(el('library').lastElementChild)).textContent).toBe(
    'Whole lesson: 1 / 1 complete'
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
  expect(el('progress').hidden).toBe(false);
  expect(el('progress').textContent).toBe('With these settings: 0 / 1 complete');
  expect(el('options-notice').textContent).toBe('');
  el('start').click();
  type('x');
  await vi.waitFor(() =>
    expect(el('progress').textContent).toBe('With these settings: 1 / 1 complete')
  );
  expect(await loadHistory()).toMatchObject([{ segment: 1 }]);
  el('finish').click();
  await toggle('skip-comments');
  expect(el('progress').textContent).toBe('1 / 2 segments saved');
  expect(el('segment').selectedIndex).toBe(0);
  loadPage('index.html');
  await mountHome(document, '');
  expect(el('library').lastElementChild?.textContent).toContain('Whole lesson: 1 / 2 complete');
});

it('restores the visible settings after Back and synchronizes them when storage changes', async () => {
  const view = createPageWindow();
  loadPage('index.html', view.document);
  await mountHome(view.document, '');
  const comments = el('skip-comments', view.document);
  const terminators = el('skip-terminators', view.document);
  expect([comments.checked, terminators.checked]).toEqual([false, false]);
  view.localStorage.setItem('code-typing:practice-mode', 'comments');
  view.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  expect([comments.checked, terminators.checked]).toEqual([true, false]);
  view.localStorage.clear();
  view.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect([comments.checked, terminators.checked]).toEqual([true, true]);
});

it('allows practice when browser storage denies access to preferences', async () => {
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Storage disabled', 'SecurityError');
  });
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage disabled', 'SecurityError');
  });
  try {
    vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [], terminators: [[1, 2]] });
    await mount('lesson.js', 'x;');
    expect(el('skip-terminators').checked).toBe(true);
    await toggle('skip-comments');
    expect(find('[role="status"]', el('practice-settings')).textContent).toBe(
      'Could not save practice settings in this browser.'
    );
    el('start').click();
    expect(el('active-segment').textContent).toContain('Skip statement semicolons');
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});

it('keeps full text available for unsupported and unparsable sources', async () => {
  await mount('readme.txt', '// a');
  await toggle('skip-terminators');
  expect(loadRanges).not.toHaveBeenCalled();
  await mount('readme.py', '# a');
  expect(el('skip-terminators').checked).toBe(true);
  expect(loadRanges).not.toHaveBeenCalled();
  vi.mocked(loadRanges).mockRejectedValueOnce(new Error('failed'));
  await toggle('skip-comments');
  expect(el('start').disabled).toBe(true);
  expect(el('options-notice').textContent).toContain('Could not analyze');
  await toggle('skip-comments');
  expect(el('start').disabled).toBe(false);
  vi.mocked(loadRanges).mockResolvedValueOnce({ comments: [[0, 3]], terminators: [] });
  await toggle('skip-comments');
  expect(el('segment').options).toHaveLength(0);
  expect(el('progress').hidden).toBe(true);
  expect(el('start').disabled).toBe(true);
  expect(el('options-notice').textContent).toContain('Nothing to type');
});
