import japanese from './ja.json';

export function languageFromQuery(search) {
  const requested = new URLSearchParams(search).get('hl');
  if (!requested) return 'en';
  try {
    return new Intl.Locale(requested).language === 'ja' ? 'ja' : 'en';
  } catch {
    return 'en';
  }
}

export function translator(language) {
  return (english, values = {}) => {
    const template =
      language === 'ja' && Object.hasOwn(japanese, english) ? japanese[english] : english;
    return template.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  };
}
