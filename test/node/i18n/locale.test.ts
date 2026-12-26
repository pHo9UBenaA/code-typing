import { expect, it } from 'vitest';
import fc from 'fast-check';
import { languageFromQuery, translator } from '../../../src/i18n/locale.ts';
import japanese from '../../../src/i18n/ja.json';
import { globSync, readFileSync } from 'node:fs';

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

it('covers literal UI labels and source errors and preserves each interpolation field', () => {
  const modules = globSync('src/**/*.{js,jsx,ts,tsx}')
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const labels = [...modules.matchAll(/\b(?:t|new SourceError)\(\s*'([^']+)'/g)].map(
    (match) => match[1] ?? ''
  );
  expect(labels).toContain('Add a lesson');
  expect(labels).toContain('This file is empty.');
  const translations = new Map(Object.entries(japanese));
  for (const label of labels) expect(translations.get(label), label).toBeTruthy();
  for (const label of Object.keys(japanese)) expect(modules.includes(label), label).toBe(true);
  const fields = (text: string) => text.match(/\{\w+\}/g)?.toSorted() ?? [];
  for (const [english, translation] of Object.entries(japanese)) {
    expect(fields(translation)).toEqual(fields(english));
  }
  expect(translator('ja')('Unknown label')).toBe('Unknown label');
});
