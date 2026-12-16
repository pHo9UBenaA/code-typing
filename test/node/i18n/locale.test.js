import { expect, it } from 'vitest';
import fc from 'fast-check';
import { languageFromQuery, translator } from '../../../src/i18n/locale.js';
import japanese from '../../../src/i18n/ja.json';
import { readFileSync } from 'node:fs';

it.each([
  ['', 'en'],
  ['?other=ja', 'en'],
  ['?hl=', 'en'],
  ['?hl=ja', 'ja'],
  ['?hl=JA-jp', 'ja'],
  ['?hl=en-GB', 'en'],
  ['?hl=fr', 'en'],
  ['?hl=ja--bad', 'en'],
])('resolves %s to %s', (search, expected) => expect(languageFromQuery(search)).toBe(expected));

it('never treats an arbitrary query value as a module or locale name', () => {
  fc.assert(
    fc.property(fc.string(), (raw) => {
      expect(['en', 'ja']).toContain(
        languageFromQuery(new URLSearchParams({ hl: raw }).toString())
      );
    })
  );
});

it('translates every static label and preserves each interpolation field', () => {
  const html = ['index.html', 'lessons.html', 'lesson.html']
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  for (const [, label] of html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) {
    expect(japanese[label], label).toBeTruthy();
  }
  const fields = (text) => text.match(/\{\w+\}/g)?.toSorted() ?? [];
  for (const [english, translation] of Object.entries(japanese)) {
    expect(fields(translation)).toEqual(fields(english));
  }
  expect(translator('ja')('Unknown label')).toBe('Unknown label');
});
