import { SourceError } from '../practice/source.js';
import { createGitHubImporter, RateLimitError } from '../data/github.js';
import { readSource } from '../data/local-file.js';

export function bindSourcePicker(document, { language, t }, register) {
  const el = (id) => document.getElementById(id);
  const picker = el('source');
  const openGitHub = createGitHubImporter();
  async function select(load) {
    if (picker.disabled) return;
    picker.disabled = el('github-controls').disabled = true;
    picker.value = '';
    el('notice').textContent = '';
    el('github-directory').hidden = true;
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
      picker.disabled = el('github-controls').disabled = false;
    }
  }
  picker.onchange = () => {
    const file = picker.files[0];
    if (file)
      return select(async () => register({ name: file.name, text: await readSource(file) }));
  };
  function browse(url) {
    return select(async () => {
      el('notice').textContent = t('Loading from GitHub…');
      const source = await openGitHub(url);
      el('github-url').value = source.permalink;
      if (source.type === 'file') return register(source);
      const options = source.entries.map((entry) => {
        const option = document.createElement('option');
        option.value = entry.url;
        option.textContent = entry.name;
        return option;
      });
      el('github-entries').replaceChildren(...options);
      el('github-directory').hidden = !options.length;
      el('notice').textContent = options.length
        ? ''
        : t('No selectable entries in this directory.');
    });
  }
  el('github-form').onsubmit = (event) => {
    event.preventDefault();
    return browse(el('github-url').value);
  };
  el('github-select').onclick = () => browse(el('github-entries').value);
}
