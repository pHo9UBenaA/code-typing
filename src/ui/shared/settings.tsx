import { modeKey, modeOptions, type Mode } from '../../practice/mode.ts';
import { languages } from '../../syntax/languages.ts';
import { SegmentSettings, type SegmentEditor } from './segment-settings.tsx';
import { IconButton } from './icon-button.tsx';
import type { Translate } from '../../i18n/locale.ts';

export type PracticeSettings = {
  readMode: () => string | undefined;
  set: (change: Partial<Mode>) => void;
  setSegmentEditor: (editor: SegmentEditor) => void;
  segmentEditor?: SegmentEditor;
  readonly saveFailed: boolean;
  restore: () => void;
  onChange?: () => void;
};

const languageNames = (feature: 'comments' | 'terminators') =>
  Object.values(languages)
    .filter((rules) => feature in rules)
    .map(({ name }) => name);
const storageKey = 'code-typing:practice-mode';
const defaultMode = modeKey({ comments: true, terminators: true });

export function practiceSettings(view: Window, redraw: () => void) {
  let mode = defaultMode;
  let saveFailed = false;
  function restore() {
    let saved;
    try {
      saved = view.localStorage.getItem(storageKey);
    } catch {
      return;
    }
    const next = saved === null ? defaultMode : modeKey(modeOptions(saved));
    if (next === mode) return;
    mode = next;
    redraw();
    settings.onChange?.();
  }
  const settings: PracticeSettings = {
    restore,
    readMode: () => mode,
    setSegmentEditor(editor) {
      settings.segmentEditor = editor;
      redraw();
    },
    get saveFailed() {
      return saveFailed;
    },
    set(change) {
      mode = modeKey({ ...modeOptions(mode), ...change });
      try {
        // Removing the key would re-enable both skips on reload.
        view.localStorage.setItem(storageKey, mode ?? '');
        saveFailed = false;
      } catch {
        saveFailed = true;
      }
      redraw();
      settings.onChange?.();
    },
  };
  view.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
  view.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) restore();
  });
  return settings;
}

export function Settings({ settings, t }: { settings: PracticeSettings; t: Translate }) {
  const { comments, terminators, enterLines, typeIndent } = modeOptions(settings.readMode());
  const title = t('Practice settings');
  return (
    <>
      <IconButton id="settings" popovertarget="practice-settings" label={title} icon="gear" />
      <div id="practice-settings" class="anchored-panel settings-panel" popover="auto">
        <fieldset>
          <legend>{title}</legend>
          <label>
            <input
              id="skip-comments"
              type="checkbox"
              autocomplete="off"
              autofocus
              checked={comments}
              onChange={(e) => settings.set({ comments: e.currentTarget.checked })}
            />
            <span>{t('Skip comments')}</span>
          </label>
          <label>
            <input
              id="skip-terminators"
              type="checkbox"
              autocomplete="off"
              checked={terminators}
              onChange={(e) => settings.set({ terminators: e.currentTarget.checked })}
            />
            <span>{t('Skip statement semicolons')}</span>
          </label>
          <label>
            <input
              id="skip-indentation"
              type="checkbox"
              autocomplete="off"
              checked={!typeIndent}
              onChange={(e) => settings.set({ typeIndent: !e.currentTarget.checked })}
            />
            <span>{t('Skip indentation')}</span>
          </label>
          <fieldset>
            <legend>{t('Lines that require Enter')}</legend>
            {(
              [
                ['code', t('Code lines only (default)')],
                ['all', t('All lines, including blank lines')],
                ['none', t('None (skip line breaks)')],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  id={`enter-${value}`}
                  type="radio"
                  name="enter-lines"
                  value={value}
                  autocomplete="off"
                  checked={enterLines === value}
                  onChange={() => settings.set({ enterLines: value })}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <p class="settings-hint">
            {t(
              'Applies the next time you start practice. Skip comments: {comments}. Skip statement semicolons: {terminators}.',
              {
                comments: languageNames('comments').join(t(', ')),
                terminators: languageNames('terminators').join(t(', ')),
              }
            )}
          </p>
          <p class="settings-notice" role="status">
            {settings.saveFailed && t('Could not save practice settings in this browser.')}
          </p>
        </fieldset>
        {settings.segmentEditor && <SegmentSettings {...settings.segmentEditor} t={t} />}
      </div>
    </>
  );
}
