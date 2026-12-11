// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { mountPractice } from '../../src/ui/app.js';
import { loadHistory } from '../../src/data/indexeddb-history.js';

const html = readFileSync('lesson.html', 'utf8');
const el = (id) => document.getElementById(id);

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  document.body.innerHTML = html.split('<body>')[1].split('</body>')[0];
  await mountPractice(document, '');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function selectFile(text, name = 'practice.txt') {
  Object.defineProperty(el('source'), 'files', {
    value: [new File([text], name)],
    configurable: true,
  });
  await el('source').onchange();
}
function type(data, inputType = 'insertText') {
  el('entry').dispatchEvent(new InputEvent('beforeinput', { inputType, data, cancelable: true }));
}

it('starts in system appearance and can switch either way without losing the lesson', async () => {
  await selectFile('   <img>\tx', '<b>file</b>');
  expect(el('workspace').hidden, el('notice').textContent).toBe(false);
  el('start').click();
  expect(document.activeElement).toBe(el('entry'));
  expect(el('source-setup').hidden).toBe(true);
  expect(el('segment-setup').hidden).toBe(true);
  expect(el('active-segment').textContent).toBe('1/1 · lines 1–1');
  expect(el('filename').children.length).toBe(0);
  expect(el('code').querySelector('img')).toBeNull();
  expect(el('code').textContent).toBe('   <img>\tx');
  expect(el('code').querySelector('.cursor').textContent).toBe('<');
  expect(el('theme').value).toBe('system');
  const firstCharacter = el('code').querySelector('.cursor');
  type('<img>');
  expect(el('code').firstElementChild).toBe(firstCharacter);
  for (const mode of ['dark', 'light', 'system']) {
    el('theme').value = mode;
    el('theme').dispatchEvent(new Event('change'));
    expect(document.documentElement.dataset.theme).toBe(mode);
  }
  el('tab').click();
  type('z', 'insertFromPaste');
  expect(el('entry').value).toBe('<img>\t');
  type('x');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  const [record] = await loadHistory();
  expect(Object.keys(record).sort()).toEqual([
    'corrections',
    'date',
    'elapsed',
    'fileKey',
    'id',
    'inputs',
    'mistakes',
    'segment',
  ]);
  expect(record.inputs).toBe(7);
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
  expect((await loadHistory()).length).toBe(0);
});

it('keeps practice available without a database and never turns late input into a second result', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await selectFile('ab');
  expect(el('storage-notice').textContent).toContain('You can still practice');
  type('before start');
  el('start').click();
  type('abc');
  expect(el('code').querySelector('.wrong').textContent).toBe('c');
  type(null, 'deleteContentBackward');
  type('after completion');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Not saved'));
  expect(el('metrics').textContent).toContain('Inputs: 4');
  expect(el('progress').textContent).toBe('0 / 1 segments saved');
});

it('ignores a canceled selection and reports an unreadable file without exposing its error', async () => {
  await el('source').onchange();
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
  await el('source').onchange();
  expect(el('notice').textContent).toBe('Could not open this file.');
  expect(el('workspace').hidden).toBe(true);
  expect(el('source').disabled).toBe(false);
});

it('resumes the first unfinished segment after a renamed file is selected', async () => {
  const lines = 'x\n'.repeat(20);
  await selectFile(lines + 'y');
  el('start').click();
  type(lines);
  await vi.waitFor(() => expect(el('progress').textContent).toBe('1 / 2 segments saved'));
  el('next').click();
  type('z');
  el('stop').click();
  await selectFile(lines + 'y', 'renamed');
  el('resume').click();
  expect(el('entry').value).toBe('');
  expect(el('code').textContent).toBe('y');
  expect((await loadHistory()).length).toBe(1);
});

it('rejects an untypable file before showing the workspace', async () => {
  await selectFile(' \t');
  expect(el('workspace').hidden).toBe(true);
  expect(el('notice').textContent).toContain('nothing to type');
});

it('highlights wrong edits and lets the learner repeat without advancing progress twice', async () => {
  await selectFile('a\n');
  for (let attempt = 1; attempt <= 2; attempt++) {
    el('start').click();
    type('x');
    expect(el('code').querySelector('.wrong').textContent).toBe('a');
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
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  type('a');
  clock.mockReturnValue(350);
  type('b');
  await vi.waitFor(() => expect(el('saved').textContent).toContain('Saved in'));
  expect(await loadHistory()).toMatchObject([{ elapsed: 250 }]);
  expect(el('wpm').textContent).toBe('96');
  expect(el('practice').hidden).toBe(false);
  expect(el('entry').hidden).toBe(true);
  expect(document.activeElement).toBe(el('outcome'));
});

it('counts an IME commit once and accepts the next ordinary input', async () => {
  await selectFile('猫a');
  el('start').click();
  el('entry').dispatchEvent(new Event('compositionstart'));
  el('entry').dispatchEvent(Object.assign(new Event('compositionupdate'), { data: 'ねこ' }));
  expect(el('code').querySelector('.cursor').dataset.preedit).toBe('ねこ');
  type('interim');
  expect(el('entry').value).toBe('');
  el('entry').dispatchEvent(Object.assign(new Event('compositionend'), { data: '猫' }));
  expect(el('entry').value).toBe('猫');
  type('a');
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
