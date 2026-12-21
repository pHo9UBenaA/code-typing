import { render } from 'preact';
import { modeLabel, modeOptions } from '../../practice/mode.js';
import { lessonLanguage } from '../../practice/options.js';
import { applicableMode, lessonOptions } from './options.js';
import { completedSegments, fileProgress, wordsPerMinute } from '../../practice/progress.js';
import { example, getSource, resetProgress, resizeSource } from '../../data/library.js';
import { loadHistory, saveResult } from '../../data/indexeddb-history.js';
import { LessonDetails } from '../shared/lesson-cards.jsx';
import { describe, mountPage } from '../shared/page.jsx';
import { PracticeSurface } from './surface.jsx';

function Outcome({ t, result, visible, status, last, onNext, onFinish, onSave }) {
  const messages = {
    saving: 'Saving…',
    saved: 'Saved in this browser.',
    failed: 'Not saved. Local history was not updated.',
  };
  return (
    <section id="outcome" tabindex="-1" aria-labelledby="result-title" hidden={!visible}>
      <h2 id="result-title">{t('Segment complete')}</h2>
      <p class="speed">
        <strong id="wpm">{result && (wordsPerMinute(result) ?? '—')}</strong> WPM
      </p>
      <p class="muted">{t('Five completed characters count as one word.')}</p>
      <p id="metrics">{result && describe(result, t)}</p>
      <p id="saved" role="status">
        {status && t(messages[status])}
      </p>
      <div class="result-actions">
        <button id="retry" hidden={status !== 'failed'} onClick={onSave}>
          {t('Retry save')}
        </button>
        <button id="next" hidden={last} onClick={onNext}>
          {t('Next segment')}
        </button>
        <button id="finish" onClick={onFinish}>
          {t('Choose a segment')}
        </button>
      </div>
    </section>
  );
}

export async function mountPractice(document, search, hash = '') {
  const { t, settings } = mountPage(document, search, 'Code Typing · Lesson');
  const el = (id) => document.getElementById(id);
  let source, options, language, mode, result, status;
  let records = [],
    segments = [];
  let index = 0,
    session = 0,
    request = 0;
  let phase = 'setup';
  let notice = '',
    optionsNotice = '',
    storageNotice = '';
  const preferredMode = () => applicableMode(settings.readMode(), language);
  const progress = () => fileProgress(records, source?.id, segments, source?.revision);
  function segmentLabel(segment, i) {
    return t('{part}/{total} · lines {first}–{last}', {
      part: i + 1,
      total: segments.length,
      first: segment.lines[0].number,
      last: segment.lines.at(-1).number,
    });
  }
  function redraw() {
    const { completed, firstUnfinished } = progress();
    const active = phase !== 'setup' && segments[index];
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
            <span id="progress" hidden={!segments.length}>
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
            <label>
              <span>{t('Segment')}</span>
              <select
                id="segment"
                disabled={!segments.length}
                onChange={(e) => {
                  index = e.currentTarget.selectedIndex;
                  stop();
                }}
              >
                {segments.map((segment, i) => (
                  <option key={segment.sourceIndex} selected={i === index}>
                    {segmentLabel(segment, i)}
                  </option>
                ))}
              </select>
            </label>
            <button id="start" disabled={!segments.length} onClick={() => start(index)}>
              {t('Start segment')}
            </button>
            <button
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
            segment={active || undefined}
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
            onSave={persist}
          />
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
  function configure(all) {
    segments = all
      .map((segment, sourceIndex) => ({ ...segment, sourceIndex }))
      .filter((segment) => segment.target);
    index = Math.max(0, progress().firstUnfinished);
  }
  async function prepare() {
    const current = ++request;
    mode = preferredMode();
    optionsNotice = '';
    if (!mode) {
      configure(options.full);
      if (!segments.length)
        optionsNotice = t('Nothing to type with these options. Change the options to continue.');
      redraw();
      return;
    }
    configure([]);
    const { comments, terminators } = modeOptions(mode);
    if (comments || terminators) optionsNotice = t('Analyzing syntax…');
    redraw();
    try {
      const projected = await options.project(mode);
      if (current !== request) return;
      configure(projected);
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
  }
  async function refreshHistory() {
    try {
      records = await loadHistory();
      storageNotice = '';
    } catch {
      storageNotice = t('Local history unavailable. You can still practice.');
    }
  }
  function stop() {
    session++;
    phase = 'setup';
    redraw();
  }
  function start(i, focusInput = true) {
    if (!segments[i]) return;
    session++;
    index = i;
    phase = 'typing';
    status = null;
    result = null;
    redraw();
    if (focusInput) el('entry').focus();
  }
  async function finish() {
    stop();
    if (mode !== preferredMode()) await prepare();
    if (document.activeElement === document.body) el('start').focus();
  }
  async function next() {
    if (mode === preferredMode()) {
      start(index + 1);
      return;
    }
    const { sourceIndex } = segments[index];
    stop();
    const pending = prepare();
    const current = request;
    await pending;
    if (current === request && phase === 'setup')
      start(segments.findIndex((segment) => segment.sourceIndex > sourceIndex));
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
    void persist();
    const outcome = el('outcome');
    outcome.focus({ preventScroll: true });
    outcome.scrollIntoView({
      behavior: document.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'start',
    });
  }
  async function persist() {
    const pending = result;
    status = 'saving';
    redraw();
    try {
      await saveResult(pending);
      await refreshHistory();
      if (result === pending) status = 'saved';
    } catch {
      if (result !== pending) return;
      status = 'failed';
    }
    redraw();
  }
  async function applySource(update) {
    source = await update;
    stop();
    configureSource();
    return prepare();
  }
  function configureSource() {
    options = lessonOptions(source.text, language, source.limits);
    if (source !== example)
      settings.setSegmentEditor({
        source,
        limits: source.limits,
        hasProgress: () => completedSegments(records, source.id, source.revision).size > 0,
        onSave: (limits) => applySource(resizeSource(source, limits)),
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
    settings.onChange = () => {
      if (phase === 'setup' && mode !== preferredMode()) void prepare();
    };
    const pending = prepare();
    const current = request;
    await pending;
    if (current === request && phase === 'setup')
      start(index, document.activeElement === document.body);
  } catch {
    notice = t('Could not load saved lessons.');
    redraw();
  }
}
