import { expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { isUtf8 } from 'node:buffer';
import { readSource } from '../../../src/data/local-file.ts';

it('checks size before reading, including the exact limit', async () => {
  const text = 'a'.repeat(1024 * 1024);
  await expect(readSource(new Blob([text]))).resolves.toBe(text);
  const arrayBuffer = vi.fn<Blob['arrayBuffer']>();
  await expect(readSource({ size: text.length + 1, arrayBuffer })).rejects.toThrow('1 MiB');
  expect(arrayBuffer).not.toHaveBeenCalled();
});

it('rejects malformed bytes but preserves an encoded replacement character', async () => {
  await expect(readSource(new Blob([Uint8Array.of(255)]))).rejects.toThrow('UTF-8');
  await expect(readSource(new Blob(['�\r\n\t\r']))).resolves.toBe('�\n\t\n');
  await expect(readSource(new Blob([]))).rejects.toThrow('empty');
  await expect(readSource(new Blob(['a\u0085b']))).rejects.toThrow('control');
});

it('fuzzes the byte boundary: accepted input round-trips after normalization', async () => {
  await fc.assert(
    fc.asyncProperty(fc.uint8Array(), async (bytes) => {
      const blob = new Blob([bytes]);
      const text = (await blob.text()).replace(/\r\n?/g, '\n');
      if (
        !text ||
        !isUtf8(bytes) ||
        Array.from(text).some((c) => /\p{Cc}/u.test(c) && !['\t', '\n'].includes(c))
      ) {
        await expect(readSource(blob)).rejects.toThrow();
      } else await expect(readSource(blob)).resolves.toBe(text);
    }),
    { numRuns: process.env.EXTENDED_TESTS === '1' ? 2000 : 100 }
  );
});
