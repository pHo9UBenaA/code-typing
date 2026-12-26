import { render } from 'preact';
import { languageFromQuery, translator, type Language, type Translate } from '../../i18n/locale.ts';
import { Settings, practiceSettings, type PracticeSettings } from './settings.tsx';
import { IconButton } from './icon-button.tsx';
import type { Metrics } from '../../practice/progress.ts';

export type Page = {
  main: HTMLElement;
  view: Window;
  language: Language;
  t: Translate;
  settings: PracticeSettings;
  pageHref: (path: string, hash?: string) => string;
  onThemeChange?: () => void;
};

export function mountPage(document: Document, search: string, title: string) {
  const language = languageFromQuery(search);
  const t = translator(language);
  document.documentElement.lang = language;
  document.title = t(title);
  const view = document.defaultView;
  const main = document.querySelector('main');
  if (!view || !main) throw new Error('Missing page context');
  const prefersDark = view.matchMedia('(prefers-color-scheme: dark)');
  const initial = new URLSearchParams(search).get('theme');
  let selected = initial === 'light' || initial === 'dark' ? initial : null;
  const settings = practiceSettings(view, drawHeader);
  function pageHref(path: string, hash = '') {
    const params = new URLSearchParams({ hl: language });
    if (selected) params.set('theme', selected);
    return `${path}?${params}${hash}`;
  }
  const page: Page = { language, t, settings, pageHref, main, view };
  function drawHeader() {
    const dark = selected ? selected === 'dark' : prefersDark.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const controls = document.querySelector('.header-controls');
    const home = document.getElementById('home-link');
    if (!controls || !home) throw new Error('Missing page header');
    home.setAttribute('href', pageHref('./index.html'));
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
          icon={dark ? 'sun' : 'moon'}
        />
      </>,
      controls
    );
  }
  prefersDark.onchange = drawHeader;
  settings.restore();
  drawHeader();
  return page;
}

export function describe(record: Metrics, t: Translate) {
  return t('Inputs: {inputs} · Mistakes: {mistakes} · Corrections: {corrections} · {seconds} s', {
    ...record,
    seconds: (record.elapsed / 1000).toFixed(1),
  });
}
