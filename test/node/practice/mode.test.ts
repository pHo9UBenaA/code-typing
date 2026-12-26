import { expect, it } from 'vitest';
import { modeKey, modeLabel, modeOptions } from '../../../src/practice/mode.ts';
import { applicableMode } from '../../../src/ui/practice/options.ts';
import { translator } from '../../../src/i18n/locale.ts';

it.each([
  ['javascript', 'comments+terminators'],
  ['typescript', 'comments+terminators'],
  ['python', 'comments'],
  ['quint', 'comments'],
  [null, ''],
] as const)('keeps supported settings and stable history keys for %s', (language, supported) => {
  for (const syntax of ['', 'comments', 'terminators', 'comments+terminators']) {
    for (const enter of ['', 'skip-enter', 'enter-all']) {
      for (const indent of ['', 'type-indent']) {
        const preference = [syntax, enter, indent].filter(Boolean).join('+') || undefined;
        const allowed = syntax.split('+').filter((part) => supported.split('+').includes(part));
        const expected = [...allowed, enter, indent].filter(Boolean).join('+') || undefined;
        expect(modeKey(modeOptions(preference))).toBe(preference);
        expect(applicableMode(preference, language), preference).toBe(expected);
      }
    }
  }
});

it.each([
  ['comments+skip-enter', 'Skip comments · Skip Enter'],
  [
    'terminators+enter-all+type-indent',
    'Skip statement semicolons · Enter on every line · Type indentation',
  ],
  ['comments+terminators', 'Skip comments and statement semicolons'],
  [undefined, ''],
])('describes the settings saved with a result (%s)', (mode, expected) => {
  expect(modeLabel(mode, translator('en'))).toBe(expected);
});
