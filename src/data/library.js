import { checkpointKey, splitSource, SourceError } from '../practice/source.js';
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

export async function registerSource({ name, text, permalink }, { enterLines } = {}) {
  const total = splitSource(text).filter((segment) => segment.target).length;
  if (!total && !(enterLines === 'all' && text.includes('\n')))
    throw new SourceError('This file has nothing to type.');
  const identity = permalink ? ['github', permalink] : ['local', name, text];
  const id = await checkpointKey(JSON.stringify(identity));
  const source = { id, name, text, total, permalink };
  await transact('readwrite', (store) => store.put(source), 'sources');
  return source;
}
