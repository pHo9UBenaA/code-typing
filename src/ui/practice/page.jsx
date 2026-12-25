import { render } from 'preact';
import { modeLabel, modeOptions } from '../../practice/mode.js';
import { lessonLanguage } from '../../syntax/languages.js';
import { applicableMode, lessonOptions } from './options.js';
import { countsTowardProgress, fileProgress, wordsPerMinute } from '../../practice/progress.js';
import { example, getSource, resetProgress, resizeSource } from '../../data/library.js';
import { practiceSnapshot } from '../../data/indexeddb-history.js';
import { resultQueue } from './result-queue.js';
import { LessonDetails } from '../shared/lesson-cards.jsx';
import { describe, mountPage } from '../shared/page.jsx';
import { PracticeSurface } from './surface.jsx';
import { SegmentPicker } from './segment-picker.jsx';

const saveMessages = {
  saving: 'Saving…',
  saved: 'Saved in this browser.',
  failed: 'Not saved. Local history was not updated.',
};

function Outcome({ t, result, visible, status, last, onNext, onFinish }) {
  return (
    <section id="outcome" tabindex="-1" aria-labelledby="result-title" hidden={!visible}>
      <h2 id="result-title">{t('Segment complete')}</h2>
      <p class="speed">
        <strong id="wpm">{result && (wordsPerMinute(result) ?? '—')}</strong> WPM
      </p>
      <p class="muted">{t('Five completed characters count as one word.')}</p>
      <p id="metrics">{result && describe(result, t)}</p>
      <p id="saved" role="status">
        {status && t(saveMessages[status])}
      </p>
      <div class="result-actions">
        <button type="button" id="next" hidden={last} onClick={onNext}>
          {t('Next segment')}
        </button>
        <button type="button" id="finish" onClick={onFinish}>
          {t('Choose a segment')}
        </button>
      </div>
    </section>
  );
}

export async function mountPractice(document, search, hash = '') {
  const { t, settings } = mountPage(document, search, 'Code Typing · Lesson');
  const el = (id) => document.getElementById(id);
  let source, options, mode, result, generation;
  let openSegment, activeTarget;
  let language;
  let historyRequest = 0;
  let queueState = { pending: [], saving: false };
  const queue = resultQueue(
    (state) => {
      queueState = state;
      redraw();
    },
    async (committed) => {
      if (!committed) discardAttempts();
      await refreshHistory();
    }
  );
  let records,
    segments = [];
  let index = 0,
    session = 0,
    request = 0;
  let phase = 'loading';
  let notice = '',
    optionsNotice = '',
    storageNotice = '';
  const preferredMode = () => applicableMode(settings.readMode(), language);
  const progress = () => fileProgress(records ?? [], source, segments);
  function segmentLabel(segment, i) {
    return t('{part}/{total} · lines {first}–{last}', {
      part: i + 1,
      total: segments.length,
      first: segment.firstLine,
      last: segment.lastLine,
    });
  }
  function redraw() {
    const { completed, firstUnfinished } = progress();
    const active = phase !== 'setup' && segments[index];
    const { pending, saving } = queueState;
    const status = !result
      ? null
      : !pending.includes(result)
        ? 'saved'
        : saving
          ? 'saving'
          : 'failed';
    render(
      <>
        <p id="notice" role="status">
          {notice}
        </p>
        <section id="workspace" hidden={!options} aria-label={t('Practice workspace')}>
          <div class="bar">
            <div class="lesson-heading">
              <h1 id="filename">{source === example ? t(example.name) : source?.name}</h1>
              <span id="source-info">
                {source && <LessonDetails {...{ source, t }} onToggle={restoreInputFocus} />}
              </span>
            </div>
            <span id="progress" hidden={!records || !segments.length}>
              {segments.length < source?.total
                ? t('With these settings: {completed} / {total} complete', {
                    completed,
                    total: segments.length,
                  })
                : t('{completed} / {total} segments saved', { completed, total: segments.length })}
            </span>
            <span id="active-segment">
              {active && segmentLabel(active, index)}
              {active && mode && ` · ${modeLabel(mode, t)}`}
            </span>
          </div>
          <div id="segment-setup" hidden={!!active}>
            <p id="options-notice" role="status">
              {optionsNotice}
            </p>
            {!active && (
              <SegmentPicker
                {...{ segments, index, t }}
                label={segmentLabel}
                onSelect={(visibleIndex) => {
                  index = visibleIndex;
                  redraw();
                }}
              />
            )}
            <button
              type="button"
              id="start"
              disabled={!segments.length}
              onClick={() => start(index)}
            >
              {t('Start segment')}
            </button>
            <button
              type="button"
              id="resume"
              hidden={!completed || firstUnfinished === -1}
              onClick={() => start(firstUnfinished)}
            >
              {t('Continue this file')}
            </button>
          </div>
          <p id="storage-notice" role="status">
            {storageNotice}
          </p>
          <PracticeSurface
            key={session}
            segment={activeTarget}
            finished={phase === 'complete'}
            t={t}
            onComplete={complete}
            onStop={finish}
          />
          <Outcome
            {...{ t, result, status }}
            visible={phase === 'complete'}
            last={index + 1 === segments.length}
            onNext={next}
            onFinish={finish}
          />
          <div id="pending-scores" hidden={!pending.length || saving}>
            <p role="status">
              {t('Unsaved results: {count}. Leaving this page will discard them.', {
                count: pending.length,
              })}
            </p>
            <button
              type="button"
              id="retry"
              hidden={!pending.length || saving}
              onClick={() => queue.retry(generation ?? 0)}
            >
              {t('Retry save')}
            </button>
          </div>
        </section>
      </>,
      document.querySelector('main')
    );
  }
  function restoreInputFocus(event) {
    const focus = document.activeElement;
    if (
      event.newState === 'closed' &&
      phase === 'typing' &&
      (focus === event.currentTarget.previousElementSibling || focus === document.body)
    )
      el('entry').focus({ preventScroll: true });
  }
  function syncSetupMode() {
    if (options && phase === 'setup' && mode !== preferredMode()) return prepare();
  }
  async function prepare() {
    const current = ++request;
    mode = preferredMode();
    segments = [];
    const { comments, terminators } = modeOptions(mode);
    optionsNotice = comments || terminators ? t('Analyzing syntax…') : '';
    redraw();
    try {
      const plan = await options.project(mode, source.limits);
      if (current !== request) return false;
      segments = plan.segments;
      openSegment = plan.open;
      index = Math.max(0, progress().firstUnfinished);
      optionsNotice = segments.length
        ? ''
        : t('Nothing to type with these options. Change the options to continue.');
    } catch {
      if (current !== request) return;
      optionsNotice = t(
        'Could not analyze this file. Turn off skipping to practice the full text.'
      );
    }
    redraw();
    return segments.length > 0;
  }
  function discardAttempts() {
    result = null;
    activeTarget = undefined;
    phase = 'setup';
    session++;
    queue.discard();
  }
  async function refreshHistory() {
    const current = ++historyRequest;
    try {
      const snapshot = await practiceSnapshot(source.id);
      if (current !== historyRequest) return;
      const cleared = (generation ?? 0) !== snapshot.generation && !!options && phase !== 'loading';
      generation = snapshot.generation;
      records = snapshot.records;
      storageNotice = '';
      if (cleared) {
        storageNotice = t('History was cleared. Start a new attempt.');
        discardAttempts();
      }
      if (source.revision !== snapshot.source?.revision) {
        notice = t('This lesson changed in another tab. Reload to continue.');
        options = undefined;
        segments = [];
        request++;
        stop();
      }
    } catch {
      if (current !== historyRequest) return;
      records = undefined;
      storageNotice = t('Local history unavailable. You can still practice.');
    }
    await syncSetupMode();
  }
  function stop() {
    activeTarget = undefined;
    session++;
    phase = 'setup';
    redraw();
  }
  function start(i, focusInput = true) {
    if (!segments[i]) return;
    session++;
    index = i;
    activeTarget = openSegment(segments[i]);
    phase = 'typing';
    result = null;
    redraw();
    if (focusInput) el('entry').focus();
  }
  async function finish() {
    stop();
    await syncSetupMode();
    if (document.activeElement === document.body) el('start').focus();
  }
  async function next() {
    if (mode === preferredMode()) {
      start(index + 1);
      return;
    }
    const { sourceIndex } = segments[index];
    stop();
    if (await prepare()) start(segments.findIndex((segment) => segment.sourceIndex > sourceIndex));
  }
  function complete({ inputs, mistakes, corrections, started }, now) {
    phase = 'complete';
    result = {
      id: crypto.randomUUID(),
      date: Date.now(),
      fileKey: source.id,
      ...(source.revision ? { revision: source.revision } : {}),
      ...(mode ? { mode } : {}),
      ...(source.permalink ? { permalink: source.permalink } : {}),
      segment: segments[index].sourceIndex,
      elapsed: now - started,
      inputs,
      mistakes,
      corrections,
    };
    void queue.complete(result, generation ?? 0);
    const outcome = el('outcome');
    outcome.focus({ preventScroll: true });
    outcome.scrollIntoView({
      behavior: document.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
  }
  async function applySource(update) {
    source = await update;
    stop();
    configureSource();
    return prepare();
  }
  function configureSource() {
    options ??= lessonOptions(source.text, language);
    if (source !== example)
      settings.setSegmentEditor({
        source,
        limits: source.limits,
        hasProgress: () => records?.some((row) => countsTowardProgress(row, source)),
        hasInput: () => phase === 'typing' && !!el('entry').value,
        onSave: (limits, confirmed) => applySource(resizeSource(source, limits, confirmed)),
        onReset: () => applySource(resetProgress(source)),
      });
  }
  redraw();
  try {
    const id = hash.slice(1);
    source = id === example.id ? example : await getSource(id);
    if (!source) {
      notice = t('This lesson is no longer saved. Choose a lesson on the home page.');
      redraw();
      return;
    }
    language = source === example ? 'javascript' : lessonLanguage(source.name);
    configureSource();
    await refreshHistory();
    if (!options) return;
    phase = 'setup';
    settings.onChange = syncSetupMode;
    if (await prepare()) start(index, document.activeElement === document.body);
    async function refresh() {
      await refreshHistory();
      redraw();
    }
    return {
      refresh,
      restore(event) {
        if (event.persisted) void refresh();
      },
      leave: discardAttempts,
    };
  } catch {
    notice = t('Could not load saved lessons.');
    redraw();
  }
}
