import { defineConfig } from 'oxlint';
import { REACT_DOCTOR_PROJECT_RULES, REACT_DOCTOR_RULES } from 'oxlint-plugin-react-doctor/core';

const capabilities = ['preact', 'pure-preact', 'i18n'];
// The registry groups shared JSX and Hooks checks under React. Standalone
// Oxlint can run those visitors without telling the plugin we use React DOM.
const sharedChecks = new Set([...capabilities, 'react', 'target-blank-needs-explicit-protection']);
const projectOnly = new Set(REACT_DOCTOR_PROJECT_RULES.map(({ id }) => id));
const incompatible = new Set([
  // Native DOM names, IDL properties and the automatic Preact JSX runtime.
  'react-in-jsx-scope',
  'no-unknown-property',
  'no-indeterminate-attribute',
  'label-has-associated-control',
  'only-export-components',
  // The standalone visitor cannot resolve SectionHeading's forwarded id.
  'anchor-target-exists',
  // These flag native DOM listeners and ordinary props regardless of memoization.
  'jsx-no-new-function-as-prop',
  'jsx-no-new-object-as-prop',
  'jsx-no-new-array-as-prop',
  'jsx-no-jsx-as-prop',
  // Blanket style restrictions conflict with local component and collection conventions.
  'jsx-max-depth',
  'jsx-handler-names',
  'jsx-props-no-spreading',
  'js-combine-iterations',
  'js-set-map-lookups',
]);

const rules: Record<string, 'error'> = {};
for (const { id, key, rule } of REACT_DOCTOR_RULES) {
  if (rule.isScanRule || projectOnly.has(id) || rule.recommendation?.startsWith('Retired:'))
    continue;
  if (rule.requires?.some((name) => !sharedChecks.has(name))) continue;
  if (rule.disabledWhen?.some((name) => capabilities.includes(name))) continue;
  if (/^(ink|jotai|motion|redux|server)-/.test(id) || incompatible.has(id)) continue;
  rules[key] = 'error';
}

export default defineConfig({
  jsPlugins: [{ name: 'react-doctor', specifier: 'oxlint-plugin-react-doctor' }],
  settings: { 'react-doctor': { capabilities } },
  rules,
});
