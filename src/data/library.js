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
  const stream = new Response(body).body.pipeThrough(new DecompressionStream('gzip'));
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
  // Include segments reachable only by typing indentation or blank-line breaks.
  return splitSource(text, { ...limits, typeIndent: true, enterLines: 'all' }).filter(
    (segment) => segment.target
  ).length;
}

async function saveSource({ text, ...metadata }) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  // WebKit can fail to persist Blob values in IndexedDB.
  const body = await new Response(stream).arrayBuffer();
  await transactStores('readwrite', sourceStores, (sources, bodies) => [
    sources.put(metadata),
    bodies.put(body, metadata.id),
  ]);
}

export async function resizeSource(source, limits) {
  const current = source.limits;
  if (current.maxLines === limits.maxLines && current.maxPoints === limits.maxPoints) return source;
  return resetProgress({ ...source, limits, total: segmentCount(source.text, limits) });
}

export async function resetProgress({ text, ...metadata }) {
  const updated = { ...metadata, revision: crypto.randomUUID() };
  // A plain put could undo a removal, reimport or resize in another tab.
  await transact(
    'readwrite',
    (store) => {
      const request = store.openCursor(metadata.id);
      request.onsuccess = () => {
        const current = request.result;
        if (current?.value.revision === metadata.revision) current.update(updated);
        else store.transaction.abort();
      };
      return request;
    },
    'sources'
  );
  return { ...updated, text };
}

export async function registerSource(
  { name, text, permalink },
  { enterLines, limits = defaultLimits } = {}
) {
  if (!/[^ \t\n]/.test(text) && !(enterLines === 'all' && text.includes('\n')))
    throw new SourceError('This file has nothing to type.');
  const identity = permalink ? ['github', permalink] : ['local', name, text];
  const id = await checkpointKey(JSON.stringify(identity));
  const existing = await getSource(id);
  if (existing) return existing;
  const source = {
    id,
    name,
    text,
    total: segmentCount(text, limits),
    permalink,
    limits,
    revision: crypto.randomUUID(),
  };
  await saveSource(source);
  return source;
}
