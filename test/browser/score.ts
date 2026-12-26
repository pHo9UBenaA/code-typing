import type { Score } from '../../src/data/indexeddb-history.ts';

export function score(id: string, fileKey = 'example-filter', segment = 0): Score {
  return { id, fileKey, segment, date: 1, inputs: 1, mistakes: 0, corrections: 0, elapsed: 100 };
}
