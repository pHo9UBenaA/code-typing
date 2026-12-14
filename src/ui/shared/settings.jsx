import gear from '../icons/gear.svg?raw';

const storageKey = 'code-typing:practice-mode';

export function practiceSettings(view, redraw) {
  let mode;
  let saveFailed = false;
  function restore() {
    let saved;
    try {
      saved = view.localStorage.getItem(storageKey);
    } catch {
      return;
    }
    const next = ['both', 'comments', 'terminators'].includes(saved) ? saved : undefined;
    if (next === mode) return;
    mode = next;
    redraw();
    settings.onChange?.();
  }
  const settings = {
    readMode: () => mode,
    get saveFailed() {
      return saveFailed;
    },
    set(comments, terminators) {
      mode = comments
        ? terminators
          ? 'both'
          : 'comments'
        : terminators
          ? 'terminators'
          : undefined;
      try {
        if (mode) view.localStorage.setItem(storageKey, mode);
        else view.localStorage.removeItem(storageKey);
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
  return Object.assign(settings, { restore });
}

export function Settings({ settings, t }) {
  const mode = settings.readMode();
  const comments = mode === 'both' || mode === 'comments';
  const terminators = mode === 'both' || mode === 'terminators';
  const title = t('Practice settings');
  return (
    <>
      <button
        id="settings"
        type="button"
        popovertarget="practice-settings"
        title={title}
        aria-label={title}
        dangerouslySetInnerHTML={{ __html: gear }}
      />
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
              onChange={(e) => settings.set(e.currentTarget.checked, terminators)}
            />
            <span>{t('Skip comments')}</span>
          </label>
          <label>
            <input
              id="skip-terminators"
              type="checkbox"
              autocomplete="off"
              checked={terminators}
              onChange={(e) => settings.set(comments, e.currentTarget.checked)}
            />
            <span>{t('Skip statement semicolons')}</span>
          </label>
          <p class="settings-hint">
            {t(
              'Applies the next time you start practice in a supported file. Semicolon skipping applies only to JavaScript and TypeScript.'
            )}
          </p>
          <p class="settings-notice" role="status">
            {settings.saveFailed && t('Could not save practice settings in this browser.')}
          </p>
        </fieldset>
      </div>
    </>
  );
}
