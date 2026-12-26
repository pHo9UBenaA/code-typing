import { render } from 'preact';
import { isPinnedGitHubFile } from '../../data/github.ts';
import {
  clearHistory,
  loadHistory,
  hasMetrics,
  type HistoryRow,
  type TimedRow,
} from '../../data/indexeddb-history.ts';
import { countsTowardProgress, historyTotals, wordsPerMinute } from '../../practice/progress.ts';
import { mountPage, describe, type Page } from '../shared/page.tsx';
import {
  example,
  importSource,
  listSources,
  forgetSource,
  type Metadata,
  type SourceInput,
} from '../../data/library.ts';
import { modeLabel, modeOptions } from '../../practice/mode.ts';
import { SourceError, type Limits } from '../../practice/source.ts';
import { importLimits, importLimitsKey, saveImportLimits } from '../shared/segment-settings.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';
import { octicon } from '../shared/octicon.tsx';
import { LessonCard } from '../shared/lesson-cards.tsx';
import { createPicker, SourcePicker } from './source-picker.tsx';

type CardSource = Metadata | typeof example;
function libraryProgress(sources: readonly CardSource[], records: readonly HistoryRow[]) {
  const cards = new Map(
    sources.map((source) => [source.id, { source, completed: new Set<number>() }])
  );
  for (const record of records) {
    if (record.fileKey === undefined || record.segment === undefined) continue;
    const card = cards.get(record.fileKey);
    if (card && countsTowardProgress(record, card.source)) card.completed.add(record.segment);
  }
  return cards;
}

function HistoryLinks({
  row,
  source,
  page,
}: {
  row: TimedRow;
  source: CardSource | undefined;
  page: Page;
}) {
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

function History({
  records,
  cards,
  page,
  notice,
  onClear,
}: {
  records: readonly HistoryRow[];
  cards: ReturnType<typeof libraryProgress>;
  page: Page;
  notice: string | null;
  onClear: () => Promise<void>;
}) {
  const { language, t } = page;
  const attempts = records.filter(hasMetrics);
  const groups = Map.groupBy(attempts, (row) => row.mode);
  const totals = Array.from(groups)
    .toSorted(([a], [b]) => (a ?? '\uffff').localeCompare(b ?? '\uffff', 'en'))
    .map(([mode, rows]) => {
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
        {attempts
          .toSorted((a, b) => b.date - a.date)
          .map((row) => (
            <li key={row.id}>
              {`${new Date(row.date).toLocaleString(language)} — ${describe(row, t)} · ${wordsPerMinute(row) ?? '—'} WPM`}
              {row.mode && ` · ${modeLabel(row.mode, t)}`}
              <HistoryLinks
                row={row}
                source={row.fileKey ? cards.get(row.fileKey)?.source : undefined}
                page={page}
              />
            </li>
          ))}
      </ol>
      <button
        type="button"
        id="clear"
        hidden={!records.length}
        onClick={() => {
          void onClear();
        }}
      >
        {t('Clear local history')}
      </button>
    </section>
  );
}

export function mountHome(document: Document, search: string) {
  const page = mountPage(document, search, 'Code Typing · Local practice');
  const { t, view, main } = page;
  function editImportLimits(limits: Limits) {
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
  let sources: Metadata[] = [];
  let refreshId = 0;
  let removalNotice = '';
  let records: HistoryRow[] | undefined;
  let historyNotice: string | null = '';
  const picker = createPicker({ document, page, register, refresh });
  function redraw() {
    const cards = libraryProgress([example, ...sources], records ?? []);
    render(
      <>
        <section aria-labelledby="title">
          <small>{t('01 / LIBRARY')}</small>
          <div class="library-heading">
            <h1 id="title">{t('Lessons')}</h1>
            <a class="add-shortcut" href="#source-title">
              <span>{t('Add a lesson')}</span> {octicon('arrowDown')}
            </a>
          </div>
          <ul id="library">
            {Array.from(cards.values(), ({ source, completed }) => (
              <LessonCard
                key={source.id}
                {...{ source, page }}
                completed={records && completed.size}
                onDelete={(saved) => {
                  void remove(saved);
                }}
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
      main
    );
  }
  async function refresh() {
    const current = ++refreshId;
    const [library, history] = await Promise.allSettled([listSources(), loadHistory()]);
    if (current !== refreshId) return;
    sources = library.status === 'fulfilled' ? library.value : [];
    records = history.status === 'fulfilled' ? history.value : undefined;
    if (library.status === 'rejected') removalNotice = t('Could not load saved lessons.');
    else removalNotice = '';
    historyNotice = records ? null : t('Local history unavailable. You can still practice.');
    redraw();
  }
  async function register(source: SourceInput) {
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
    return saved.created;
  }
  async function remove(source: Metadata) {
    if (!confirm(t('Remove this lesson and its progress? Previous scores are kept.'))) return;
    try {
      await forgetSource(source);
      await refresh();
      document.querySelector<HTMLElement>('.add-shortcut')?.focus();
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
  view.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      editImportLimits(importLimits(view));
      void refresh();
    }
  });
  redraw();
  return refresh();
}
