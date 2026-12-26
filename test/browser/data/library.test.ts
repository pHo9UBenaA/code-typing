import fc from 'fast-check';
import { assert, expect, it, vi } from 'vitest';
import { transact } from '../../../src/data/indexeddb-history.ts';
import { checkpointKey, defaultLimits } from '../../../src/practice/source.ts';
import {
  registerSource,
  resetProgress,
  resizeSource,
  listSources,
  forgetSource,
  getSource,
} from '../../../src/data/library.ts';

const readBody = (id: string) =>
  transact<unknown>('readonly', (store) => store.get(id), 'sourceBodies');

it('lists only metadata and keeps the gzip body separate until deletion', async () => {
  const text = 'const value = 42;\r\n'.repeat(200);
  const source = await registerSource({ name: 'large.js', text });
  const body = await readBody(source.id);
  assert.instanceOf(body, ArrayBuffer);
  expect(body.byteLength).toBeLessThan(text.length);
  expect(
    await new Response(
      new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).text()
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
  const restored = await getSource(source.id);
  assert.isDefined(restored);
  expect(restored.text).toBe(original);
  await forgetSource(restored);
  expect(await readBody(source.id)).toBeUndefined();
});

it('rejects missing lesson bodies instead of treating them as empty text', async () => {
  const { id } = await registerSource({ name: 'lost.txt', text: 'hello' });
  await transact('readwrite', (store) => store.delete(id), 'sourceBodies');
  await expect(getSource(id)).rejects.toThrow('Invalid lesson body');
});

it('round-trips Unicode, leading BOMs and line endings exactly', async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ unit: 'binary' }), async (suffix) => {
      const text = `\uFEFFx\r\n😀\t${suffix}`;
      const { id } = await registerSource({ name: 'unicode.txt', text });
      expect((await getSource(id))?.text).toBe(text);
    }),
    { numRuns: 25 }
  );
});

it('rolls back metadata if writing the body throws', async () => {
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore) {
    expect(this.name).toBe('sourceBodies');
    throw new Error('Body write failed');
  });
  await expect(registerSource({ name: 'test.js', text: 'x' })).rejects.toThrow('Body write failed');
  expect(await listSources()).toEqual([]);
});

it('keeps both records if deleting the body fails', async () => {
  const saved = await registerSource({ name: 'test.js', text: 'x' });
  const remove = vi.spyOn(IDBObjectStore.prototype, 'delete');
  remove.mockImplementationOnce(function (this: IDBObjectStore, id: IDBValidKey | IDBKeyRange) {
    expect(this.name).toBe('sources');
    const request = this.delete(id);
    remove.mockImplementationOnce(function (this: IDBObjectStore) {
      expect(this.name).toBe('sourceBodies');
      throw new Error('Body delete failed');
    });
    return request;
  });
  await expect(forgetSource(saved)).rejects.toThrow('Body delete failed');
  expect(await getSource(saved.id)).toEqual(saved);
});

it('starts fresh with current defaults after removing and reimporting the same lesson', async () => {
  const input = { name: 'hello.txt', text: 'hello' };
  const original = await registerSource(input);
  await forgetSource(original);
  const limits = { maxLines: 1, maxPoints: 2 };
  const imported = await registerSource(input, { limits });
  expect(imported.id).toBe(original.id);
  expect(imported.limits).toEqual(limits);
  expect(imported.revision).not.toBe(original.revision);
  await forgetSource(imported);
  expect((await registerSource(input)).revision).not.toBe(original.revision);
});

it('rejects a whitespace-only source without creating a saved lesson', async () => {
  await expect(registerSource({ name: 'blank.js', text: '\t  \n' })).rejects.toThrow(
    'This file has nothing to type.'
  );
  expect(await listSources()).toEqual([]);
});

it('accepts a blank lesson with a line break in all-lines mode and counts its Enter-only segment', async () => {
  const options = { enterLines: 'all' } as const;
  const source = await registerSource({ name: 'blank.txt', text: '  \n' }, options);
  expect(source.total).toBe(1);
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
  expect(id).toBe('v3:7b1747d2dfb6cfd68264aea84b1c5f99de89b8852d6f610e40a6a529a0fee8c2');
  expect(ids.at(-1)).toBe('v3:878f74acd1b9d3c07a5ab93a37d7112759a9956c09525d517a443db28f532128');
  expect(new Set([id, ...ids]).size).toBe(4);
  expect(await listSources()).toHaveLength(4);
});

it('counts indentation-only chunks and blank lines but not unreachable trailing spaces', async () => {
  const saved = await registerSource(
    { name: 'indent.txt', text: '  a\n\n  ' },
    {
      limits: { maxLines: 1, maxPoints: 2 },
    }
  );
  expect(saved.total).toBe(3);
});

it('does not overwrite a new split when resetting progress from a stale tab', async () => {
  const original = await registerSource({ name: 'same.txt', text: 'a\nb' });
  const resized = await resizeSource(original, { ...defaultLimits, maxLines: 1 });
  await expect(resetProgress(original)).rejects.toThrow('changed in another tab');
  expect(await getSource(original.id)).toEqual(resized);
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
  await forgetSource(source);
  await expect(resizeSource(source, { ...defaultLimits, maxLines: 1 })).rejects.toThrow(
    'changed in another tab'
  );
  expect(await listSources()).toEqual([]);
});

it('rejects imports and resizes when the snapshot cannot be written', async () => {
  const input = { name: 'original.txt', text: 'a\nb' };
  const saved = await registerSource(input);
  expect(saved.revision).toEqual(expect.any(String));
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new Error('Write failed');
  });
  await expect(registerSource({ ...input, name: 'new.txt' })).rejects.toThrow('Write failed');
  await expect(resizeSource(saved, { ...defaultLimits, maxLines: 1 })).rejects.toThrow(
    'Write failed'
  );
  expect(await getSource(saved.id)).toEqual(saved);
  expect(await listSources()).toHaveLength(1);
});

it('preserves the encoded path in existing GitHub checkpoint identities', async () => {
  const sha = 'a'.repeat(40);
  const permalink = `https://github.com/Octo/Demo/blob/${sha}/a%20b/100%25.js`;
  const saved = await registerSource({ name: '100%.js', text: 'x', permalink });
  const identity = ['github', 'octo', 'demo', sha, 'a%20b', '100%25.js'];
  expect(saved.id).toBe(await checkpointKey(JSON.stringify(identity)));
});

it('stores snapshots before practice and isolates files and revisions with identical text', async () => {
  const repo = 'https://github.com/example/demo/blob/';
  const url = (rev: string, path: string) => `${repo}${rev.repeat(40)}/${path}`;
  const add = (rev: string, path: string) =>
    registerSource({ name: 'index.js', text: 'x', permalink: url(rev, path) });
  const first = await add('a', 'src/index.js');
  expect((await add('a', 'src/index.js')).id).toBe(first.id);
  await add('a', 'test/index.js');
  await add('b', 'src/index.js');
  expect(await listSources()).toHaveLength(3);
  expect(await getSource(first.id)).toMatchObject({ text: 'x', total: 1 });
  await forgetSource(first);
  expect(await getSource(first.id)).toBeUndefined();
  expect(await listSources()).toHaveLength(2);
});
