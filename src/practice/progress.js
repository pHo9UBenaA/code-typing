export function countsTowardProgress(record, source) {
  return record.fileKey === source.id && record.revision === source.revision;
}

export function fileProgress(records, source, segments) {
  const completed = new Set(
    records.filter((row) => countsTowardProgress(row, source)).map((row) => row.segment)
  );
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
