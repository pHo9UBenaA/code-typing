import { useState } from 'preact/hooks';
import { defaultLimits, validLimits } from '../../practice/source.js';
import { segmentCount } from '../../data/library.js';

const storageKey = 'code-typing:import-limits';
export function importLimits(view) {
  try {
    const saved = JSON.parse(view.localStorage.getItem(storageKey));
    if (validLimits(saved)) return saved;
  } catch {
    // Practice remains available when browser storage is unavailable.
  }
  return defaultLimits;
}
export function saveImportLimits(view, limits) {
  view.localStorage.setItem(storageKey, JSON.stringify(limits));
}

export function SegmentSettings({ source, limits, onSave, onReset, hasProgress, t }) {
  const [draft, setDraft] = useState(limits);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const valid = validLimits(draft);
  const changed = draft.maxLines !== limits.maxLines || draft.maxPoints !== limits.maxPoints;
  function submit(event) {
    event.preventDefault();
    if (!changed || !valid) return;
    void save(() => onSave(draft), hasProgress?.());
  }
  async function save(action, confirmReset) {
    if (saving) return;
    if (confirmReset && !confirm(t('Reset progress for this lesson? Previous scores are kept.')))
      return;
    setSaving(true);
    try {
      await action();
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
        {[
          ['maxLines', t('Maximum lines')],
          ['maxPoints', t('Maximum characters')],
        ].map(([key, label]) => (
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
                setDraft({ ...draft, [key]: e.currentTarget.valueAsNumber });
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
        <button disabled={!valid || !changed || saving}>{t('Save segment size')}</button>
        {onReset && !changed && (
          <button type="button" onClick={() => save(onReset, true)}>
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
