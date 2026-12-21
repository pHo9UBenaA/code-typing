import { render } from 'preact';
import { isPinnedGitHubFile } from '../../data/github.js';
import { clearHistory, loadHistory } from '../../data/indexeddb-history.js';
import { historyTotals, wordsPerMinute } from '../../practice/progress.js';
import { mountPage, describe } from '../shared/page.jsx';
import { example, registerSource, listSources, forgetSource } from '../../data/library.js';
import { modeLabel, modeOptions } from '../../practice/mode.js';
import { SourceError } from '../../practice/source.js';
import { importLimits, saveImportLimits } from '../shared/segment-settings.jsx';
import { SectionHeading } from '../shared/section-heading.jsx';
import { LessonCard } from '../shared/lesson-cards.jsx';
import { createPicker, SourcePicker } from './source-picker.jsx';

function History({ records, sources, page, notice, onClear }) {
  const { language, t, pageHref } = page;
  const groups = Map.groupBy(records, (row) => row.mode);
  const totals = Array.from(groups, ([mode, rows]) => {
    const summary = t('Lessons: {count} · {metrics}', {
      count: rows.length,
      metrics: describe(historyTotals(rows), t),
    });
    return !mode && groups.size === 1
      ? summary
      : `${mode ? modeLabel(mode, t) : t('Full text')}: ${summary}`;
  });
  return (
    <section aria-labelledby="history-title">
      <SectionHeading id="history-title" caption={t('03 / THIS BROWSER')}>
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
              {isPinnedGitHubFile(row.permalink) && (
                <>
                  {' '}
                  <a
                    href={
                      sources.some((source) => source.id === row.fileKey)
                        ? pageHref('./lesson.html', `#${row.fileKey}`)
                        : row.permalink
                    }
                  >
                    {row.permalink}
                  </a>
                </>
              )}
            </li>
          ))}
      </ol>
      <button id="clear" disabled={!records.length} onClick={onClear}>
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
  let sources = [];
  let records;
  let historyNotice = '';
  const picker = createPicker({ document, page, register, redraw });
  function redraw() {
    render(
      <>
        <section aria-labelledby="title">
          <small>{t('01 / LOCAL PRACTICE')}</small>
          <div class="library-heading">
            <h1 id="title">{t('Lessons')}</h1>
            <a class="add-shortcut" href="#source-title">
              <span>{t('Add a lesson')}</span> <span aria-hidden="true">↓</span>
            </a>
          </div>
          <ul id="library">
            {[example, ...sources].map((source) => (
              <LessonCard key={source.id} {...{ source, records, page }} onDelete={remove} />
            ))}
          </ul>
        </section>
        <SourcePicker {...{ picker, t }} />
        <History
          records={records ?? []}
          {...{ sources, page }}
          notice={historyNotice}
          onClear={clear}
        />
      </>,
      document.querySelector('main')
    );
  }
  async function refresh() {
    try {
      [sources, records] = await Promise.all([listSources(), loadHistory()]);
      historyNotice = null;
    } catch {
      historyNotice = t('Local history unavailable. You can still practice.');
    }
    redraw();
  }
  async function register(source) {
    let saved;
    try {
      saved = await registerSource(source, {
        ...modeOptions(page.settings.readMode()),
        limits: importLimits(view),
      });
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('Could not save this lesson in this browser.');
    }
    const alreadySaved = sources.some((item) => item.id === saved.id);
    await refresh();
    picker.notice = t(alreadySaved ? 'Already in your lessons: {name}' : 'Lesson saved: {name}', {
      name: source.name,
    });
  }
  async function remove(source) {
    if (!confirm(t('Remove this lesson and its progress? Previous scores are kept.'))) return;
    try {
      await forgetSource(source.id);
      await refresh();
    } catch {
      picker.notice = t('Could not remove this lesson.');
      redraw();
    }
  }
  async function clear() {
    if (!confirm(t('Delete all local lesson results and file progress?'))) return;
    try {
      await clearHistory();
      records = [];
      historyNotice = null;
    } catch {
      historyNotice = t('Could not clear local history.');
    }
    redraw();
  }
  page.onThemeChange = redraw;
  document.defaultView.addEventListener('pageshow', (e) => {
    if (e.persisted) void refresh();
  });
  redraw();
  return refresh();
}
