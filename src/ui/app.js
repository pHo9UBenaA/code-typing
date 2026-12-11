import { checkpointKey, SourceError, splitSource } from '../practice/source.js';
import { editLesson, newLesson } from '../practice/lesson.js';
import { fileProgress, wordsPerMinute } from '../practice/progress.js';
import { createGitHubImporter, RateLimitError } from '../data/github.js';
import { readSource } from '../data/local-file.js';
import { describe, configurePage, segmentOptions } from './view.js';
import { loadHistory, saveResult } from '../data/indexeddb-history.js';
import { bindPracticeField, showSegment } from './practice-field.js';

export async function mountPractice(document, search, hash = '') {
  const { language, t } = configurePage(document, search, 'Code Typing · Lesson');
  const el = (id) => document.getElementById(id);
  const picker = el('source');
  const selector = el('segment');
  const field = el('entry');
  let segments = [];
  const openGitHub = createGitHubImporter();
  let fileKey;
  let permalink;
  let records = [];
  let lesson;
  let highlight;
  let result;

  function renderProgress() {
    const { completed, firstUnfinished } = fileProgress(records, fileKey, segments);
    el('progress').textContent = t('{completed} / {total} segments saved', {
      completed,
      total: segments.length,
    });
    el('resume').hidden = !completed || firstUnfinished === -1;
    el('resume').onclick = () => start(firstUnfinished);
  }

  async function refreshHistory() {
    try {
      records = await loadHistory();
      el('storage-notice').textContent = '';
    } catch {
      el('storage-notice').textContent = t('Local history unavailable. You can still practice.');
    }
    renderProgress();
  }

  function stop() {
    lesson = null;
    highlight = null;
    result = null;
    field.value = '';
    el('code').replaceChildren();
    el('practice').hidden = el('outcome').hidden = true;
    el('source-setup').hidden = el('segment-setup').hidden = false;
    el('active-segment').textContent = '';
  }

  async function prepareLesson(text, name, url) {
    segments = splitSource(text).filter((segment) => segment.target);
    if (!segments.length) throw new SourceError('This file has nothing to type.');
    fileKey = await checkpointKey(text);
    permalink = url;
    el('filename').textContent = name;
    selector.replaceChildren(segmentOptions(document, segments, t));
    await refreshHistory();
    el('workspace').hidden = false;
  }

  async function selectSource(load) {
    if (picker.disabled) return;
    stop();
    picker.disabled = el('github-controls').disabled = true;
    picker.value = '';
    el('workspace').hidden = el('github-directory').hidden = true;
    el('notice').textContent = '';
    try {
      await load();
    } catch (error) {
      const message = error instanceof SourceError ? error.message : 'Could not open this file.';
      const values =
        error instanceof RateLimitError
          ? { time: new Date(error.retryAt).toLocaleString(language) }
          : {};
      el('notice').textContent = t(message, values);
    } finally {
      picker.disabled = el('github-controls').disabled = false;
    }
  }

  picker.onchange = () => {
    const file = picker.files[0];
    if (file) return selectSource(async () => prepareLesson(await readSource(file), file.name));
  };

  function importGitHub(url) {
    return selectSource(async () => {
      el('notice').textContent = t('Loading from GitHub…');
      const source = await openGitHub(url);
      el('github-url').value = source.permalink;
      el('notice').textContent = '';
      if (source.type === 'file') return prepareLesson(source.text, source.name, source.permalink);
      const options = document.createDocumentFragment();
      for (const entry of source.entries) {
        const option = document.createElement('option');
        option.textContent = entry.name;
        option.value = entry.url;
        options.append(option);
      }
      el('github-entries').replaceChildren(options);
      el('github-directory').hidden = !source.entries.length;
      if (!source.entries.length)
        el('notice').textContent = t('No selectable entries in this directory.');
    });
  }
  el('github-form').onsubmit = (event) => {
    event.preventDefault();
    return importGitHub(el('github-url').value);
  };
  el('github-select').onclick = () => importGitHub(el('github-entries').value);

  function start(index) {
    stop();
    selector.selectedIndex = index;
    const segment = segments[index];
    lesson = newLesson(segment.target);
    highlight = showSegment(el('code'), segment);
    el('source-setup').hidden = el('segment-setup').hidden = true;
    el('practice').hidden = field.hidden = el('practice-actions').hidden = false;
    el('tab').hidden = !segment.target.includes('\t');
    el('active-segment').textContent = selector.options[index].textContent;
    field.focus();
  }

  async function persist() {
    const pending = result;
    el('saved').textContent = t('Saving…');
    el('retry').hidden = true;
    try {
      await saveResult(pending);
      await refreshHistory();
      if (result === pending) el('saved').textContent = t('Saved in this browser.');
    } catch {
      if (result !== pending) return;
      el('saved').textContent = t('Not saved. Local history was not updated.');
      el('retry').hidden = false;
    }
  }

  function commit(edit) {
    if (!lesson || lesson.complete) return;
    const now = performance.now();
    const previous = lesson;
    lesson = editLesson(previous, edit, now);
    const accepted = lesson.typed.join('');
    if (field.value !== accepted) field.value = accepted;
    field.setSelectionRange(accepted.length, accepted.length);
    if (lesson === previous) return;
    highlight(lesson.typed, previous.typed.length);
    const index = selector.selectedIndex;
    if (!lesson.complete) return;
    const { inputs, mistakes, corrections, started } = lesson;
    result = {
      id: crypto.randomUUID(),
      date: Date.now(),
      fileKey,
      ...(permalink ? { permalink } : {}),
      segment: index,
      elapsed: now - started,
      inputs,
      mistakes,
      corrections,
    };
    field.hidden = el('practice-actions').hidden = true;
    const summary = el('outcome');
    summary.hidden = false;
    el('wpm').textContent = wordsPerMinute(result) ?? '—';
    el('metrics').textContent = describe(result, t);
    el('next').hidden = index + 1 === segments.length;
    summary.focus({ preventScroll: true });
    summary.scrollIntoView({
      behavior: document.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
    void persist();
  }

  bindPracticeField(field, commit, (text) => {
    const cursor = el('code').querySelector('.cursor');
    if (cursor && text) cursor.dataset.preedit = text;
    else if (cursor) delete cursor.dataset.preedit;
  });
  selector.onchange = stop;
  el('start').onclick = () => start(selector.selectedIndex);
  el('next').onclick = () => start(selector.selectedIndex + 1);
  el('stop').onclick = el('finish').onclick = () => {
    stop();
    el('start').focus();
  };
  el('tab').onclick = () => {
    commit('\t');
    field.focus();
  };
  el('retry').onclick = persist;
  if (hash === '#example-filter') {
    await prepareLesson(
      'const scores = [12, 8, 15];\n\nconst passing = scores.filter(score => score >= 10);',
      t('Filter an array')
    );
    start(0);
  } else if (hash && hash !== '#create') {
    await refreshHistory();
    const row = records.find((record) => `#${record.id}` === hash);
    if (row?.permalink) await importGitHub(row.permalink);
    else
      el('notice').textContent = t(
        'This lesson is no longer in local history. Choose a source to practice.'
      );
  }
}
