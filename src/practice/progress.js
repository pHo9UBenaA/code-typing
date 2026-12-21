export function completedSegments(records, fileKey, revision) {
  return new Set(
    records
      .filter((row) => row.fileKey === fileKey && row.revision === revision)
      .map((row) => row.segment)
  );
}

export function fileProgress(records, fileKey, segments, revision) {
  const completed = completedSegments(records, fileKey, revision);
  const done = segments.map(({ sourceIndex }) => completed.has(sourceIndex));
  return {
    completed: done.filter(Boolean).length,
    firstUnfinished: done.indexOf(false),
  };
}

export function wordsPerMinute({ inputs, corrections, elapsed }) {
  if (!elapsed) return null;
  // Backspace counts as an input and removes one previously inserted code point.
  const completedCharacters = inputs - 2 * corrections;
  return Math.round(completedCharacters / 5 / (elapsed / 60_000));
}

export function historyTotals(records) {
  const totals = { inputs: 0, mistakes: 0, corrections: 0, elapsed: 0 };
  for (const row of records) {
    for (const key of Object.keys(totals)) totals[key] += row[key];
  }
  return totals;
}
