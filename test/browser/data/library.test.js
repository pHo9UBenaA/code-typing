import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import { loadHistory, transact } from '../../../src/data/indexeddb-history.js';
import { defaultLimits } from '../../../src/practice/source.js';
import {
  registerSource,
  resizeSource,
  listSources,
  forgetSource,
  getSource,
} from '../../../src/data/library.js';

it('keeps history but drops uncompressed snapshots on upgrade', async () => {
  const request = indexedDB.open('code-typing', 2);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('lessons', { keyPath: 'id' }).put({ id: 'legacy' });
    request.result.createObjectStore('sources', { keyPath: 'id' }).put({ id: 'old', text: 'x' });
  };
  await new Promise((resolve) => {
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
  expect(await listSources()).toEqual([]);
  expect(await loadHistory()).toEqual([{ id: 'legacy' }]);
});

const readBody = (id) => transact('readonly', (store) => store.get(id), 'sourceBodies');

it('lists only metadata and keeps the gzip body separate until deletion', async () => {
  const text = 'const value = 42;\r\n'.repeat(200);
  const source = await registerSource({ name: 'large.js', text });
  const body = await readBody(source.id);
  expect(body).toBeInstanceOf(Blob);
  expect(body.size).toBeLessThan(text.length);
  expect(
    await new Response(body.stream().pipeThrough(new DecompressionStream('gzip'))).text()
  ).toBe(text);
  const compress = vi.spyOn(globalThis, 'CompressionStream');
  const { text: original, ...metadata } = await resizeSource(source, {
    ...defaultLimits,
    maxLines: 1,
  });
  expect(compress).not.toHaveBeenCalled();
  const decompress = vi.spyOn(globalThis, 'DecompressionStream');
  expect(await listSources()).toEqual([metadata]);
  expect(decompress).not.toHaveBeenCalled();
  decompress.mockRestore();
  expect((await getSource(source.id)).text).toBe(original);
  await forgetSource(source.id);
  expect(await readBody(source.id)).toBeUndefined();
});

it('round-trips Unicode, leading BOMs and line endings exactly', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ unit: 'binary' }), async (suffix) => {
      const text = `\uFEFFx\r\n😀\t${suffix}`;
      const { id } = await registerSource({ name: 'unicode.txt', text });
      expect((await getSource(id)).text).toBe(text);
    }),
    { numRuns: 25 }
  );
});

it('rolls back metadata if writing the body throws', async () => {
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
    if (this.name === 'sourceBodies') throw new Error('Body write failed');
    return put.apply(this, args);
  });
  await expect(registerSource({ name: 'test.js', text: 'x' })).rejects.toThrow('Body write failed');
  expect(await listSources()).toEqual([]);
});

it('keeps both records if deleting the body fails', async () => {
  const saved = await registerSource({ name: 'test.js', text: 'x' });
  const remove = IDBObjectStore.prototype.delete;
  vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (id) {
    if (this.name === 'sourceBodies') throw new Error('Body delete failed');
    return remove.call(this, id);
  });
  await expect(forgetSource(saved.id)).rejects.toThrow('Body delete failed');
  expect(await getSource(saved.id)).toEqual(saved);
});

it.each([
  [undefined, 'v2:0c48a65fe0a19b39e7fd6a3b87a5850963f6f610ac717573ea822abd92748f27'],
  [
    `https://github.com/octo/demo/blob/${'1'.repeat(40)}/hello.txt`,
    'v2:93479bc18b484ce94cf1d5a0b92acedc52080c082dd8bcb541cabe156dd5d120',
  ],
])(
  'reimporting a v2 lesson preserves existing bookmarks and checkpoints',
  async (permalink, savedKey) => {
    const result = await registerSource({ name: 'hello.txt', text: 'hello', permalink });
    expect(result.id).toBe(savedKey);
    expect(await getSource(savedKey)).toEqual(result);
  }
);

it('rejects a whitespace-only source without creating a saved lesson', async () => {
  await expect(registerSource({ name: 'blank.js', text: '\t  \n' })).rejects.toThrow(
    'This file has nothing to type.'
  );
  expect(await listSources()).toEqual([]);
});

it('accepts a blank lesson with a line break in all-lines mode without adding full-text progress', async () => {
  const options = { enterLines: 'all' };
  const source = await registerSource({ name: 'blank.txt', text: '  \n' }, options);
  expect(source.total).toBe(0);
  await expect(registerSource({ name: 'spaces.txt', text: '\t' }, options)).rejects.toThrow(
    'nothing to type'
  );
});

it('reuses a local snapshot only for the same name and text, independently of GitHub files', async () => {
  const source = { name: 'index.js', text: 'x' };
  const { id } = await registerSource(source);
  expect((await registerSource(source)).id).toBe(id);
  const ids = await Promise.all(
    [
      { ...source, name: 'other.js' },
      { ...source, text: 'y' },
      { ...source, permalink: `https://github.com/example/demo/blob/${'f'.repeat(40)}/index.js` },
    ].map(async (input) => (await registerSource(input)).id)
  );
  expect(new Set([id, ...ids]).size).toBe(4);
  expect(await listSources()).toHaveLength(4);
});

it('preserves the saved boundaries and progress revision on reimport or unchanged settings', async () => {
  const input = { name: 'sample.js', text: 'first\nsecond' };
  const original = await registerSource(input);
  const limits = { maxLines: 1, maxPoints: 20 };
  const resized = await resizeSource(original, limits);
  expect(resized.total).toBe(2);
  expect(resized.revision).toBeTruthy();
  expect(await resizeSource(resized, { ...limits })).toEqual(resized);
  expect(await registerSource(input)).toEqual(resized);
});

it.each(['maxLines', 'maxPoints'])(
  'changing only %s gives the segment boundaries a new revision',
  async (field) => {
    const input = { name: 'lines.txt', text: 'a\nb' };
    const limits = { ...defaultLimits, [field]: 1 };
    const imported = await registerSource(input, { limits });
    expect(imported.revision).toEqual(expect.any(String));
    const resized = await resizeSource(imported, defaultLimits);
    expect(resized.revision).toEqual(expect.any(String));
    expect(resized.revision).not.toBe(imported.revision);
    expect(resized.total).toBe(1);
    expect(await getSource(imported.id)).toEqual(resized);
  }
);

it('does not recreate metadata when another tab removed the source before resize', async () => {
  const source = await registerSource({ name: 'gone.txt', text: 'x' });
  await forgetSource(source.id);
  await expect(resizeSource(source, { ...defaultLimits, maxLines: 1 })).rejects.toThrow(
    'Lesson no longer exists.'
  );
  expect(await listSources()).toEqual([]);
});

it('rejects imports and resizes when the snapshot cannot be written', async () => {
  const input = { name: 'original.txt', text: 'a\nb' };
  const saved = await registerSource(input);
  expect(saved.revision).toBeUndefined();
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new Error('Write failed');
  });
  await expect(registerSource({ ...input, name: 'new.txt' })).rejects.toThrow('Write failed');
  vi.spyOn(IDBObjectStore.prototype, 'openCursor').mockImplementation(() => {
    throw new Error('Write failed');
  });
  await expect(resizeSource(saved, { ...defaultLimits, maxLines: 1 })).rejects.toThrow(
    'Write failed'
  );
  expect(await getSource(saved.id)).toEqual(saved);
  expect(await listSources()).toHaveLength(1);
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
