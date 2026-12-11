import { clearHistory, loadHistory } from '../data/indexeddb-history.js';
import { historyTotals, wordsPerMinute } from '../practice/progress.js';
import { configurePage, describe } from './view.js';

export function mountHome(document, search) {
  const { language, t, pageHref } = configurePage(document, search, 'Code Typing · Local practice');
  const el = (id) => document.getElementById(id);
  function render(records) {
    const entries = document.createDocumentFragment();
    for (const row of records.toSorted((a, b) => b.date - a.date)) {
      const item = document.createElement('li');
      item.textContent = `${new Date(row.date).toLocaleString(language)} — ${describe(row, t)} · ${wordsPerMinute(row) ?? '—'} WPM`;
      if (row.permalink) {
        const reopen = document.createElement('a');
        reopen.textContent = row.permalink;
        reopen.dataset.pageLink = '';
        reopen.href = pageHref('./lesson.html', `#${encodeURIComponent(row.id)}`);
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
  }
  async function refresh() {
    try {
      render(await loadHistory());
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
