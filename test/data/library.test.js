import { beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { registerSource, listSources, forgetSource, getSource } from '../../src/data/library.js';

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
it('preserves existing results when adding the snapshot store to an older profile', async () => {
  const request = indexedDB.open('code-typing', 1);
  request.onupgradeneeded = () =>
    request.result.createObjectStore('lessons', { keyPath: 'id' }).put({ id: 'legacy' });
  await new Promise((resolve) => {
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
  expect(await listSources()).toEqual([]);
  const { loadHistory } = await import('../../src/data/indexeddb-history.js');
  expect(await loadHistory()).toEqual([{ id: 'legacy' }]);
});

it('stores snapshots before practice and isolates files and revisions with identical text', async () => {
  const repo = 'https://github.com/example/demo/blob/';
  const url = (rev, path) => `${repo}${rev.repeat(40)}/${path}`;
  const add = (rev, path) =>
    registerSource({ name: 'index.js', text: 'x', permalink: url(rev, path) });
  const first = await add('a', 'src/index.js');
  expect((await add('a', 'src/index.js')).id).toBe(first.id);
  await add('a', 'test/index.js');
  await add('b', 'src/index.js');
  expect(await listSources()).toHaveLength(3);
  expect(await getSource(first.id)).toMatchObject({ text: 'x', total: 1 });
  await forgetSource(first.id);
  expect(await getSource(first.id)).toBeUndefined();
  expect(await listSources()).toHaveLength(2);
});
