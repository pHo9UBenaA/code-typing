import { languageFromQuery, translator } from '../i18n/locale.js';
import { mountPracticeSettings } from './practice-settings.js';

import moon from './icons/moon.svg?raw';
import sun from './icons/sun.svg?raw';

export function configurePage(document, search, title) {
  const query = new URLSearchParams(search);
  const language = languageFromQuery(search);
  const t = translator(language);
  document.documentElement.lang = language;
  document.title = t(title);
  for (const label of document.querySelectorAll('[data-i18n]')) {
    label.textContent = t(label.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-i18n-label]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nLabel));
  }
  const theme = document.getElementById('theme');
  const initial = query.get('theme');
  let selected = ['light', 'dark'].includes(initial) ? initial : null;
  const prefersDark = document.defaultView.matchMedia('(prefers-color-scheme: dark)');
  function pageHref(path, hash = '') {
    const params = new URLSearchParams({ hl: language });
    if (selected) params.set('theme', selected);
    return `${path}?${params}${hash}`;
  }
  function applyTheme() {
    const mode = selected ?? (prefersDark.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = mode;
    const dark = mode === 'dark';
    theme.innerHTML = dark ? sun : moon;
    theme.title = t(dark ? 'Switch to light mode' : 'Switch to dark mode');
    theme.setAttribute('aria-label', theme.title);
    for (const link of document.querySelectorAll('a[data-page-link]')) {
      const path = link.getAttribute('href').split(/[?#]/)[0];
      link.setAttribute('href', pageHref(path, link.hash));
    }
  }
  theme.onclick = () => {
    selected = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
  };
  prefersDark.onchange = applyTheme;
  applyTheme();
  const settings = mountPracticeSettings(document, t);
  return { language, t, pageHref, settings };
}

export function segmentOptions(document, segments, t) {
  const options = document.createDocumentFragment();
  for (const [index, { lines }] of segments.entries()) {
    const option = document.createElement('option');
    option.textContent = t('{part}/{total} · lines {first}–{last}', {
      part: index + 1,
      total: segments.length,
      first: lines[0].number,
      last: lines.at(-1).number,
    });
    options.append(option);
  }
  return options;
}

export function describe(record, t) {
  return t('Inputs: {inputs} · Mistakes: {mistakes} · Corrections: {corrections} · {seconds} s', {
    ...record,
    seconds: (record.elapsed / 1000).toFixed(1),
  });
}
