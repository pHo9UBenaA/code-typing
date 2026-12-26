import { useState } from 'preact/hooks';
import { defaultLimits, validLimits, segmentCount, type Limits } from '../../practice/source.ts';
import { ConfirmationRequired } from '../../data/library.ts';
import type { Translate } from '../../i18n/locale.ts';

export type SegmentEditor = Readonly<{
  source?: { text: string; total: number };
  limits: Limits;
  onSave: (limits: Limits, confirmed: boolean) => void | Promise<void>;
  onReset?: () => Promise<void>;
  hasProgress?: () => boolean | undefined;
  hasInput?: () => boolean;
}>;

export const importLimitsKey = 'code-typing:import-limits';
export function importLimits(view: Window): Limits {
  try {
    const saved: unknown = JSON.parse(view.localStorage.getItem(importLimitsKey) ?? 'null');
    if (validLimits(saved)) return { maxLines: saved.maxLines, maxPoints: saved.maxPoints };
  } catch {
    // Practice remains available when browser storage is unavailable.
  }
  return defaultLimits;
}
export function saveImportLimits(view: Window, limits: Limits) {
  view.localStorage.setItem(importLimitsKey, JSON.stringify(limits));
}

export function SegmentSettings({
  source,
  limits,
  onSave,
  onReset,
  hasProgress,
  hasInput,
  t,
}: SegmentEditor & { t: Translate }) {
  const [edits, setEdits] = useState<Limits | null>(null);
  const draft = edits ?? limits;
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const valid = validLimits(draft);
  const changed = draft.maxLines !== limits.maxLines || draft.maxPoints !== limits.maxPoints;
  function submit(event: Event) {
    event.preventDefault();
    if (!changed || !valid) return;
    void save((confirmed) => onSave(draft, confirmed), hasProgress?.());
  }
  async function save(
    action: (confirmed: boolean) => void | Promise<void>,
    confirmReset?: boolean
  ) {
    if (saving) return;
    const partial = hasInput?.();
    const ask = () =>
      confirm(
        partial
          ? t('Discard the current attempt and reset progress? Previous scores are kept.')
          : t('Reset progress for this lesson? Previous scores are kept.')
      );
    const confirmed = Boolean(confirmReset || partial);
    if (confirmed && !ask()) return;
    setSaving(true);
    try {
      try {
        await action(confirmed);
      } catch (error) {
        if (!(error instanceof ConfirmationRequired)) throw error;
        if (!ask()) return;
        await action(true);
      }
      setEdits(null);
      setNotice(t('Saved in this browser.'));
    } catch {
      setNotice(t('Could not save practice settings in this browser.'));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form class="segment-settings" onSubmit={submit}>
      <fieldset disabled={saving}>
        <legend>
          {t(source ? 'Segment size for this lesson' : 'Segment size for new lessons')}
        </legend>
        {(
          [
            ['maxLines', t('Maximum lines')],
            ['maxPoints', t('Maximum characters')],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={Number.isFinite(draft[key]) ? draft[key] : ''}
              onInput={(e) => {
                setNotice('');
                setEdits({ ...draft, [key]: e.currentTarget.valueAsNumber });
              }}
            />
          </label>
        ))}
        {source && valid && (
          <p>
            {t('Segments in lesson: {count}', {
              count: changed ? segmentCount(source.text, draft) : source.total,
            })}
          </p>
        )}
        {source && changed && valid && (
          <p class="settings-hint">
            {t('Saving resets progress for this lesson. Previous scores are kept.')}
          </p>
        )}
        <button type="submit" disabled={!valid || !changed || saving}>
          {t('Save segment size')}
        </button>
        {onReset && !changed && (
          <button
            type="button"
            onClick={() => {
              void save(onReset, true);
            }}
          >
            {t('Reset lesson progress')}
          </button>
        )}
        <p role="status" class="settings-notice">
          {notice}
        </p>
      </fieldset>
    </form>
  );
}
