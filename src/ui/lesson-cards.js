import { example } from '../data/library.js';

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
  const path = parts.join('/');
  const directory = parts.slice(0, -1).join('/');
  const parent = directory.length > 20 ? `…${directory.slice(-19)}` : directory;
  return {
    title: source.name,
    origin: `${revision.slice(0, 7)} · ${parent ? `${parent} · ` : ''}${owner}/${repo}`,
    detail: `${owner}/${repo}\n${path}\n${revision}`,
  };
}

export function lessonDetails(document, source, t, onDelete) {
  const { title, detail } = sourceLabels(source, t);
  const panel = document.createElement('div');
  panel.id = `details-${source.id}`;
  panel.className = 'anchored-panel lesson-details';
  panel.setAttribute('popover', 'auto');
  const heading = document.createElement('strong');
  heading.textContent = title;
  const body = document.createElement('p');
  body.textContent = detail;
  panel.append(heading, body);
  if (onDelete && source.id !== example.id) {
    const remove = document.createElement('button');
    remove.textContent = t('Remove lesson');
    remove.onclick = () => onDelete(source);
    panel.append(remove);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'info';
  button.textContent = 'ⓘ';
  button.setAttribute('popovertarget', panel.id);
  button.setAttribute('aria-label', t('Details: {title}', { title }));
  return [button, panel];
}

export function progressLabel(source, records, t) {
  const completed = new Set(
    records.filter((row) => row.fileKey === source.id && !row.mode).map((row) => row.segment)
  ).size;
  return t('{completed} / {total} segments saved', { completed, total: source.total });
}

export function lessonCard(document, source, records, { t, pageHref }, onDelete) {
  const card = document.createElement('div');
  card.className = 'lesson-card';
  const link = document.createElement('a');
  link.dataset.pageLink = '';
  link.href = pageHref('./lesson.html', `#${source.id}`);
  const { title, origin } = sourceLabels(source, t);
  for (const [tag, value] of [
    ['strong', title],
    ['span', origin],
    ['small', progressLabel(source, records, t)],
  ]) {
    const node = document.createElement(tag);
    node.textContent = value;
    link.append(node);
  }
  card.append(link, ...lessonDetails(document, source, t, onDelete));
  return card;
}
