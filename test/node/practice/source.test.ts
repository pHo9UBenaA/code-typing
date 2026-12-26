import { expect, it } from 'vitest';
import fc from 'fast-check';
import { splitSource } from '../../segments.ts';
import { checkpointKey, validLimits, defaultLimits } from '../../../src/practice/source.ts';

it('requires two positive safe integer limits', () => {
  expect(validLimits(null)).toBe(false);
  for (const key of ['maxLines', 'maxPoints']) {
    for (const value of [undefined, '3', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      const limits = { ...defaultLimits, [key]: value };
      expect(validLimits(limits)).toBe(false);
      if (value !== undefined)
        expect(() => splitSource('', limits)).toThrow('Invalid segment limits.');
    }
    expect(validLimits({ ...defaultLimits, [key]: Number.MAX_SAFE_INTEGER })).toBe(true);
  }
});

it('groups whole lines and retains the final LF', () => {
  for (const [count, expected] of [
    [20, 1],
    [21, 2],
    [10000, 500],
  ] as const) {
    expect(splitSource('x\n'.repeat(count))).toHaveLength(expected);
  }
  expect(splitSource('x'.repeat(998) + '\ny\n').map((x) => x.target.length)).toEqual([999, 2]);
});

it('requires one Enter between code lines but none for intervening blank lines, even across segments', () => {
  const text = 'a\n'.repeat(20) + '\n  \t\n  b';
  expect(splitSource(text)).toMatchObject([
    { target: 'a\n'.repeat(20) },
    { target: 'b', display: '\n  \t\n  b' },
  ]);
  expect(splitSource('\n \t\n').every((segment) => !segment.target)).toBe(true);
});

it('fills the character limit without emitting an empty line or segment', () => {
  expect(splitSource('')).toEqual([]);
  const text = 'a\n' + 'z'.repeat(998);
  expect(splitSource(text).map((segment) => segment.target)).toEqual([text]);
  expect(splitSource('x'.repeat(1000))[0]?.lastLine).toBe(1);
});

it('counts non-BMP characters once and skips only original indentation', () => {
  expect(splitSource(' '.repeat(999) + '🐈 x\n')).toMatchObject([
    { target: '🐈' },
    { target: ' x\n', firstLine: 1 },
  ]);
  expect(splitSource(' '.repeat(1001)).every((x) => !x.target)).toBe(true);
});

// Even parity covers every triple of four binary options. The six balanced rows
// alone cover every pair, including both values of either split limit.
const combinations = ['0011', '0101', '0110', '1001', '1010', '1100'];
if (process.env.EXTENDED_TESTS === '1') combinations.push('0000', '1111');

it.each(combinations)(
  'preserves typing targets across splits (indent, blanks, lines, points: %s)',
  (bits) => {
    const typeIndent = bits[0] === '1';
    const allLines = bits[1] === '1';
    const shortLines = bits[2] === '1';
    const shortPoints = bits[3] === '1';
    const text = '  🐈 x\n \t\n\tend';
    const options = { typeIndent, enterLines: allLines ? 'all' : 'code' } as const;
    const parts = splitSource(text, {
      ...options,
      maxLines: shortLines ? 1 : 20,
      maxPoints: shortPoints ? 2 : 100,
    });
    const target = parts.map((part) => part.target).join('');
    expect(target).toBe(splitSource(text, options)[0]?.target);
    expect(target).toBe(
      `${typeIndent ? '  ' : ''}🐈 x\n${allLines ? '\n' : ''}${typeIndent ? '\t' : ''}end`
    );
    expect(parts).toHaveLength(shortPoints ? 7 : shortLines ? 3 : 1);
  }
);

it('partitions arbitrary source without losing display or target characters', () => {
  const chunk = fc.constantFrom('  ', '\t', '\n', '🐈', 'x', 'z'.repeat(999));
  fc.assert(
    fc.property(
      fc.array(chunk, { maxLength: 60 }),
      fc.integer({ min: 1, max: 24 }),
      fc.integer({ min: 8, max: 1200 }),
      (chunks, maxLines, maxPoints) => {
        const text = chunks.join('');
        const parts = splitSource(text, { maxLines, maxPoints });
        expect(parts.map((p) => p.display).join('')).toBe(text);
        expect(parts.map((p) => p.target).join('')).toBe(
          text.replace(/^[ \t]*\n/gm, '').replace(/^[ \t]+/gm, '')
        );
        for (const part of parts) {
          expect(part.lastLine - part.firstLine + 1).toBeLessThanOrEqual(maxLines);
          expect(Array.from(part.display).length).toBeLessThanOrEqual(maxPoints);
        }
      }
    )
  );
});

it('uses a versioned content key independent of the filename', async () => {
  expect(await checkpointKey('abc')).toBe(
    'v3:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});
