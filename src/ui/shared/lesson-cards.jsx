import { completedSegments } from '../../practice/progress.js';
import { example } from '../../data/library.js';
import { IconButton } from './icon-button.jsx';

function sourceLabels(source, t) {
  if (source.id === example.id)
    return { title: t(example.name), origin: 'JavaScript', detail: t('Built-in example') };
  if (!source.permalink)
    return {
      title: source.name,
      origin: `${t('Local file')} · ${source.id.slice(3, 10)}`,
      detail: `${t('Local file')}: ${source.name}`,
    };
  const [owner, repo, , revision, ...parts] = new URL(source.permalink).pathname
    .slice(1)
    .split('/')
    .map(decodeURIComponent);
  const directory = parts.slice(0, -1).join('/');
  const parent = directory.length > 20 ? `…${directory.slice(-19)}` : directory;
  return {
    title: source.name,
    origin: `${revision.slice(0, 7)} · ${parent ? `${parent} · ` : ''}${owner}/${repo}`,
    detail: `${owner}/${repo}\n${parts.join('/')}\n${revision}`,
  };
}

export function LessonDetails({ source, t, onDelete, onToggle }) {
  const { title, detail } = sourceLabels(source, t);
  const id = `details-${source.id}`;
  return (
    <>
      <IconButton class="info" popovertarget={id} label={t('Details: {title}', { title })}>
        ⓘ
      </IconButton>
      <div id={id} class="anchored-panel lesson-details" popover="auto" onToggle={onToggle}>
        <strong>{title}</strong>
        <p>{detail}</p>
        {onDelete && source.id !== example.id && (
          <button onClick={() => onDelete(source)}>{t('Remove lesson')}</button>
        )}
      </div>
    </>
  );
}

export function LessonCard({ source, records, page, onDelete }) {
  const { t, pageHref } = page;
  const { title, origin } = sourceLabels(source, t);
  const completed = completedSegments(records ?? [], source.id, source.revision).size;
  return (
    <li class="lesson-card">
      <a data-page-link="" href={pageHref('./lesson.html', `#${source.id}`)}>
        <strong>{title}</strong>
        <span>{origin}</span>
        <small style={{ visibility: records ? '' : 'hidden' }}>
          {t('Whole lesson: {completed} / {total} complete', { completed, total: source.total })}
        </small>
      </a>
      <LessonDetails {...{ source, t, onDelete }} />
    </li>
  );
}
