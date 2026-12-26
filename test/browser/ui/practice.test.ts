import '../../../src/ui/style.css';
import { loadPage } from './load-page.ts';
import { el, find, required } from './elements.ts';
import { beforeEach, expect, it, vi } from 'vitest';
import { registerSource, resetProgress } from '../../../src/data/library.ts';
import { mountHome } from '../../../src/ui/home/page.tsx';
import { mountPractice } from '../../../src/ui/practice/page.tsx';
import * as historyStore from '../../../src/data/indexeddb-history.ts';
import { loadHistory } from '../../../src/data/indexeddb-history.ts';

vi.mock('../../../src/data/indexeddb-history.ts', { spy: true });

beforeEach(() => {
  vi.mocked(historyStore.loadHistory).mockReset();
  vi.mocked(historyStore.commitScores).mockReset();
  vi.mocked(historyStore.practiceSnapshot).mockReset();
  loadPage('lesson.html');
});

async function selectFile(text: string, name = 'practice.txt') {
  const { id } = await registerSource({ name, text });
  await mountPractice(document, '', `#${id}`);
}
async function openHome() {
  loadPage('index.html');
  await mountHome(document, '');
}
function type(data: string | null, inputType = 'insertText') {
  el('entry').dispatchEvent(new InputEvent('beforeinput', { inputType, data, cancelable: true }));
}

it('starts in system appearance and can switch either way without losing the lesson', async () => {
  await selectFile('   <img>\tx', '<b>file</b>');
  expect(el('workspace').hidden, el('notice').textContent).toBe(false);
  el('start').click();
  expect(document.activeElement).toBe(el('entry'));
  expect(document.getElementById('source')).toBeNull();
  expect(el('segment-setup').hidden).toBe(true);
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–1');
  expect(el('filename').children.length).toBe(0);
  expect(el('code').querySelector('img')).toBeNull();
  expect(el('code').textContent).toBe('   <img>\tx');
  expect(find('.cursor', el('code')).textContent).toBe('<');
  expect(el('theme').getAttribute('aria-label')).toBe('Switch to dark mode');
  const firstBlock = el('code').firstElementChild;
  type('<img>');
  expect(el('code').firstElementChild).toBe(firstBlock);
  expect(find('.correct', el('code')).textContent).toBe('<img>');
  for (const mode of ['dark', 'light']) {
    el('theme').click();
    expect(document.documentElement.dataset.theme).toBe(mode);
  }
  el('tab').click();
  type('z', 'insertFromPaste');
  expect(el('entry').value).toBe('<img>\t');
  type('x');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  const record = required((await loadHistory())[0]);
  expect(Object.keys(record).sort()).toEqual([
    'corrections',
    'date',
    'elapsed',
    'fileKey',
    'id',
    'inputs',
    'mistakes',
    'revision',
    'segment',
  ]);
  expect(record.inputs).toBe(7);
});

it('keeps keyboard focus on settings when the initial lesson finishes loading', async () => {
  const history =
    Promise.withResolvers<Awaited<ReturnType<typeof historyStore.practiceSnapshot>>>();
  vi.mocked(historyStore.practiceSnapshot).mockReturnValueOnce(history.promise);
  const loading = mountPractice(document, '', '#example-filter');
  el('settings').focus();
  history.resolve({ records: [], generation: 0, source: undefined });
  await loading;
  expect(el('practice').hidden).toBe(false);
  expect(document.activeElement).toBe(el('settings'));
});

it('ignores a late IME commit from an input that was replaced on restart', async () => {
  await selectFile('猫');
  const previousEntry = el('entry');
  previousEntry.dispatchEvent(new CompositionEvent('compositionstart'));
  el('stop').click();
  el('start').click();
  previousEntry.dispatchEvent(new CompositionEvent('compositionend', { data: '猫' }));
  expect(el('outcome').hidden).toBe(true);
  expect(el('entry').value).toBe('');
  expect(await loadHistory()).toEqual([]);
});

it('restores the accepted text after a non-cancelable edit and blocks clipboard insertion', async () => {
  await selectFile('ab');
  el('start').click();
  const field = el('entry');
  field.dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: 'a', cancelable: false })
  );
  field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'a' }));
  expect(field.value).toBe('a');
  expect(field.dispatchEvent(new Event('paste', { cancelable: true }))).toBe(false);
  expect(field.dispatchEvent(new Event('drop', { cancelable: true }))).toBe(false);
  field.value = 'replaced';
  field.dispatchEvent(
    new InputEvent('input', { inputType: 'insertReplacementText', data: 'replaced' })
  );
  expect(field.value).toBe('a');
  expect([field.selectionStart, field.selectionEnd]).toEqual([1, 1]);
  expect((await loadHistory()).length).toBe(0);
});

it('keeps practice available without a database and never turns late input into a second result', async () => {
  await selectFile('ab');
  vi.stubGlobal('indexedDB', undefined);
  type('abc');
  expect(find('.wrong', el('code')).textContent).toBe('c');
  type(null, 'deleteContentBackward');
  type('after completion');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Not saved'));
  expect(el('metrics').textContent).toContain('Inputs: 4');
  expect(el('progress').textContent).toBe('0 / 1 segments saved');
});

it('ignores a canceled selection and reports an unreadable file without exposing its error', async () => {
  await openHome();
  el('source').dispatchEvent(new Event('change'));
  expect(el('notice').textContent).toBe('');
  Object.defineProperty(el('source'), 'files', {
    value: [
      {
        size: 1,
        arrayBuffer() {
          throw new Error('private path');
        },
      },
    ],
  });
  el('source').dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(el('notice').textContent).toBe('Could not open this file.'));
  expect(el('library').children).toHaveLength(1);
  expect(el('source').disabled).toBe(false);
});

it('resumes the first unfinished segment when a saved lesson is reopened', async () => {
  const lines = 'x\n'.repeat(20);
  await selectFile(lines + 'y');
  el('start').click();
  type(lines);
  await vi.waitFor(() => expect(el('progress').textContent).toBe('1 / 2 segments saved'));
  el('next').click();
  expect(el('code').textContent).toBe('y');
  type('z');
  el('stop').click();
  await selectFile(lines + 'y');
  expect(el('entry').value).toBe('');
  expect(el('code').textContent).toBe('y');
  expect(await loadHistory()).toHaveLength(1);
  el('stop').click();
  el('segment').selectedIndex = 0;
  expect(el('resume').hidden).toBe(false);
  el('resume').click();
  expect(el('active-segment').textContent).toBe('2/2 · lines 21–21');
  expect(el('tab').hidden).toBe(true);
});

it('narrows large segment lists to a range without losing the source position', async () => {
  const file = await registerSource(
    { name: 'many.txt', text: 'x'.repeat(2048) + 'y' },
    { limits: { maxLines: 1, maxPoints: 1 } }
  );
  await mountPractice(document, '', `#${file.id}`);
  el('stop').click();
  const ranges = el('segment-range');
  expect(ranges.labels[0]?.textContent).toContain('Segment range');
  expect(Array.from(ranges.options, (option) => option.text)).toEqual([
    '1–1024',
    '1025–2048',
    '2049–2049',
  ]);
  expect(ranges.selectedIndex).toBe(0);
  ranges.selectedIndex = 1;
  ranges.dispatchEvent(new Event('change'));
  const select = el('segment');
  expect(select.options).toHaveLength(1024);
  select.selectedIndex = 1;
  select.dispatchEvent(new Event('change'));
  el('start').click();
  expect(el('active-segment').textContent).toContain('1026/2049');
  el('stop').click();
  expect(el('segment-range').selectedIndex).toBe(1);
  expect(el('segment').selectedIndex).toBe(1);
  expect(el('segment').value).toContain('1026/2049');
  el('segment-range').selectedIndex = 2;
  el('segment-range').dispatchEvent(new Event('change'));
  expect(el('segment').options).toHaveLength(1);
  el('start').click();
  type('y');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect((await loadHistory())[0]?.segment).toBe(2048);
});

it('starts the segment chosen in setup and keeps that choice when practice stops', async () => {
  await selectFile('first\n'.repeat(20) + 'last');
  el('stop').click();
  const selector = el('segment');
  selector.selectedIndex = 1;
  selector.dispatchEvent(new Event('change'));
  el('start').click();
  expect(el('code').textContent).toBe('last');
  el('stop').click();
  expect(selector.selectedIndex).toBe(1);
});

it('offers the built-in lesson if storage is unavailable but does not pretend a saved file loaded', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await mountPractice(document, '', '#example-filter');
  expect(el('storage-notice').textContent).toBe(
    'Local history unavailable. You can still practice.'
  );
  expect(document.activeElement).toBe(el('entry'));
  loadPage('lesson.html');
  await mountPractice(document, '', '#missing');
  expect(el('workspace').hidden).toBe(true);
  expect(el('notice').textContent).toBe('Could not load saved lessons.');
});

it('serializes a second completion behind the first, keeping its own failure status', async () => {
  await selectFile('x');
  const first = Promise.withResolvers<boolean>();
  const save = vi
    .mocked(historyStore.commitScores)
    .mockImplementationOnce(() => first.promise)
    .mockRejectedValueOnce(new Error('second attempt failed'));
  type('x');
  el('finish').click();
  el('start').click();
  type('x');
  expect(save).toHaveBeenCalledTimes(1);
  expect(el('outcome').hidden).toBe(false);
  expect(el('entry').value).toBe('');
  expect(el('saved').textContent).toBe('Saving…');
  const record = required(save.mock.calls[0]?.[0][0]);
  await historyStore.saveResult(record);
  first.resolve(true);
  await vi.waitFor(() => expect(el('retry').hidden).toBe(false));
  expect(save.mock.calls[1]?.[0]).toHaveLength(1);
  await vi.waitFor(() => expect(el('progress').textContent).toBe('1 / 1 segments saved'));
  expect(el('saved').textContent).toBe('Not saved. Local history was not updated.');
  expect(el('retry').hidden).toBe(false);
});

it('retries the same result ID when a completion occurs during a failed save', async () => {
  await selectFile('x');
  const first = Promise.withResolvers<boolean>();
  const save = vi.mocked(historyStore.commitScores).mockImplementationOnce(() => first.promise);
  type('x');
  expect(el('saved').textContent).toBe('Saving…');
  el('finish').click();
  el('start').click();
  type('x');
  first.reject(new Error('first attempt failed late'));
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(el('retry').hidden).toBe(true);
  expect(save.mock.calls[1]?.[0][0]).toEqual(required(save.mock.calls[0]?.[0][0]));
  expect(await loadHistory()).toHaveLength(2);
});

it('keeps an unsaved result across segments, without polling or retaining typed text', async () => {
  const first = 'a'.repeat(1000);
  await selectFile(first + 'bc');
  const save = vi.mocked(historyStore.commitScores).mockRejectedValueOnce(new Error('offline'));
  type(first);
  await vi.waitFor(() => expect(el('retry').hidden).toBe(false));
  expect(el('entry').value).toBe('');
  el('next').click();
  type('x🐈');
  expect(el('hint').textContent).toContain('Backspace');
  expect(el('retry').closest('[hidden]')).toBeNull();
  type(null, 'deleteContentBackward');
  expect(el('entry').value).toBe('x');
  type(null, 'deleteContentBackward');
  expect(save).toHaveBeenCalledTimes(1);
  type('bc');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect((await loadHistory()).map((r) => required(r.segment)).toSorted((a, b) => a - b)).toEqual([
    0, 1,
  ]);
  expect(save).toHaveBeenCalledTimes(2);
});

it('does not retry an already committed score when only the progress read fails', async () => {
  await selectFile('x');
  vi.mocked(historyStore.practiceSnapshot).mockRejectedValueOnce(new Error('cannot read'));
  type('x');
  await vi.waitFor(() => expect(el('saved').textContent).toBe('Saved in this browser.'));
  expect(el('retry').hidden).toBe(true);
  expect(el('storage-notice').textContent).toContain('unavailable');
  expect(el('progress').hidden).toBe(true);
  expect(await loadHistory()).toHaveLength(1);
});

it('discards a failed retry after another tab clears history', async () => {
  await selectFile('x');
  vi.mocked(historyStore.commitScores).mockRejectedValueOnce(new Error('offline'));
  type('x');
  await vi.waitFor(() => expect(el('retry').hidden).toBe(false));
  await historyStore.clearHistory();
  el('retry').click();
  await vi.waitFor(() => expect(el('storage-notice').textContent).toContain('cleared'));
  expect(await loadHistory()).toEqual([]);
  expect(el('retry').hidden).toBe(true);
  el('start').click();
  type('x');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toHaveLength(1);
});

it('drops pending scores on exit and rechecks the source revision when restored', async () => {
  const file = await registerSource({ name: 'old', text: 'x' });
  const practice = required(await mountPractice(document, '', `#${file.id}`));
  vi.mocked(historyStore.commitScores).mockRejectedValueOnce(new Error('offline'));
  type('x');
  await vi.waitFor(() => expect(el('retry').hidden).toBe(false));
  practice.leave();
  expect(el('retry').hidden).toBe(true);
  await resetProgress(file);
  practice.restore(new PageTransitionEvent('pageshow', { persisted: false }));
  expect(el('workspace').hidden).toBe(false);
  practice.restore(new PageTransitionEvent('pageshow', { persisted: true }));
  await vi.waitFor(() => expect(el('workspace').hidden).toBe(true));
  expect(el('notice').textContent).toContain('another tab');
  expect(await loadHistory()).toEqual([]);
});

it('does not overwrite a cleared history when the initial generation was unreadable', async () => {
  await historyStore.clearHistory();
  vi.mocked(historyStore.practiceSnapshot).mockRejectedValueOnce(new Error('read denied'));
  await selectFile('x');
  type('x');
  await vi.waitFor(() => expect(el('storage-notice').textContent).toContain('cleared'));
  expect(await loadHistory()).toEqual([]);
});

it('rejects an untypable file before showing the workspace', async () => {
  await openHome();
  Object.defineProperty(el('source'), 'files', { value: [new File([' \t'], 'blank')] });
  el('source').dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(el('notice').textContent).toContain('nothing to type'));
  expect(el('library').children).toHaveLength(1);
});

it('highlights wrong edits and lets the learner repeat without advancing progress twice', async () => {
  await selectFile('a\n');
  for (let attempt = 1; attempt <= 2; attempt++) {
    el('start').click();
    type('x');
    expect(find('.wrong', el('code')).textContent).toBe('a');
    type(null, 'deleteContentBackward');
    type('a');
    type(null, 'insertLineBreak');
    await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
    expect(await loadHistory()).toHaveLength(attempt);
    el('finish').click();
    expect(el('segment-setup').hidden).toBe(false);
    expect(el('metrics').textContent).toContain('Inputs: 4 · Mistakes: 1 · Corrections: 1');
    expect(el('progress').textContent).toBe('1 / 1 segments saved');
    expect(el('resume').hidden).toBe(true);
    expect(el('next').hidden).toBe(true);
  }
});

it('returns to the current input position after checking lesson details', async () => {
  await selectFile('ab');
  type('a');
  const button = find('button', el('source-info'));
  const panel = el(button.getAttribute('popovertarget'));
  button.focus();
  panel.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'open' }));
  expect(document.activeElement).toBe(button);
  el('theme').focus();
  panel.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }));
  expect(document.activeElement).toBe(el('theme'));
  button.focus();
  panel.dispatchEvent(Object.assign(new Event('toggle'), { newState: 'closed' }));
  expect(document.activeElement).toBe(el('entry'));
  expect(el('entry').value).toBe('a');
  expect(find('.cursor', el('code')).textContent).toBe('b');
});

it('bounds source nodes and keeps the cursor and errors across text blocks', async () => {
  const text = 'a'.repeat(255) + '🐈b' + 'c'.repeat(743);
  await selectFile(text);
  const code = el('code');
  expect(code.querySelectorAll('span').length).toBeLessThan(20);
  type('a'.repeat(255) + '🐈');
  expect(find('.cursor', code).textContent).toBe('b');
  type(null, 'deleteContentBackward');
  expect(find('.cursor', code).textContent).toBe('🐈');
  expect(el('entry').value).toBe('a'.repeat(255));
  type('zb');
  expect(find('.wrong', code).textContent).toBe('🐈');
  expect(code.textContent).toBe(text);
  type(null, 'deleteContentBackward');
  type(null, 'deleteContentBackward');
  type(text.slice(255));
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(code.textContent).toBe(text);
  expect(code.querySelector('.cursor')).toBeNull();
});

it('repairs a missing point without counting the displaced suffix as mistakes', async () => {
  await selectFile('abc🐈d');
  const entry = el('entry');
  type('ac🐈d');
  expect(find('.wrong', el('code')).textContent).toBe('b');
  expect(find('.warning', el('code')).textContent).toBe('c🐈');
  entry.setSelectionRange(1, 1);
  type('b');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toMatchObject([{ inputs: 5, mistakes: 1, corrections: 0 }]);
});

it('deletes whole code points in either direction and replaces a backward selection by IME', async () => {
  await selectFile('a猫b');
  const entry = el('entry');
  type('a🐈zzb');
  type(null, 'deleteContentForward');
  expect(entry.value).toBe('a🐈zzb');
  entry.setSelectionRange(1, 1);
  type(null, 'deleteContentForward');
  expect(entry.value).toBe('azzb');
  expect(entry.selectionStart).toBe(1);
  entry.setSelectionRange(1, 3, 'backward');
  entry.dispatchEvent(new Event('select'));
  expect(find('.cursor.selected', el('code')).textContent).toBe('猫');
  entry.dispatchEvent(new CompositionEvent('compositionstart'));
  entry.value = 'aねこb';
  entry.dispatchEvent(new CompositionEvent('compositionend', { data: '猫' }));
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toMatchObject([{ inputs: 9, mistakes: 1, corrections: 3 }]);
});

it('moves by visible lines and extends a selection with macOS control keys', async () => {
  await selectFile('  abc\n  d🐈f');
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  const entry = el('entry');
  function control(key: string, shiftKey = false) {
    entry.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey }));
    return [entry.selectionStart, entry.selectionEnd];
  }
  type('axc\nd🐈f');
  expect(control('a')).toEqual([4, 4]);
  expect(control('p')).toEqual([0, 0]);
  expect(control('b')).toEqual([0, 0]);
  expect(control('e')).toEqual([3, 3]);
  expect(control('b')).toEqual([2, 2]);
  expect(control('b', true)).toEqual([1, 2]);
  expect(entry.selectionDirection).toBe('backward');
  expect(control('n')).toEqual([5, 5]);
  expect(control('f')).toEqual([7, 7]);
  expect(control('b')).toEqual([5, 5]);
  expect(control('e')).toEqual([8, 8]);
  expect(control('f')).toEqual([8, 8]);
  expect(control('z')).toEqual([8, 8]);
  entry.setSelectionRange(1, 2);
  type('b');
  expect(el('metrics').textContent).toContain('Inputs: 9 · Mistakes: 1 · Corrections: 1');
});

it('clamps pointer selection to typed text and maps through skipped indentation', async () => {
  await selectFile('   abcde');
  const entry = el('entry');
  const code = el('code');
  type('axcd');
  vi.spyOn(code, 'setPointerCapture').mockImplementation(() => {});
  vi.spyOn(code, 'hasPointerCapture').mockReturnValue(true);
  const rect = find('.wrong', code).getBoundingClientRect();
  function pointer(type: string, x: number, shiftKey = false) {
    code.dispatchEvent(
      new PointerEvent(type, { clientX: x, clientY: rect.top + rect.height / 2, shiftKey })
    );
    return [entry.selectionStart, entry.selectionEnd];
  }
  expect(pointer('pointerdown', rect.left + 1)).toEqual([1, 1]);
  expect(pointer('pointermove', rect.right - 1)).toEqual([1, 2]);
  expect(pointer('pointerdown', rect.right + 100, true)).toEqual([1, 4]);
  type(null, 'deleteContentBackward');
  expect(entry.value).toBe('a');
  expect(code.querySelector('.warning')).toBeNull();
});

it('moves the inline cursor forward on input and backward on correction', async () => {
  await selectFile('ab');
  el('start').click();
  const cursorPositions = () =>
    Array.from(el('code').querySelectorAll('.cursor'), (span) => span.textContent);
  expect(cursorPositions()).toEqual(['a']);
  type('a');
  expect(cursorPositions()).toEqual(['b']);
  type(null, 'deleteContentBackward');
  expect(cursorPositions()).toEqual(['a']);
});

it('saves elapsed milliseconds from the first counted input to completion', async () => {
  await selectFile('ab');
  el('start').click();
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  vi.spyOn(preference, 'matches', 'get').mockReturnValue(true);
  vi.spyOn(window, 'matchMedia').mockReturnValue(preference);
  const scroll = vi.spyOn(el('outcome'), 'scrollIntoView');
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  type('a');
  clock.mockReturnValue(350);
  type('b');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toMatchObject([{ elapsed: 250 }]);
  expect(el('wpm').textContent).toBe('96');
  expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
  expect(el('practice').hidden).toBe(false);
  expect(el('entry').hidden).toBe(true);
  expect(document.activeElement).toBe(el('outcome'));
});

it('describes whitespace and keeps the focused cursor visible after a literal tab', async () => {
  await selectFile('x \t\nz');
  type('x');
  expect(el('hint').textContent).toBe('Type a space.');
  type(' ');
  expect(el('hint').textContent).toBe('Insert literal tab');
  el('tab').focus();
  el('tab').click();
  expect(document.activeElement).toBe(el('entry'));
  expect(el('hint').textContent).toBe('Press Enter.');
  const cursor = find('.cursor', el('code'));
  expect(cursor.hasAttribute('data-newline')).toBe(true);
  const scroll = vi.spyOn(cursor, 'scrollIntoView');
  await new Promise(requestAnimationFrame);
  expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  type(null, 'insertLineBreak');
  expect(el('hint').textContent).toBe('Type the highlighted character.');
});

it('counts an IME commit once and accepts the next ordinary input', async () => {
  await selectFile('猫a');
  el('start').click();
  type(null);
  el('entry').dispatchEvent(new Event('compositionstart'));
  el('entry').dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'ね' }));
  el('entry').dispatchEvent(Object.assign(new Event('compositionupdate'), { data: 'ねこ' }));
  const composing = find('.cursor', el('code'));
  expect(composing.dataset.preedit).toBe('ねこ');
  el('entry').dispatchEvent(new CompositionEvent('compositionupdate', { data: '' }));
  expect(composing.dataset.preedit).toBeUndefined();
  type('interim');
  expect(el('entry').value).toBe('');
  el('entry').dispatchEvent(Object.assign(new Event('compositionend'), { data: '猫' }));
  expect(el('entry').value).toBe('猫');
  type('a');
  el('entry').dispatchEvent(new Event('compositionend'));
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toMatchObject([{ inputs: 2, mistakes: 0, corrections: 0 }]);
});

it('offers a visible retry after a failed save and saves the result only once', async () => {
  await selectFile('x');
  el('start').click();
  const db = indexedDB;
  vi.stubGlobal('indexedDB', undefined);
  type('x');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Not saved'));
  expect(el('retry').closest('[hidden]')).toBeNull();
  expect(el('retry').disabled).toBe(false);
  vi.stubGlobal('indexedDB', db);
  expect(await loadHistory()).toEqual([]);
  el('retry').click();
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(el('retry').hidden).toBe(true);
  expect(await loadHistory()).toHaveLength(1);
});
