import { IconButton } from '../shared/icon-button.jsx';

export function TreeWarning({ picker, t }) {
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

function selection(folder, selected) {
  const files = [];
  let complete = true;
  let count = 0;
  function visit(node) {
    if (node.children === null) complete = false;
    else if (node.children) node.children.forEach(visit);
    else {
      files.push(node);
      if (selected.has(node)) count++;
    }
  }
  visit(folder);
  const checked = complete && count > 0 && count === files.length;
  return { files, checked, partial: count > 0 && !checked, complete };
}

function Folder({ folder, picker, t }) {
  const { files, checked, partial, complete } = selection(folder, picker.selected);
  const expanded = !!folder.expanded;
  return (
    <>
      <div class="folder-row">
        <input
          type="checkbox"
          aria-label={t('Select all files in {name}', { name: folder.name })}
          title={complete ? undefined : t('Expand all folders inside to select this folder.')}
          disabled={!complete || !files.length}
          checked={checked}
          indeterminate={partial}
          onChange={(e) => picker.check(files, e.currentTarget.checked)}
        />
        <button aria-expanded={expanded} onClick={() => picker.toggle(folder)}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          {folder.name}
        </button>
      </div>
      {expanded && (
        <div class="folder-content">
          {folder.loading && <span role="status">{t('Loading…')}</span>}
          {folder.error && (
            <div class="folder-error" role="status">
              {folder.error}{' '}
              <button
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

export function GitHubTree({ picker, t, entries = picker.entries }) {
  return (
    <ul aria-label={entries === picker.entries ? t('Files and directories') : undefined}>
      {entries.map((entry) => (
        <li key={entry.name}>
          {entry.children !== undefined ? (
            <Folder folder={entry} picker={picker} t={t} />
          ) : (
            <label>
              <input
                type="checkbox"
                checked={picker.selected.has(entry)}
                onChange={(e) => picker.check([entry], e.currentTarget.checked)}
              />
              {entry.name}
            </label>
          )}
        </li>
      ))}
    </ul>
  );
}
