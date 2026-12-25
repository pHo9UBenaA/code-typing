import { IconButton } from '../shared/icon-button.jsx';
import { usePickerView } from './use-picker-view.js';

export function TreeWarning({ picker, t }) {
  usePickerView(picker, 'updateWarning');
  if (!picker.warning) return null;
  return (
    <div class="tree-warning" role="status">
      <span aria-hidden="true">⚠︎</span>
      <span>
        {t(
          'This repository is too large to load at once. Directories will load as you expand them.'
        )}
      </span>
      <IconButton label={t('Dismiss warning')} onClick={picker.dismiss}>
        ×
      </IconButton>
    </div>
  );
}

function Folder({ folder, picker, t }) {
  usePickerView(folder);
  const expanded = !!folder.expanded;
  return (
    <>
      <button
        type="button"
        class="tree-row"
        aria-expanded={expanded}
        onClick={() => picker.toggle(folder)}
      >
        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        <span class="tree-icon" aria-hidden="true" />
        <span class="tree-name">{folder.name}</span>
      </button>
      {expanded && (
        <div class="folder-content">
          {folder.loading && <span role="status">{t('Loading…')}</span>}
          {folder.error && (
            <div class="folder-error" role="status">
              {folder.error}{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.closest('li').querySelector('[aria-expanded]').focus();
                  picker.toggle(folder, true);
                }}
              >
                {t('Retry')}
              </button>
            </div>
          )}
          {folder.children?.length === 0 && (
            <span role="status">{t('No selectable entries in this directory.')}</span>
          )}
          {folder.children?.length > 0 && (
            <GitHubTree entries={folder.children} picker={picker} t={t} />
          )}
        </div>
      )}
    </>
  );
}

export function GitHubTree({ picker, t, entries, selected = picker.selected }) {
  return (
    <ul aria-label={entries === picker.entries ? t('Files and directories') : undefined}>
      {entries.map((entry) => (
        <li key={entry.name}>
          {entry.children !== undefined ? (
            <Folder folder={entry} picker={picker} t={t} />
          ) : (
            <label class="tree-row">
              <input
                type="checkbox"
                checked={selected.has(entry)}
                onChange={(e) => picker.check(entry, e.currentTarget.checked)}
              />
              <span class="tree-icon" aria-hidden="true" />
              <span class="tree-name">{entry.name}</span>
            </label>
          )}
        </li>
      ))}
    </ul>
  );
}
