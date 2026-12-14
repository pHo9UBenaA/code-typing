import gear from './icons/gear.svg?raw';

const storageKey = 'code-typing:practice-mode';

export function mountPracticeSettings(document, t) {
  const view = document.defaultView;
  const theme = document.getElementById('theme');
  theme.insertAdjacentHTML(
    'beforebegin',
    `<button id="settings" type="button" popovertarget="practice-settings">${gear}</button>
    <div id="practice-settings" class="anchored-panel settings-panel" popover="auto">
      <fieldset>
        <legend></legend>
        <label><input id="skip-comments" type="checkbox" autocomplete="off" autofocus /><span></span></label>
        <label><input id="skip-terminators" type="checkbox" autocomplete="off" /><span></span></label>
        <p class="settings-hint"></p>
        <p class="settings-notice" role="status"></p>
      </fieldset>
    </div>`
  );
  const button = document.getElementById('settings');
  const panel = document.getElementById('practice-settings');
  const comments = document.getElementById('skip-comments');
  const terminators = document.getElementById('skip-terminators');
  const notice = panel.querySelector('.settings-notice');
  button.title = t('Practice settings');
  button.setAttribute('aria-label', button.title);
  panel.querySelector('legend').textContent = button.title;
  comments.nextElementSibling.textContent = t('Skip comments');
  terminators.nextElementSibling.textContent = t('Skip statement semicolons');
  panel.querySelector('.settings-hint').textContent = t(
    'Applies the next time you start practice in a supported file. Semicolon skipping applies only to JavaScript and TypeScript.'
  );

  function readMode() {
    if (comments.checked) return terminators.checked ? 'both' : 'comments';
    return terminators.checked ? 'terminators' : undefined;
  }

  const settings = { readMode, onChange: undefined };
  function restore() {
    const previous = readMode();
    let saved;
    try {
      saved = view.localStorage.getItem(storageKey);
    } catch {
      return;
    }
    comments.checked = saved === 'comments' || saved === 'both';
    terminators.checked = saved === 'terminators' || saved === 'both';
    if (readMode() !== previous) settings.onChange?.();
  }

  restore();
  view.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) restore();
  });
  view.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
  panel.onchange = () => {
    const mode = readMode();
    try {
      if (mode) view.localStorage.setItem(storageKey, mode);
      else view.localStorage.removeItem(storageKey);
      notice.textContent = '';
    } catch {
      notice.textContent = t('Could not save practice settings in this browser.');
    }
    settings.onChange?.();
  };
  return settings;
}
