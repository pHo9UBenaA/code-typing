import fc from 'fast-check';
import { expect, it } from 'vitest';
import { fileProgress, historyTotals, wordsPerMinute } from '../../../src/practice/progress.ts';

it('measures completed text, not extra keystrokes, in five-character words', () => {
  expect(wordsPerMinute({ inputs: 17, corrections: 1, elapsed: 30_000 })).toBe(6);
  expect(wordsPerMinute({ inputs: 1, corrections: 0, elapsed: 0 })).toBeNull();
});

it('shares completions across modes without counting hidden or previous segments', () => {
  fc.assert(
    fc.property(fc.array(fc.boolean()), fc.array(fc.nat(30)), (visible, attempts) => {
      const segments = visible.flatMap((show, sourceIndex) => (show ? [{ sourceIndex }] : []));
      const current = attempts.map((segment) => ({
        fileKey: 'a',
        revision: 'new',
        mode: 'comments',
        segment,
      }));
      const records = [...current, { fileKey: 'a', revision: 'old', segment: 0 }];
      const done = segments.map(({ sourceIndex }) => attempts.includes(sourceIndex));
      const source = { id: 'a', revision: 'new' };
      const progress = fileProgress(records, source, segments);
      expect(progress).toEqual({
        completed: done.filter(Boolean).length,
        firstUnfinished: done.indexOf(false),
      });
      const replayed = [...records.toReversed(), ...records];
      expect(fileProgress(replayed, source, segments)).toEqual(progress);
    }),
    { numRuns: process.env.EXTENDED_TESTS === '1' ? 1000 : 100 }
  );
});

it('counts repeats in history but only once toward the matching file', () => {
  const row = Object.freeze({
    fileKey: 'a',
    segment: 0,
    inputs: 4,
    mistakes: 1,
    corrections: 1,
    elapsed: 200,
  });
  const records = Object.freeze([row, row, { ...row, fileKey: 'other', segment: 1 }]);
  expect(fileProgress(records, { id: 'a' }, [{ sourceIndex: 0 }, { sourceIndex: 1 }])).toEqual({
    completed: 1,
    firstUnfinished: 1,
  });
  expect(historyTotals(records)).toEqual({ inputs: 12, mistakes: 3, corrections: 3, elapsed: 600 });
});
