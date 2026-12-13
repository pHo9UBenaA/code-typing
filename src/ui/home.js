import { isPinnedGitHubFile } from '../data/github.js';
import { clearHistory, loadHistory } from '../data/indexeddb-history.js';
import { historyTotals, wordsPerMinute } from '../practice/progress.js';
import { configurePage, describe } from './view.js';

import { example, registerSource, listSources, forgetSource } from '../data/library.js';
import { modeLabel } from '../practice/options.js';
import { SourceError } from '../practice/source.js';
import { lessonCard, progressLabel } from './lesson-cards.js';
import { bindSourcePicker } from './source-picker.js';

export function mountHome(document, search) {
  const page = configurePage(document, search, 'Code Typing · Local practice');
  const { language, t, pageHref } = page;
  const el = (id) => document.getElementById(id);
  let sources = [];
  async function remove(source) {
    if (!confirm(t('Remove this saved code? Practice history will be kept.'))) return;
    try {
      await forgetSource(source.id);
      await refresh();
    } catch {
      el('notice').textContent = t('Could not remove this lesson.');
    }
  }
  bindSourcePicker(document, page, async (source) => {
    let saved;
    try {
      saved = await registerSource(source);
    } catch (error) {
      if (error instanceof SourceError) throw error;
      throw new SourceError('Could not save this lesson in this browser.');
    }
    const alreadySaved = sources.some((item) => item.id === saved.id);
    await refresh();
    el('notice').textContent = t(
      alreadySaved ? 'Already in your lessons: {name}' : 'Lesson saved: {name}',
      { name: source.name }
    );
  });
  const library = el('library');
  const sample = lessonCard(document, example, [], page, remove);
  const sampleProgress = sample.querySelector('small');
  sampleProgress.style.visibility = 'hidden';
  library.append(sample);

  function render(records) {
    sampleProgress.textContent = progressLabel(example, records, t);
    sampleProgress.style.visibility = '';
    for (const card of Array.from(library.children).slice(1)) card.remove();
    library.append(...sources.map((source) => lessonCard(document, source, records, page, remove)));
    const entries = document.createDocumentFragment();
    for (const row of records.toSorted((a, b) => b.date - a.date)) {
      const item = document.createElement('li');
      item.textContent = `${new Date(row.date).toLocaleString(language)} — ${describe(row, t)} · ${wordsPerMinute(row) ?? '—'} WPM`;
      if (row.mode) item.append(` · ${t(modeLabel(row.mode))}`);
      if (isPinnedGitHubFile(row.permalink)) {
        const reopen = document.createElement('a');
        reopen.textContent = row.permalink;
        if (sources.some((source) => source.id === row.fileKey)) {
          reopen.dataset.pageLink = '';
          reopen.href = pageHref('./lesson.html', `#${row.fileKey}`);
        } else {
          reopen.href = row.permalink;
        }
        item.append(' ', reopen);
      }
      entries.append(item);
    }
    el('history').replaceChildren(entries);
    const groups = Map.groupBy(records, (row) => row.mode);
    const totals = Array.from(groups, ([mode, rows]) => {
      const summary = t('Lessons: {count} · {metrics}', {
        count: rows.length,
        metrics: describe(historyTotals(rows), t),
      });
      if (!mode && groups.size === 1) return summary;
      return `${t(mode ? modeLabel(mode) : 'Full text')}: ${summary}`;
    });
    el('totals').textContent = totals.join('\n') || t('No saved lessons yet.');
    el('clear').disabled = !records.length;
  }
  async function refresh() {
    try {
      const [savedSources, records] = await Promise.all([listSources(), loadHistory()]);
      sources = savedSources;
      render(records);
    } catch {
      el('totals').textContent = t('Local history unavailable. You can still practice.');
    }
  }
  document.defaultView.addEventListener('pageshow', (event) => {
    if (event.persisted) void refresh();
  });
  el('clear').onclick = async () => {
    if (!confirm(t('Delete all local lesson results and file progress?'))) return;
    try {
      await clearHistory();
      render([]);
    } catch {
      el('totals').textContent = t('Could not clear local history.');
    }
  };
  return refresh();
}
