import { checkpointKey, SourceError, splitSource } from '../practice/source.js';
import { editLesson, newLesson } from '../practice/lesson.js';
import { fileProgress, historyTotals } from '../practice/progress.js';
import { createGitHubImporter, RateLimitError } from '../data/github.js';
import { readSource } from '../data/local-file.js';
import { languageFromQuery, translator } from '../i18n/locale.js';
import { describe, localizePage, segmentOptions } from './view.js';
import { clearHistory, loadHistory, saveResult } from '../data/indexeddb-history.js';
import { bindPracticeField, showSegment } from './practice-field.js';

export function mountPractice(document, search) {
  const language = languageFromQuery(search);
  const t = translator(language);
  localizePage(document, language, t);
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

  el('theme').onchange = (event) => {
    document.documentElement.dataset.theme = event.target.value;
  };

  function renderProgress() {
    const { completed, firstUnfinished } = fileProgress(records, fileKey, segments);
    el('progress').textContent = t('{completed} / {total} segments saved', {
      completed,
      total: segments.length,
    });
    el('resume').hidden = !completed || firstUnfinished === -1;
    el('resume').onclick = () => start(firstUnfinished);
  }

  function renderHistory() {
    const list = records.toSorted((a, b) => b.date - a.date);
    const entries = document.createDocumentFragment();
    for (const row of list) {
      const item = document.createElement('li');
      item.textContent = `${new Date(row.date).toLocaleString(language)} — ${describe(row, t)}`;
      if (row.permalink) {
        const reopen = document.createElement('button');
        reopen.textContent = row.permalink;
        reopen.onclick = () => importGitHub(row.permalink);
        item.append(' ', reopen);
      }
      entries.append(item);
    }
    el('history').replaceChildren(entries);
    el('totals').textContent = records.length
      ? t('Lessons: {count} · {metrics}', {
          count: records.length,
          metrics: describe(historyTotals(records), t),
        })
      : t('No saved lessons yet.');
    el('clear').disabled = !records.length;
    renderProgress();
  }

  async function refreshHistory() {
    try {
      records = await loadHistory();
    } catch {
      renderProgress();
      el('totals').textContent = t('Local history unavailable. You can still practice.');
      return;
    }
    renderHistory();
  }

  function stop() {
    lesson = null;
    highlight = null;
    result = null;
    field.value = '';
    el('code').replaceChildren();
    el('practice').hidden = el('outcome').hidden = true;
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
    el('practice').hidden = false;
    el('tab').hidden = !segment.target.includes('\t');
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
    el('practice').hidden = true;
    el('outcome').hidden = false;
    el('metrics').textContent = describe(result, t);
    el('next').hidden = index + 1 === segments.length;
    void persist();
  }

  bindPracticeField(field, commit);
  selector.onchange = stop;
  el('start').onclick = () => start(selector.selectedIndex);
  el('next').onclick = () => start(selector.selectedIndex + 1);
  el('stop').onclick = el('finish').onclick = stop;
  el('tab').onclick = () => {
    commit('\t');
    field.focus();
  };
  el('retry').onclick = persist;
  el('clear').onclick = async () => {
    if (!confirm(t('Delete all local lesson results and file progress?'))) return;
    try {
      await clearHistory();
      stop();
      records = [];
      renderHistory();
    } catch {
      el('totals').textContent = t('Could not clear local history.');
    }
  };
  return refreshHistory();
}
