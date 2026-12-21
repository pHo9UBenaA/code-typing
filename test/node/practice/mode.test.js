import { expect, it } from 'vitest';
import { modeLabel } from '../../../src/practice/mode.js';
import { translator } from '../../../src/i18n/locale.js';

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
