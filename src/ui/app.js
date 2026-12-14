import { lessonLanguage, modeLabel } from '../practice/options.js';
import { applicableMode, lessonOptions } from './lesson-options.js';
import { editLesson, newLesson } from '../practice/lesson.js';
import { fileProgress, wordsPerMinute } from '../practice/progress.js';
import { example, getSource } from '../data/library.js';
import { lessonDetails } from './lesson-cards.js';
import { describe, configurePage, segmentOptions } from './view.js';
import { loadHistory, saveResult } from '../data/indexeddb-history.js';
import { bindPracticeField, showSegment } from './practice-field.js';

export async function mountPractice(document, search, hash = '') {
  const { t, settings } = configurePage(document, search, 'Code Typing · Lesson');
  const el = (id) => document.getElementById(id);
  const selector = el('segment');
  const field = el('entry');
  let segments = [];
  let fileKey;
  let mode;
  let permalink;
  let records = [];
  let lesson;
  let highlight;
  let result;
  let options;
  let language;
  let optionsRequest = 0;

  function configureSegments(allSegments, selectedMode) {
    segments = allSegments
      .map((segment, sourceIndex) => ({ ...segment, sourceIndex }))
      .filter((segment) => segment.target);
    mode = selectedMode;
    selector.replaceChildren(segmentOptions(document, segments, t));
    selector.disabled = el('start').disabled = el('progress').hidden = !segments.length;
    selector.selectedIndex = Math.max(0, currentProgress().firstUnfinished);
    renderProgress();
  }

  function preferredMode() {
    return applicableMode(settings.readMode(), language);
  }

  async function prepareOptions() {
    const request = ++optionsRequest;
    const selectedMode = preferredMode();
    const notice = el('options-notice');
    if (!selectedMode) {
      configureSegments(options.full, undefined);
      notice.textContent = '';
      return;
    }
    configureSegments([], selectedMode);
    notice.textContent = t('Analyzing syntax…');
    try {
      const projected = await options.project(selectedMode);
      if (request !== optionsRequest) return;
      configureSegments(projected, selectedMode);
      notice.textContent = segments.length
        ? ''
        : t('Nothing to type with these options. Change the options to continue.');
    } catch {
      if (request === optionsRequest) {
        notice.textContent = t(
          'Could not analyze this file. Turn off skipping to practice the full text.'
        );
      }
    }
  }

  function currentProgress() {
    return fileProgress(
      records.filter((row) => row.mode === mode),
      fileKey,
      segments
    );
  }

  function renderProgress() {
    const { completed, firstUnfinished } = currentProgress();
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
    el('segment-setup').hidden = false;
    el('active-segment').textContent = '';
  }

  function start(index) {
    const segment = segments[index];
    if (!segment) return;
    stop();
    selector.selectedIndex = index;
    lesson = newLesson(segment.target);
    highlight = showSegment(el('code'), segment);
    el('segment-setup').hidden = true;
    el('practice').hidden = field.hidden = el('practice-actions').hidden = false;
    el('tab').hidden = !segment.target.includes('\t');
    const label = selector.options[index].textContent;
    el('active-segment').textContent = mode ? `${label} · ${t(modeLabel(mode))}` : label;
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
      ...(mode ? { mode } : {}),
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
  el('next').onclick = async () => {
    if (mode === preferredMode()) {
      start(selector.selectedIndex + 1);
      return;
    }
    const { sourceIndex } = segments[selector.selectedIndex];
    stop();
    const pending = prepareOptions();
    const request = optionsRequest;
    await pending;
    if (request === optionsRequest && !lesson) {
      start(segments.findIndex((segment) => segment.sourceIndex > sourceIndex));
    }
  };
  el('stop').onclick = el('finish').onclick = async () => {
    stop();
    if (mode !== preferredMode()) await prepareOptions();
    if (document.activeElement === document.body) el('start').focus();
  };
  el('tab').onclick = () => {
    commit('\t');
    field.focus();
  };
  el('retry').onclick = persist;
  try {
    const id = hash.slice(1);
    const source = id === example.id ? example : await getSource(id);
    if (!source) {
      el('notice').textContent = t(
        'This lesson is no longer saved. Choose a lesson on the home page.'
      );
      return;
    }
    fileKey = source.id;
    permalink = source.permalink;
    el('filename').textContent = source === example ? t(source.name) : source.name;
    const [info, panel] = lessonDetails(document, source, t);
    panel.ontoggle = ({ newState }) => {
      const focus = document.activeElement;
      if (
        newState === 'closed' &&
        (focus === info || focus === document.body) &&
        lesson &&
        !lesson.complete
      ) {
        field.focus({ preventScroll: true });
      }
    };
    el('source-info').replaceChildren(info, panel);
    language = source === example ? 'javascript' : lessonLanguage(source.name);
    options = lessonOptions(source.text, language);
    await refreshHistory();
    settings.onChange = () => {
      if (!lesson && mode !== preferredMode()) void prepareOptions();
    };
    el('workspace').hidden = false;
    const pending = prepareOptions();
    const request = optionsRequest;
    await pending;
    if (request === optionsRequest && !lesson) start(selector.selectedIndex);
  } catch {
    el('notice').textContent = t('Could not load saved lessons.');
  }
}
