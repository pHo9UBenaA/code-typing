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
  options: { typeAware: true, typeCheck: true, respectEslintDisableDirectives: false },
  plugins: ['typescript', 'unicorn', 'oxc', 'import', 'promise'],
  jsPlugins: [{ name: 'react-doctor', specifier: 'oxlint-plugin-react-doctor' }],
  settings: { 'react-doctor': { capabilities } },
  rules: {
    ...rules,
    eqeqeq: 'error',
    'array-callback-return': 'error',
    'no-empty': 'error',
    'no-sequences': 'error',
    'no-unexpected-multiline': 'error',
    'no-case-declarations': 'error',
    'no-constructor-return': 'error',
    'no-fallthrough': 'error',
    'no-new-wrappers': 'error',
    'no-object-constructor': 'error',
    'no-redeclare': 'error',
    'no-loop-func': 'error',
    'no-array-constructor': 'error',
    'no-useless-concat': 'error',
    'no-useless-constructor': 'error',
    'no-implied-eval': 'error',
    'no-extra-bind': 'error',
    'no-useless-computed-key': 'error',
    'no-unreachable-loop': 'error',
    'no-useless-assignment': 'error',
    'no-var': 'error',
    'prefer-const': 'error',
    'no-param-reassign': 'error',
    'no-unneeded-ternary': 'error',
    'no-useless-return': 'error',
    'no-self-compare': 'error',
    'no-return-assign': 'error',
    'no-throw-literal': 'error',
    'no-extend-native': 'error',
    'no-new-func': 'error',
    'no-script-url': 'error',
    'no-proto': 'error',
    'no-prototype-builtins': 'error',
    'import/no-duplicates': 'error',
    'import/no-cycle': 'error',
    'import/no-self-import': 'error',
    'promise/no-multiple-resolved': 'error',
    'promise/no-return-in-finally': 'error',
    'unicorn/no-array-fill-with-reference-type': 'error',
    'unicorn/no-accessor-recursion': 'error',
    'unicorn/no-document-cookie': 'error',
    'unicorn/no-new-buffer': 'error',
    'unicorn/no-array-for-each': 'error',
    'unicorn/prefer-node-protocol': 'error',
    'unicorn/prefer-code-point': 'error',
    'oxc/no-accumulating-spread': 'error',
    'oxc/no-const-enum': 'error',
    'typescript/no-empty-object-type': 'error',
    'typescript/no-import-type-side-effects': 'error',
    'typescript/no-unnecessary-type-arguments': 'error',
    'typescript/no-unnecessary-type-constraint': 'error',
    'typescript/no-unsafe-class-instance-assignment': 'error',
    'typescript/no-unsafe-enum-assignment': 'error',
    'typescript/no-unsafe-enum-comparison': 'error',
    'typescript/use-unknown-in-catch-callback-variable': 'error',
    'typescript/no-require-imports': 'error',
    'typescript/no-misused-promises': 'error',
    'typescript/ban-ts-comment': ['error', { 'ts-expect-error': true }],
    'typescript/no-explicit-any': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/no-unsafe-type-assertion': 'error',
    'typescript/no-unnecessary-type-assertion': 'error',
    'typescript/no-unsafe-function-type': 'error',
    'typescript/no-floating-promises': 'error',
    'typescript/switch-exhaustiveness-check': 'error',
    'typescript/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
  },
  overrides: [
    {
      files: ['**/*.{ts,tsx,mts,cts}'],
      rules: {
        'typescript/no-unsafe-assignment': 'error',
        'typescript/no-unsafe-argument': 'error',
        'typescript/no-unsafe-call': 'error',
        'typescript/no-unsafe-member-access': 'error',
        'typescript/no-unsafe-return': 'error',
      },
    },
  ],
});
