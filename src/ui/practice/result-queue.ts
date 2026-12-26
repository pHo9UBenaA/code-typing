import { commitScores, type Score, type Generation } from '../../data/indexeddb-history.ts';

export type QueueState = Readonly<{ pending: readonly Score[]; saving: boolean }>;

// Only completion and manual retry request a pass. Multiple completions during
// one write share the next pass; a failed write alone never schedules another.
export function resultQueue(
  onChange: (state: QueueState) => void,
  onCommit: (committed: boolean) => Promise<void> | void,
  save = commitScores
) {
  let pending: Score[] = [];
  let saving = false;
  let requested = false;
  let epoch = 0;

  function notify() {
    onChange({ pending, saving });
  }

  async function flush(generation: Generation) {
    if (!pending.length) return;
    requested = true;
    if (saving) return notify();
    const active = epoch;
    saving = true;
    notify();
    while (active === epoch && requested && pending.length) {
      requested = false;
      const batch = pending;
      let committed;
      try {
        committed = await save(batch, generation);
      } catch {
        continue;
      }
      if (active !== epoch) return;
      pending = committed ? pending.slice(batch.length) : [];
      await onCommit(committed);
    }
    if (active !== epoch) return;
    saving = false;
    notify();
  }

  return {
    complete(score: Score, generation: Generation) {
      pending = [...pending, score];
      return flush(generation);
    },
    retry: flush,
    discard() {
      epoch++;
      pending = [];
      requested = false;
      saving = false;
      notify();
    },
  };
}
