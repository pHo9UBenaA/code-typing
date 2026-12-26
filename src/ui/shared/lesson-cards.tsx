import { parseGitHubLink } from '../../data/github.ts';
import { example, type Metadata } from '../../data/library.ts';
import { IconButton } from './icon-button.tsx';
import type { Translate } from '../../i18n/locale.ts';
import type { Page } from './page.tsx';

type Source = Metadata | typeof example;
type Details = {
  source: Source;
  t: Translate;
  onDelete?: (source: Metadata) => void;
  onToggle?: (event: ToggleEvent) => void;
};

function sourceLabels(source: Source, t: Translate) {
  if (source.id === example.id)
    return { title: t(example.name), origin: 'JavaScript', detail: t('Built-in example') };
  if (!('permalink' in source) || !source.permalink)
    return {
      title: source.name,
      origin: `${t('Local file')} · ${source.id.slice(3, 10)}`,
      detail: `${t('Local file')}: ${source.name}`,
    };
  const { owner, repo, sha: revision, path: parts } = parseGitHubLink(source.permalink);
  if (!revision) throw new Error('Missing commit revision');
  const directory = Array.from(parts.slice(0, -1).join('/'));
  const parent = directory.length > 20 ? `…${directory.slice(-19).join('')}` : directory.join('');
  return {
    title: source.name,
    origin: `${revision.slice(0, 7)} · ${parent ? `${parent} · ` : ''}${owner}/${repo}`,
    detail: [
      t('Repo: {repo}', { repo: `${owner}/${repo}` }),
      t('Path: {path}', { path: parts.join('/') }),
      t('Commit: {commit}', { commit: revision }),
    ].join('\n'),
  };
}

export function LessonDetails({ source, t, onDelete, onToggle }: Details) {
  const { title, detail } = sourceLabels(source, t);
  const id = `details-${source.id}`;
  return (
    <>
      <IconButton
        class="info"
        icon="info"
        popovertarget={id}
        label={t('Details: {title}', { title })}
      />
      <div id={id} class="anchored-panel lesson-details" popover="auto" onToggle={onToggle}>
        <strong>{title}</strong>
        <p>{detail}</p>
        {onDelete && 'revision' in source && (
          <button type="button" onClick={() => onDelete(source)}>
            {t('Remove lesson')}
          </button>
        )}
      </div>
    </>
  );
}

export function LessonCard({
  source,
  completed,
  page,
  onDelete,
}: {
  source: Source;
  completed: number | undefined;
  page: Page;
  onDelete: (source: Metadata) => void;
}) {
  const { t, pageHref } = page;
  const { title, origin } = sourceLabels(source, t);
  return (
    <li class="lesson-card">
      <a data-page-link="" href={pageHref('./lesson.html', `#${source.id}`)}>
        <strong>{title}</strong>
        <span>{origin}</span>
        <small style={{ visibility: completed === undefined ? 'hidden' : '' }}>
          {t('Whole lesson: {completed} / {total} complete', {
            completed: completed ?? 0,
            total: source.total,
          })}
        </small>
      </a>
      <LessonDetails {...{ source, t, onDelete }} />
    </li>
  );
}
