import { expect, it } from 'vitest';
import fc from 'fast-check';
import { segmentCount } from '../../../src/practice/source.js';
import { projectSegments, splitSource } from '../../segments.js';

it('keeps both ends of a split line separate, including a trailing LF alone', () => {
  const limits = { maxPoints: 4, maxLines: 2 };
  const parts = splitSource('a\nabcde\nf\ng\n🐈🐈🐈🐈\nz', limits);
  expect(parts.map((part) => part.target)).toEqual([
    'a\n',
    'abcd',
    'e\n',
    'f\ng\n',
    '🐈🐈🐈🐈',
    '\n',
    'z',
  ]);
  expect(parts.map((part) => part.firstLine)).toEqual([1, 2, 2, 3, 5, 5, 6]);
});

it('omits only line breaks from the default target when Enter is disabled', () => {
  const options = { enterLines: 'none', maxPoints: 4 };
  const parts = splitSource('abc\nlast', options);
  expect(parts.map((part) => part.target)).toEqual(['abc', 'last']);
  expect(parts[0].display).toBe('abc\n');
});

it('counts only reachable segments without building a practice projection', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('a', '🐈', ' ', '\n', '\t', '   \n', 'z'.repeat(31))),
      fc.integer({ min: 1, max: 10 }),
      fc.integer({ min: 1, max: 4 }),
      (pieces, maxPoints, maxLines) => {
        const text = pieces.join('');
        const limits = { maxPoints, maxLines };
        const projected = projectSegments(text, [], {
          ...limits,
          enterLines: 'all',
          typeIndent: true,
        });
        expect(segmentCount(text, limits)).toBe(projected.filter((part) => part.target).length);
        const unsplit = text.split(/(?<=\n)/u);
        for (const part of projected) {
          if (part.firstLine !== part.lastLine) {
            expect(part.display).toBe(unsplit.slice(part.firstLine - 1, part.lastLine).join(''));
          }
        }
      }
    )
  );
});
