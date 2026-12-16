import { expect, it } from 'vitest';
import { fileProgress, historyTotals, wordsPerMinute } from '../../../src/practice/progress.js';

it('measures completed text, not extra keystrokes, in five-character words', () => {
  expect(wordsPerMinute({ inputs: 17, corrections: 1, elapsed: 30_000 })).toBe(6);
  expect(wordsPerMinute({ inputs: 1, corrections: 0, elapsed: 0 })).toBeNull();
});

it('only counts results from the current split and practice mode', () => {
  const base = { fileKey: 'a', segment: 0 };
  const records = [
    base,
    { ...base, revision: 'old' },
    { ...base, revision: 'new', mode: 'comments' },
    { ...base, revision: 'new', segment: 1 },
  ];
  expect(fileProgress(records, 'a', ['first', 'second'], 'new')).toEqual({
    completed: 1,
    firstUnfinished: 0,
  });
  expect(fileProgress(records, 'a', ['first', 'second'], 'new', 'comments')).toEqual({
    completed: 1,
    firstUnfinished: 1,
  });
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
  expect(fileProgress(records, 'a', ['first', 'next'])).toEqual({
    completed: 1,
    firstUnfinished: 1,
  });
  expect(historyTotals(records)).toEqual({ inputs: 12, mistakes: 3, corrections: 3, elapsed: 600 });
});
