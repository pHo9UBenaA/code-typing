import { checkpointKey, defaultLimits, segmentCount, SourceError } from '../practice/source.js';
import { parseGitHubLink } from './github.js';
import { transact, transaction } from './indexeddb-history.js';

export const example = {
  id: 'example-filter',
  name: 'Filter an array',
  text: 'const scores = [12, 8, 15];\n\nconst passing = scores.filter(score => score >= 10);',
  total: 1,
};

const sourceStores = ['sources', 'sourceBodies'];

export async function getSource(id) {
  const snapshot = await transaction(
    'readonly',
    sourceStores,
    ({ sources, sourceBodies }, read, done) => {
      const metadata = sources.get(id);
      read(sourceBodies.get(id), (body) => done({ metadata: metadata.result, body }));
    }
  );
  if (!snapshot.metadata) return undefined;
  const stream = new Response(snapshot.body).body.pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { ...snapshot.metadata, text };
}

export const listSources = () =>
  transact('readonly', (store) => store.index('order').getAll(), 'sources');

function requireCurrent(current, source) {
  if (current?.revision !== source.revision)
    throw new SourceError('This lesson changed in another tab. Reload to continue.');
}

export function forgetSource(source) {
  return transaction('readwrite', sourceStores, ({ sources, sourceBodies }, read) => {
    read(sources.get(source.id), (current) => {
      requireCurrent(current, source);
      sources.delete(source.id);
      sourceBodies.delete(source.id);
    });
  });
}

export class ConfirmationRequired extends Error {}

export async function resizeSource(source, limits, confirmed = false) {
  const current = source.limits;
  if (current.maxLines === limits.maxLines && current.maxPoints === limits.maxPoints) return source;
  return replaceRevision(
    { ...source, limits, total: segmentCount(source.text, limits) },
    confirmed
  );
}

export const resetProgress = (source) => replaceRevision(source, true);

function replaceRevision({ text, ...metadata }, confirmed) {
  return transaction('readwrite', ['sources', 'lessons'], ({ sources, lessons }, read, done) => {
    const progress =
      !confirmed && lessons.index('progress').getKey([metadata.id, metadata.revision]);
    read(sources.get(metadata.id), (current) => {
      requireCurrent(current, metadata);
      if (progress && progress.result !== undefined)
        throw new ConfirmationRequired('Reset requires confirmation');
      const updated = { ...metadata, revision: crypto.randomUUID() };
      sources.put(updated);
      done({ ...updated, text });
    });
  });
}

function sourceIdentity({ name, text, permalink }) {
  if (!permalink) return ['local', name, text];
  const { owner, repo, sha, encodedPath } = parseGitHubLink(permalink);
  return ['github', owner.toLowerCase(), repo.toLowerCase(), sha, ...encodedPath];
}

export async function importSource(input, { enterLines, limits = defaultLimits } = {}) {
  const { name, text, permalink } = input;
  const id = await checkpointKey(JSON.stringify(sourceIdentity(input)));
  const existing = await transact('readonly', (store) => store.get(id), 'sources');
  if (existing) return { source: { ...existing, text }, created: false };
  if (!/[^ \t\n]/.test(text) && !(enterLines === 'all' && text.includes('\n')))
    throw new SourceError('This file has nothing to type.');

  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  // WebKit can fail to persist Blob values in IndexedDB.
  const body = await new Response(stream).arrayBuffer();
  const total = segmentCount(text, limits);
  return transaction('readwrite', sourceStores, ({ sources, sourceBodies }, read, done) => {
    // Another tab may have registered the same source while compression was running.
    const duplicate = sources.get(id);
    read(sources.index('order').openCursor(null, 'prev'), (last) => {
      if (duplicate.result) return done({ source: { ...duplicate.result, text }, created: false });
      const order = (last?.key ?? 0) + 1;
      const metadata = { id, order, name, total, permalink, limits, revision: crypto.randomUUID() };
      sources.add(metadata);
      sourceBodies.put(body, id);
      done({ source: { ...metadata, text }, created: true });
    });
  });
}

export async function registerSource(input, options) {
  return (await importSource(input, options)).source;
}
