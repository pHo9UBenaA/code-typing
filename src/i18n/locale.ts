import japanese from './ja.json';

export type Language = 'en' | 'ja';
export type Translate = (
  english: string,
  values?: Readonly<Record<string, string | number>>
) => string;

export function languageFromQuery(search: string): Language {
  const requested = new URLSearchParams(search).get('hl');
  if (!requested) return 'en';
  try {
    return new Intl.Locale(requested).language === 'ja' ? 'ja' : 'en';
  } catch {
    return 'en';
  }
}

const translations: Readonly<Record<string, string>> = japanese;

export function translator(language: Language): Translate {
  return (english, values = {}) => {
    const template =
      language === 'ja' && Object.hasOwn(translations, english)
        ? (translations[english] ?? english)
        : english;
    return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]));
  };
}
