export function localizePage(document, language, t) {
  document.documentElement.lang = language;
  document.title = t('Code Typing · Local practice');
  for (const label of document.querySelectorAll('[data-i18n]')) {
    label.textContent = t(label.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-i18n-label]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nLabel));
  }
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
