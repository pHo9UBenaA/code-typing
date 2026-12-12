import { SourceError } from '../practice/source.js';
import { createGitHubImporter, RateLimitError } from '../data/github.js';
import { readSource } from '../data/local-file.js';

export function bindSourcePicker(document, { language, t }, register) {
  const el = (id) => document.getElementById(id);
  const picker = el('source');
  const openGitHub = createGitHubImporter();
  const controls = el('github-controls');
  async function select(load) {
    if (picker.disabled) return;
    const previousFocus = document.activeElement;
    picker.disabled = controls.disabled = true;
    picker.value = '';
    el('notice').textContent = '';
    try {
      await load();
    } catch (error) {
      el('notice').textContent = t(
        error instanceof SourceError ? error.message : 'Could not open this file.',
        error instanceof RateLimitError
          ? { time: new Date(error.retryAt).toLocaleString(language) }
          : {}
      );
    } finally {
      picker.disabled = controls.disabled = false;
      if (controls.contains(previousFocus) && document.activeElement === document.body) {
        const target = previousFocus.closest('[hidden]') ? el('github-open') : previousFocus;
        target.focus({ preventScroll: true });
      }
    }
  }
  picker.onchange = () => {
    const file = picker.files[0];
    if (file)
      return select(async () => register({ name: file.name, text: await readSource(file) }));
  };
  function browse(url, button) {
    return select(async () => {
      controls.setAttribute('aria-busy', 'true');
      const indicator = setTimeout(() => button.setAttribute('aria-label', t('Loading…')), 700);
      try {
        await openSource(url);
      } finally {
        clearTimeout(indicator);
        button.removeAttribute('aria-label');
        controls.removeAttribute('aria-busy');
      }
    });
  }
  async function openSource(url) {
    const source = await openGitHub(url);
    el('github-url').value = source.permalink;
    if (source.type === 'file') {
      await register(source);
      el('github-directory').hidden = true;
      return;
    }
    const options = source.entries.map((entry) => {
      const option = document.createElement('option');
      option.value = entry.url;
      option.textContent = entry.name;
      return option;
    });
    el('github-entries').replaceChildren(...options);
    el('github-directory').hidden = !options.length;
    el('notice').textContent = options.length ? '' : t('No selectable entries in this directory.');
  }
  el('github-url').oninput = () => {
    el('github-directory').hidden = true;
  };
  el('github-form').onsubmit = (event) => {
    event.preventDefault();
    return browse(el('github-url').value, el('github-open'));
  };
  el('github-select').onclick = () => browse(el('github-entries').value, el('github-select'));
}
