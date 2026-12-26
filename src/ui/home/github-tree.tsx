import { IconButton } from '../shared/icon-button.tsx';
import { octicon } from '../shared/octicon.tsx';
import { usePickerView } from './use-picker-view.ts';
import type { PickerProps, FolderState } from './source-picker.tsx';
import type { GitHubEntry, GitHubFile } from '../../data/github.ts';

export function TreeWarning({ picker, t }: PickerProps) {
  usePickerView(picker, 'updateWarning');
  if (!picker.warning) return null;
  return (
    <div class="tree-warning" role="status">
      {octicon('alert')}
      <span>
        {t(
          'This repository is too large to load at once. Directories will load as you expand them.'
        )}
      </span>
      <IconButton icon="x" label={t('Dismiss warning')} onClick={picker.dismiss} />
    </div>
  );
}

function Folder({ folder, picker, t }: PickerProps & { folder: FolderState }) {
  usePickerView(folder);
  const expanded = !!folder.expanded;
  return (
    <>
      <button
        type="button"
        class="tree-row"
        aria-expanded={expanded}
        onClick={() => {
          void picker.toggle(folder);
        }}
      >
        {octicon('triangleRight')}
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
                  e.currentTarget
                    .closest('li')
                    ?.querySelector<HTMLButtonElement>('[aria-expanded]')
                    ?.focus();
                  void picker.toggle(folder, true);
                }}
              >
                {t('Retry')}
              </button>
            </div>
          )}
          {folder.children?.length === 0 && (
            <span role="status">{t('No selectable entries in this directory.')}</span>
          )}
          {folder.children && folder.children.length > 0 && (
            <GitHubTree entries={folder.children} picker={picker} t={t} />
          )}
        </div>
      )}
    </>
  );
}

export function GitHubTree({
  picker,
  t,
  entries,
  selected = picker.selected,
}: PickerProps & { entries: readonly GitHubEntry[]; selected?: ReadonlySet<GitHubFile> }) {
  return (
    <ul aria-label={entries === picker.entries ? t('Files and directories') : undefined}>
      {entries.map((entry) => (
        <li key={entry.name}>
          {'children' in entry ? (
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
