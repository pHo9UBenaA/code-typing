import { checkpointKey, defaultLimits, splitSource, SourceError } from '../practice/source.js';
import { transact } from './indexeddb-history.js';

export const example = {
  id: 'example-filter',
  name: 'Filter an array',
  text: 'const scores = [12, 8, 15];\n\nconst passing = scores.filter(score => score >= 10);',
  total: 1,
};
export const getSource = (id) => transact('readonly', (store) => store.get(id), 'sources');
export const listSources = () => transact('readonly', (store) => store.getAll(), 'sources');
export const forgetSource = (id) => transact('readwrite', (store) => store.delete(id), 'sources');

export function segmentCount(text, limits) {
  return splitSource(text, limits).filter((segment) => segment.target).length;
}

const saveSource = (source) => transact('readwrite', (store) => store.put(source), 'sources');

export async function resizeSource(source, limits) {
  const current = source.limits ?? defaultLimits;
  if (current.maxLines === limits.maxLines && current.maxPoints === limits.maxPoints) return source;
  const updated = {
    ...source,
    limits,
    total: segmentCount(source.text, limits),
    revision: crypto.randomUUID(),
  };
  await saveSource(updated);
  return updated;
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
