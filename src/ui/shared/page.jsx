import { render } from 'preact';
import { languageFromQuery, translator } from '../../i18n/locale.js';
import { Settings, practiceSettings } from './settings.jsx';
import { IconButton } from './icon-button.jsx';
import moon from '../icons/moon.svg?raw';
import sun from '../icons/sun.svg?raw';

export function mountPage(document, search, title) {
  const language = languageFromQuery(search);
  const t = translator(language);
  document.documentElement.lang = language;
  document.title = t(title);
  const view = document.defaultView;
  const prefersDark = view.matchMedia('(prefers-color-scheme: dark)');
  const initial = new URLSearchParams(search).get('theme');
  let selected = ['light', 'dark'].includes(initial) ? initial : null;
  const settings = practiceSettings(view, drawHeader);
  function pageHref(path, hash = '') {
    const params = new URLSearchParams({ hl: language });
    if (selected) params.set('theme', selected);
    return `${path}?${params}${hash}`;
  }
  const page = { language, t, settings, pageHref };
  function drawHeader() {
    const dark = selected ? selected === 'dark' : prefersDark.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.getElementById('home-link').setAttribute('href', pageHref('./index.html'));
    const label = t(dark ? 'Switch to light mode' : 'Switch to dark mode');
    render(
      <>
        <Settings settings={settings} t={t} />
        <IconButton
          id="theme"
          label={label}
          onClick={() => {
            selected = dark ? 'light' : 'dark';
            drawHeader();
            page.onThemeChange?.();
          }}
          // oxlint-disable-next-line react-doctor/no-danger -- Both icons are static SVG imports bundled at build time.
          dangerouslySetInnerHTML={{ __html: dark ? sun : moon }}
        />
      </>,
      document.querySelector('.header-controls')
    );
  }
  prefersDark.onchange = drawHeader;
  settings.restore();
  drawHeader();
  return page;
}

export function describe(record, t) {
  return t('Inputs: {inputs} · Mistakes: {mistakes} · Corrections: {corrections} · {seconds} s', {
    ...record,
    seconds: (record.elapsed / 1000).toFixed(1),
  });
}
