type Source = Readonly<{ id: string; revision?: string }>;
type Completion = Readonly<{ fileKey?: string; revision?: string; segment?: number }>;
export type Metrics = Readonly<{
  inputs: number;
  mistakes: number;
  corrections: number;
  elapsed: number;
}>;

export function countsTowardProgress(record: Completion, source: Source) {
  return record.fileKey === source.id && record.revision === source.revision;
}

export function fileProgress(
  records: readonly Completion[],
  source: Source,
  segments: readonly { sourceIndex: number }[]
) {
  const completed = new Set(
    records.filter((row) => countsTowardProgress(row, source)).map((row) => row.segment)
  );
  const done = segments.map(({ sourceIndex }) => completed.has(sourceIndex));
  return {
    completed: done.filter(Boolean).length,
    firstUnfinished: done.indexOf(false),
  };
}

export function wordsPerMinute({ inputs, corrections, elapsed }: Omit<Metrics, 'mistakes'>) {
  if (!elapsed) return null;
  // Backspace counts as an input and removes one previously inserted code point.
  const completedCharacters = inputs - 2 * corrections;
  return Math.round(completedCharacters / 5 / (elapsed / 60_000));
}

export function historyTotals(records: readonly Metrics[]) {
  const totals = { inputs: 0, mistakes: 0, corrections: 0, elapsed: 0 };
  for (const row of records) {
    totals.inputs += row.inputs;
    totals.mistakes += row.mistakes;
    totals.corrections += row.corrections;
    totals.elapsed += row.elapsed;
  }
  return totals;
}
