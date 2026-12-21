import { checkpointKey, defaultLimits, splitSource, SourceError } from '../practice/source.js';
import { transact, transactStores } from './indexeddb-history.js';

export const example = {
  id: 'example-filter',
  name: 'Filter an array',
  text: 'const scores = [12, 8, 15];\n\nconst passing = scores.filter(score => score >= 10);',
  total: 1,
};

const sourceStores = ['sources', 'sourceBodies'];

export async function getSource(id) {
  const [metadata, body] = await transactStores('readonly', sourceStores, (sources, bodies) => [
    sources.get(id),
    bodies.get(id),
  ]);
  if (!metadata) return undefined;
  const stream = body.stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  return { ...metadata, text };
}

export const listSources = () => transact('readonly', (store) => store.getAll(), 'sources');

export async function forgetSource(id) {
  await transactStores('readwrite', sourceStores, (sources, bodies) => [
    sources.delete(id),
    bodies.delete(id),
  ]);
}

export function segmentCount(text, limits) {
  return splitSource(text, limits).filter((segment) => segment.target).length;
}

async function saveSource({ text, ...metadata }) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const body = await new Response(stream).blob();
  await transactStores('readwrite', sourceStores, (sources, bodies) => [
    sources.put(metadata),
    bodies.put(body, metadata.id),
  ]);
}

export async function resizeSource(source, limits) {
  const current = source.limits ?? defaultLimits;
  if (current.maxLines === limits.maxLines && current.maxPoints === limits.maxPoints) return source;
  const { text, ...metadata } = source;
  const updated = {
    ...metadata,
    limits,
    total: segmentCount(text, limits),
    revision: crypto.randomUUID(),
  };
  // A plain put would recreate metadata for a lesson deleted in another tab.
  const cursor = await transact(
    'readwrite',
    (store) => {
      const request = store.openCursor(source.id);
      request.onsuccess = () => request.result?.update(updated);
      return request;
    },
    'sources'
  );
  if (!cursor) throw new Error('Lesson no longer exists.');
  return { ...updated, text };
}

export async function registerSource(
  { name, text, permalink },
  { enterLines, limits = defaultLimits } = {}
) {
  const total = segmentCount(text, limits);
  if (!total && !(enterLines === 'all' && text.includes('\n')))
    throw new SourceError('This file has nothing to type.');
  const identity = permalink ? ['github', permalink] : ['local', name, text];
  const id = await checkpointKey(JSON.stringify(identity));
  const existing = await getSource(id);
  if (existing) return existing;
  const usesLegacySplit =
    limits.maxLines === defaultLimits.maxLines && limits.maxPoints === defaultLimits.maxPoints;
  const source = {
    id,
    name,
    text,
    total,
    permalink,
    limits,
    ...(usesLegacySplit ? {} : { revision: crypto.randomUUID() }),
  };
  await saveSource(source);
  return source;
}
