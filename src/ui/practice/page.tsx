import { render } from 'preact';
import { modeLabel, modeOptions } from '../../practice/mode.ts';
import { lessonLanguage, type LessonLanguage } from '../../syntax/languages.ts';
import type { Segment, SegmentRange } from '../../practice/options.ts';
import type { Translate } from '../../i18n/locale.ts';
import { applicableMode, lessonOptions } from './options.ts';
import { countsTowardProgress, fileProgress, wordsPerMinute } from '../../practice/progress.ts';
import {
  example,
  getSource,
  resetProgress,
  resizeSource,
  type SavedSource,
} from '../../data/library.ts';
import {
  practiceSnapshot,
  type Generation,
  type Score,
  type HistoryRow,
} from '../../data/indexeddb-history.ts';
import { resultQueue, type QueueState } from './result-queue.ts';
import { LessonDetails } from '../shared/lesson-cards.tsx';
import { describe, mountPage } from '../shared/page.tsx';
import { PracticeSurface, type Attempt } from './surface.tsx';
import { SegmentPicker } from './segment-picker.tsx';

const saveMessages = {
  saving: 'Saving…',
  saved: 'Saved in this browser.',
  failed: 'Not saved. Local history was not updated.',
};

type OutcomeProps = {
  t: Translate;
  result: Score | null;
  visible: boolean;
  status: keyof typeof saveMessages | null;
  last: boolean;
  onNext: () => Promise<void>;
  onFinish: () => Promise<void>;
};

function Outcome({ t, result, visible, status, last, onNext, onFinish }: OutcomeProps) {
  return (
    <section id="outcome" tabindex={-1} aria-labelledby="result-title" hidden={!visible}>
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
        <button
          type="button"
          id="next"
          hidden={last}
          onClick={() => {
            void onNext();
          }}
        >
          {t('Next segment')}
        </button>
        <button
          type="button"
          id="finish"
          onClick={() => {
            void onFinish();
          }}
        >
          {t('Choose a segment')}
        </button>
      </div>
    </section>
  );
}

export async function mountPractice(document: Document, search: string, hash = '') {
  const { t, settings, main, view } = mountPage(document, search, 'Code Typing · Lesson');
  const el = (id: string) => {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing #${id}`);
    return node;
  };
  let source: SavedSource | typeof example | undefined;
  let options: ReturnType<typeof lessonOptions> | undefined;
  let mode: string | undefined;
  let result: Score | null = null;
  let generation: Generation = 0;
  let openSegment: ((range: SegmentRange) => Segment) | undefined;
  let activeTarget: Segment | null = null;
  let language: LessonLanguage | null = null;
  let historyRequest = 0;
  let queueState: QueueState = { pending: [], saving: false };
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
  let records: HistoryRow[] | undefined;
  let segments: SegmentRange[] = [];
  let index = 0,
    session = 0,
    request = 0;
  let phase: 'loading' | 'setup' | 'typing' | 'complete' = 'loading';
  let notice = '',
    optionsNotice = '',
    storageNotice = '';
  const preferredMode = () => applicableMode(settings.readMode(), language);
  const progress = () =>
    source ? fileProgress(records ?? [], source, segments) : { completed: 0, firstUnfinished: -1 };
  function segmentLabel(segment: SegmentRange, i: number) {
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
              {source && segments.length < source.total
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
            onStop={() => {
              void finish();
            }}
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
              onClick={() => {
                void queue.retry(generation);
              }}
            >
              {t('Retry save')}
            </button>
          </div>
        </section>
      </>,
      main
    );
  }
  function restoreInputFocus(event: ToggleEvent) {
    const focus = document.activeElement;
    if (
      event.newState === 'closed' &&
      phase === 'typing' &&
      ((event.currentTarget instanceof Element &&
        focus === event.currentTarget.previousElementSibling) ||
        focus === document.body)
    )
      el('entry').focus({ preventScroll: true });
  }
  function syncSetupMode() {
    if (options && phase === 'setup' && mode !== preferredMode()) return prepare();
    return undefined;
  }
  async function prepare() {
    if (!options || !source) return false;
    const current = ++request;
    mode = preferredMode();
    segments = [];
    const { comments, terminators } = modeOptions(mode);
    optionsNotice = comments || terminators ? t('Analyzing syntax…') : '';
    redraw();
    try {
      const plan = await options.project(mode, 'limits' in source ? source.limits : undefined);
      if (current !== request) return false;
      segments = plan.segments;
      openSegment = plan.open;
      index = Math.max(0, progress().firstUnfinished);
      optionsNotice = segments.length
        ? ''
        : t('Nothing to type with these options. Change the options to continue.');
    } catch {
      if (current !== request) return false;
      optionsNotice = t(
        'Could not analyze this file. Turn off skipping to practice the full text.'
      );
    }
    redraw();
    return segments.length > 0;
  }
  function discardAttempts() {
    result = null;
    activeTarget = null;
    phase = 'setup';
    session++;
    queue.discard();
  }
  async function refreshHistory() {
    if (!source) return;
    const current = ++historyRequest;
    try {
      const snapshot = await practiceSnapshot(source.id);
      if (current !== historyRequest) return;
      const cleared = generation !== snapshot.generation && !!options && phase !== 'loading';
      generation = snapshot.generation;
      records = snapshot.records;
      storageNotice = '';
      if (cleared) {
        storageNotice = t('History was cleared. Start a new attempt.');
        discardAttempts();
      }
      if (('revision' in source ? source.revision : undefined) !== snapshot.source?.revision) {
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
    activeTarget = null;
    session++;
    phase = 'setup';
    redraw();
  }
  function start(i: number, focusInput = true) {
    if (!segments[i] || !openSegment) return;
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
    const current = segments[index];
    if (!current) return;
    const { sourceIndex } = current;
    stop();
    if (await prepare()) start(segments.findIndex((segment) => segment.sourceIndex > sourceIndex));
  }
  function complete({ inputs, mistakes, corrections, started }: Attempt, now: number) {
    const current = segments[index];
    if (!source || !current) return;
    phase = 'complete';
    result = {
      id: crypto.randomUUID(),
      date: Date.now(),
      fileKey: source.id,
      ...('revision' in source ? { revision: source.revision } : {}),
      ...(mode ? { mode } : {}),
      ...('permalink' in source && source.permalink ? { permalink: source.permalink } : {}),
      segment: current.sourceIndex,
      elapsed: now - started,
      inputs,
      mistakes,
      corrections,
    };
    void queue.complete(result, generation);
    const outcome = el('outcome');
    outcome.focus({ preventScroll: true });
    outcome.scrollIntoView({
      behavior: view.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }
  async function applySource(update: Promise<SavedSource>) {
    source = await update;
    stop();
    configureSource(source);
    await prepare();
  }
  function configureSource(current: SavedSource | typeof example) {
    options ??= lessonOptions(current.text, language);
    if ('limits' in current)
      settings.setSegmentEditor({
        source: current,
        limits: current.limits,
        hasProgress: () => records?.some((row) => countsTowardProgress(row, current)),
        hasInput: () =>
          phase === 'typing' && !!document.querySelector<HTMLTextAreaElement>('#entry')?.value,
        onSave: (limits, confirmed) => applySource(resizeSource(current, limits, confirmed)),
        onReset: () => applySource(resetProgress(current)),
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
    configureSource(source);
    await refreshHistory();
    if (!options) return;
    phase = 'setup';
    settings.onChange = () => {
      void syncSetupMode();
    };
    if (await prepare()) start(index, document.activeElement === document.body);
    async function refresh() {
      await refreshHistory();
      redraw();
    }
    return {
      refresh,
      restore: (event: PageTransitionEvent) => {
        if (event.persisted) void refresh();
      },
      leave: discardAttempts,
    };
  } catch {
    notice = t('Could not load saved lessons.');
    redraw();
    return undefined;
  }
}
