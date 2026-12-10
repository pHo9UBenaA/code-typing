export function fileProgress(records, fileKey, segments) {
  const completed = new Set(
    records.filter((row) => row.fileKey === fileKey).map((row) => row.segment)
  );
  return {
    completed: completed.size,
    firstUnfinished: segments.findIndex((_, i) => !completed.has(i)),
  };
}

export function historyTotals(records) {
  const totals = { inputs: 0, mistakes: 0, corrections: 0, elapsed: 0 };
  for (const row of records) {
    for (const key of Object.keys(totals)) totals[key] += row[key];
  }
  return totals;
}
