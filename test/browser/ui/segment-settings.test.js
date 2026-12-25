import { h, render } from 'preact';
import { expect, it, vi } from 'vitest';
import { mountHome } from '../../../src/ui/home/page.jsx';
import { mountPractice } from '../../../src/ui/practice/page.jsx';
import { importLimits, SegmentSettings } from '../../../src/ui/shared/segment-settings.jsx';
import { loadHistory, saveResult } from '../../../src/data/indexeddb-history.js';
import { getSource, registerSource } from '../../../src/data/library.js';
import { defaultLimits } from '../../../src/practice/source.js';
import { translator } from '../../../src/i18n/locale.js';
import { loadPage } from './load-page.js';

function editor() {
  const form = document.querySelector('form.segment-settings');
  const [lines, characters] = form.querySelectorAll('input');
  return {
    form,
    lines,
    characters,
    save: form.querySelector('button'),
    status: form.querySelector('[role=status]'),
  };
}

async function fill(field, value) {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await Promise.resolve();
}

it.each(['invalid JSON', '{"maxLines":0,"maxPoints":5}'])(
  'recovers from invalid stored limits: %s',
  async (stored) => {
    localStorage.setItem('code-typing:import-limits', stored);
    loadPage('index.html');
    await mountHome(document, '');
    const { form, lines, characters, save, status } = editor();
    expect(form.querySelector('legend').textContent).toBe('Segment size for new lessons');
    expect(form.querySelector('.settings-hint')).toBeNull();
    expect([lines.valueAsNumber, characters.valueAsNumber]).toEqual([20, 1000]);
    expect(save.disabled).toBe(true);
    await fill(characters, '5');
    save.click();
    await vi.waitFor(() => expect(status.textContent).toBe('Saved in this browser.'));
    expect(save.disabled).toBe(true);
    loadPage('index.html');
    await mountHome(document, '');
    expect(editor().characters.valueAsNumber).toBe(5);
  }
);

it('reads only segment dimensions from stored import preferences', () => {
  const limits = { maxLines: 3, maxPoints: 50 };
  localStorage.setItem(
    'code-typing:import-limits',
    JSON.stringify({ ...limits, comments: true, enterLines: 'none' })
  );
  expect(importLimits(window)).toEqual(limits);
});

it('synchronizes import limits from other tabs without replacing a draft', async () => {
  loadPage('index.html');
  await mountHome(document, '');
  const { lines } = editor();
  const key = 'code-typing:import-limits';
  localStorage.setItem(key, JSON.stringify({ maxLines: 4, maxPoints: 10 }));
  window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
  expect(lines.value).toBe('20');
  window.dispatchEvent(new StorageEvent('storage', { key }));
  expect(lines.value).toBe('4');
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  expect(lines.value).toBe('20');
  await fill(lines, '3');
  localStorage.setItem(key, JSON.stringify({ maxLines: 6, maxPoints: 10 }));
  window.dispatchEvent(new StorageEvent('storage', { key }));
  expect(lines.value).toBe('3');
});

it('previews valid edits and rejects duplicate submissions until a failed save can be retried', async () => {
  const pending = Promise.withResolvers();
  const onSave = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(undefined);
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  render(
    h(SegmentSettings, {
      source: { text: 'a\nb\nc', total: 1 },
      limits: defaultLimits,
      onSave,
      t: translator('en'),
    }),
    root
  );
  const { form, lines, characters, save, status } = editor();
  expect(form.querySelector('legend').textContent).toBe('Segment size for this lesson');
  expect([...form.querySelectorAll('label span')].map((span) => span.textContent)).toEqual([
    'Maximum lines',
    'Maximum characters',
  ]);
  expect(form.querySelector('.settings-hint')).toBeNull();
  expect(form.textContent).toContain('Segments in lesson: 1');
  const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(submit()).toBe(false);
  expect(onSave).not.toHaveBeenCalled();
  await fill(characters, '');
  expect(characters.value).toBe('');
  expect(form.textContent).not.toContain('Segments in lesson:');
  expect(save.disabled).toBe(true);
  submit();
  expect(onSave).not.toHaveBeenCalled();
  await fill(characters, '1000');
  await fill(lines, '1');
  expect(form.textContent).toContain('Segments in lesson: 3');
  expect(form.querySelector('.settings-hint').textContent).toContain('Previous scores are kept.');
  expect(save.disabled).toBe(false);
  save.click();
  await Promise.resolve();
  expect(lines.matches(':disabled')).toBe(true);
  submit();
  expect(status.textContent).toBe('');
  expect(onSave.mock.calls).toEqual([[{ maxLines: 1, maxPoints: 1000 }, false]]);
  pending.reject(new Error('Storage unavailable'));
  await vi.waitFor(() =>
    expect(status.textContent).toBe('Could not save practice settings in this browser.')
  );
  expect(lines.matches(':disabled')).toBe(false);
  await fill(lines, '2');
  expect(status.textContent).toBe('');
  save.click();
  await vi.waitFor(() => expect(status.textContent).toBe('Saved in this browser.'));
  expect(onSave).toHaveBeenLastCalledWith({ maxLines: 2, maxPoints: 1000 }, false);
});

it('confirms even hidden progress before resizing and keeps scores on manual reset', async () => {
  const source = await registerSource(
    { name: 'sample.txt', text: '\nabc' },
    {
      limits: { maxLines: 1, maxPoints: 3 },
    }
  );
  const score = {
    id: 'one',
    fileKey: source.id,
    revision: source.revision,
    segment: 0,
    mode: 'enter-all',
  };
  await saveResult(score);
  loadPage('lesson.html');
  await mountPractice(document, '', `#${source.id}`);
  const { form, lines, save, status } = editor();
  const reset = form.querySelector('button[type=button]');
  expect(reset.textContent).toBe('Reset lesson progress');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await fill(lines, '2');
  expect(form.querySelector('button[type=button]')).toBeNull();
  save.click();
  expect(confirm).toHaveBeenCalledWith('Reset progress for this lesson? Previous scores are kept.');
  expect(await getSource(source.id)).toEqual(source);
  expect(status.textContent).toBe('');
  await fill(lines, '1');
  const resetButton = form.querySelector('button[type=button]');
  resetButton.click();
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(await getSource(source.id)).toEqual(source);
  confirm.mockReturnValue(true);
  resetButton.click();
  await vi.waitFor(() => expect(status.textContent).toBe('Saved in this browser.'));
  const updated = await getSource(source.id);
  expect(updated.revision).not.toBe(source.revision);
  expect(updated.limits).toEqual(source.limits);
  expect(await loadHistory()).toEqual([score]);
});

it('does not abandon a partial first attempt without confirmation', async () => {
  const file = await registerSource({ name: 'partial.txt', text: 'abc' });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${file.id}`);
  const input = document.querySelector('#entry');
  input.dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: 'a', cancelable: true })
  );
  const { characters, save } = editor();
  await fill(characters, '1');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  save.click();
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('current attempt'));
  expect(await getSource(file.id)).toEqual(file);
  expect(input.value).toBe('a');
});

it('confirms a score saved by another tab after the editor opened', async () => {
  const file = await registerSource({ name: 'race.txt', text: 'abc' });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${file.id}`);
  await saveResult({ id: 'remote', fileKey: file.id, revision: file.revision, segment: 0 });
  const { characters, save, status } = editor();
  await fill(characters, '2');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  save.click();
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(await getSource(file.id)).toEqual(file);
  confirm.mockReturnValue(true);
  save.click();
  await vi.waitFor(() => expect(status.textContent).toContain('Saved'));
  expect((await getSource(file.id)).total).toBe(2);
});

it('applies new boundaries to the saved lesson before returning to segment selection', async () => {
  const source = await registerSource({ name: 'sample.txt', text: 'abc' });
  loadPage('lesson.html');
  await mountPractice(document, '', `#${source.id}`);
  const { characters, save, status } = editor();
  await fill(characters, '2');
  save.click();
  await vi.waitFor(() => expect(status.textContent).toBe('Saved in this browser.'));
  expect(document.querySelector('#practice').hidden).toBe(true);
  expect(document.querySelector('#progress').textContent).toBe('0 / 2 segments saved');
  expect(save.disabled).toBe(true);
  document.querySelector('#start').click();
  expect(document.querySelector('#code').textContent).toBe('ab');
  expect((await getSource(source.id)).limits).toEqual({ maxLines: 20, maxPoints: 2 });
});
