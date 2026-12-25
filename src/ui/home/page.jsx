import { render } from 'preact';
import { isPinnedGitHubFile } from '../../data/github.js';
import { clearHistory, loadHistory } from '../../data/indexeddb-history.js';
import { countsTowardProgress, historyTotals, wordsPerMinute } from '../../practice/progress.js';
import { mountPage, describe } from '../shared/page.jsx';
import { example, importSource, listSources, forgetSource } from '../../data/library.js';
import { modeLabel, modeOptions } from '../../practice/mode.js';
import { SourceError } from '../../practice/source.js';
import { importLimits, importLimitsKey, saveImportLimits } from '../shared/segment-settings.jsx';
import { SectionHeading } from '../shared/section-heading.jsx';
import { LessonCard } from '../shared/lesson-cards.jsx';
import { createPicker, SourcePicker } from './source-picker.jsx';

function libraryProgress(sources, records) {
  const cards = new Map(sources.map((source) => [source.id, { source, completed: new Set() }]));
  for (const record of records) {
    const card = cards.get(record.fileKey);
    if (card && countsTowardProgress(record, card.source)) card.completed.add(record.segment);
  }
  return cards;
}

function HistoryLinks({ row, source, page }) {
  const { pageHref, t } = page;
  return (
    <>
      {source && (
        <>
          {' '}
          <a href={pageHref('./lesson.html', `#${source.id}`)}>
            {t('Practice again: {name}', {
              name: source.id === example.id ? t(example.name) : source.name,
            })}
          </a>
        </>
      )}
      {isPinnedGitHubFile(row.permalink) && (
        <>
          {' '}
          <a href={row.permalink}>{row.permalink}</a>
        </>
      )}
    </>
  );
}

function History({ records, cards, page, notice, onClear }) {
  const { language, t } = page;
  const groups = Map.groupBy(records, (row) => row.mode);
  const totals = Array.from(groups.keys())
    .toSorted()
    .map((mode) => {
      const rows = groups.get(mode);
      const summary = t('Lessons: {count} · {metrics}', {
        count: rows.length,
        metrics: describe(historyTotals(rows), t),
      });
      return !mode && groups.size === 1
        ? summary
        : `${mode ? modeLabel(mode, t) : t('No syntax skipping')}: ${summary}`;
    });
  return (
    <section aria-labelledby="history-title">
      <SectionHeading id="history-title" caption={t('03 / ACTIVITY')}>
        {t('Practice history')}
      </SectionHeading>
      <p id="totals" role="status">
        {notice ?? (totals.join('\n') || t('No saved lessons yet.'))}
      </p>
      <ol id="history">
        {records
          .toSorted((a, b) => b.date - a.date)
          .map((row) => (
            <li key={row.id}>
              {`${new Date(row.date).toLocaleString(language)} — ${describe(row, t)} · ${wordsPerMinute(row) ?? '—'} WPM`}
              {row.mode && ` · ${modeLabel(row.mode, t)}`}
              <HistoryLinks row={row} source={cards.get(row.fileKey)?.source} page={page} />
            </li>
          ))}
      </ol>
      <button id="clear" hidden={!records.length} onClick={onClear}>
        {t('Clear local history')}
      </button>
    </section>
  );
}

export function mountHome(document, search) {
  const page = mountPage(document, search, 'Code Typing · Local practice');
  const { t } = page;
  const view = document.defaultView;
  function editImportLimits(limits) {
    page.settings.setSegmentEditor({
      limits,
      onSave(next) {
        saveImportLimits(view, next);
        editImportLimits(next);
      },
    });
  }
  editImportLimits(importLimits(view));
  view.addEventListener('storage', (event) => {
    if (event.key === importLimitsKey || event.key === null) editImportLimits(importLimits(view));
  });
  let sources = [];
  let refreshId = 0;
  let removalNotice = '';
  let records;
  let historyNotice = '';
  const picker = createPicker({ document, page, register, redraw });
  function redraw() {
    const cards = libraryProgress([example, ...sources], records ?? []);
    render(
      <>
        <section aria-labelledby="title">
          <small>{t('01 / LIBRARY')}</small>
          <div class="library-heading">
            <h1 id="title">{t('Lessons')}</h1>
            <a class="add-shortcut" href="#source-title">
              <span>{t('Add a lesson')}</span> <span aria-hidden="true">↓</span>
            </a>
          </div>
          <ul id="library">
            {Array.from(cards.values(), ({ source, completed }) => (
              <LessonCard
                key={source.id}
                {...{ source, page }}
                completed={records && completed.size}
                onDelete={remove}
              />
            ))}
          </ul>
          {removalNotice && (
            <p id="removal-notice" role="status">
              {removalNotice}
            </p>
          )}
        </section>
        <SourcePicker {...{ picker, t }} />
        <History
          records={records ?? []}
          {...{ cards, page }}
          notice={historyNotice}
          onClear={clear}
        />
      </>,
      document.querySelector('main')
    );
  }
  async function refresh() {
    const current = ++refreshId;
    const [library, history] = await Promise.allSettled([listSources(), loadHistory()]);
    if (current !== refreshId) return;
    sources = library.value ?? [];
    records = history.value;
    if (library.status === 'rejected') removalNotice = t('Could not load saved lessons.');
    else removalNotice = '';
    historyNotice = records ? null : t('Local history unavailable. You can still practice.');
    redraw();
  }
  async function register(source) {
    let saved;
    try {
      saved = await importSource(source, {
        ...modeOptions(page.settings.readMode()),
        limits: importLimits(view),
      });
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('Could not save this lesson in this browser.');
    }
    await refresh();
    picker.notice = t(saved.created ? 'Lesson saved: {name}' : 'Already in your lessons: {name}', {
      name: source.name,
    });
  }
  async function remove(source) {
    if (!confirm(t('Remove this lesson and its progress? Previous scores are kept.'))) return;
    try {
      await forgetSource(source);
      await refresh();
      document.querySelector('.add-shortcut').focus();
    } catch (error) {
      removalNotice = t(
        error instanceof SourceError ? error.message : 'Could not remove this lesson.'
      );
      redraw();
    }
  }
  async function clear() {
    if (!confirm(t('Delete all local lesson results and file progress?'))) return;
    try {
      await clearHistory();
    } catch {
      historyNotice = t('Could not clear local history.');
      redraw();
      return;
    }
    const channel = new BroadcastChannel('code-typing:history-cleared');
    channel.postMessage(null);
    channel.close();
    await refresh();
  }
  page.onThemeChange = redraw;
  document.defaultView.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      editImportLimits(importLimits(view));
      void refresh();
    }
  });
  redraw();
  return refresh();
}
