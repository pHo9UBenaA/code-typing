import { assert, expect, it } from 'vitest';
import { score as makeScore } from '../score.ts';
import {
  clearHistory,
  loadHistory,
  practiceSnapshot,
  commitScores,
} from '../../../src/data/indexeddb-history.ts';
import {
  getSource,
  importSource,
  registerSource,
  forgetSource,
  listSources,
  resetProgress,
  resizeSource,
} from '../../../src/data/library.ts';

it('registers once across racing tabs and keeps the first registration position', async () => {
  const input = { name: 'z.txt', text: 'ab' };
  const options = { limits: { maxPoints: 1, maxLines: 2 } };
  const calls = await Promise.all([importSource(input), importSource(input, options)]);
  expect(calls.map((result) => result.created)).toEqual(expect.arrayContaining([false, true]));
  const original = await getSource(calls[0].source.id);
  assert.isDefined(original);
  for (const call of calls) expect(call.source).toEqual(original);
  const next = await registerSource({ name: 'a.txt', text: 'a' });
  const changed = await resetProgress(original);
  await registerSource(input);
  expect((await listSources()).map((s) => s.name)).toEqual(['z.txt', 'a.txt']);
  await expect(forgetSource(original)).rejects.toThrow();
  await forgetSource(changed);
  await registerSource(input);
  expect((await listSources()).map((s) => s.id)).toEqual([next.id, original.id]);
});

it('recognizes a saved blank lesson even after returning to default Enter rules', async () => {
  const blank = { name: 'blank', text: '\n' };
  const saved = await registerSource(blank, { enterLines: 'all' });
  expect(await registerSource(blank)).toEqual(saved);
});

it('matches repository spelling without conflating file paths or commits', async () => {
  const save = (repo: string, path: string) =>
    registerSource({
      name: path,
      text: 'ab',
      permalink: `https://github.com/${repo}/blob/${'a'.repeat(40)}/${path}`,
    });
  const saved = await save('User/Example', 'X.js');
  expect(await save('user/example', 'X.js')).toEqual(saved);
  expect((await save('user/example', 'x.js')).id).not.toBe(saved.id);
});

it('guards progress made after a different tab opened the resize form', async () => {
  const file = await registerSource({ name: 'sample', text: 'ab' });
  const { generation } = await practiceSnapshot(file.id);
  const score = { ...makeScore('A', file.id), revision: file.revision };
  await commitScores([score], generation);
  const limits = { maxPoints: 1, maxLines: 1 };
  await expect(resizeSource(file, limits)).rejects.toThrow('confirmation');
  expect(await getSource(file.id)).toEqual(file);
  const changed = await resizeSource(file, limits, true);
  expect(changed.total).toBe(2);
  expect(await loadHistory()).toEqual([score]);
});

it('rejects late and retried scores after clear without blocking a new attempt', async () => {
  const fileKey = 'example-filter';
  const { generation } = await practiceSnapshot(fileKey);
  const a = makeScore('A', fileKey);
  expect(await commitScores([a], generation)).toBe(true);
  await clearHistory();
  expect(await commitScores([a], generation)).toBe(false);
  const next = await practiceSnapshot(fileKey);
  expect(next.records).toEqual([]);
  const b = { ...a, id: 'B' };
  expect(await commitScores([b], next.generation)).toBe(true);
  expect(await loadHistory()).toEqual([b]);
});
