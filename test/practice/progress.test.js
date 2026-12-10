import { expect, it } from 'vitest';
import { fileProgress, historyTotals } from '../../src/practice/progress.js';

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
  expect(fileProgress(records, 'a', ['first', 'next'])).toEqual({
    completed: 1,
    firstUnfinished: 1,
  });
  expect(historyTotals(records)).toEqual({ inputs: 12, mistakes: 3, corrections: 3, elapsed: 600 });
});
