import { expect, it } from 'vitest';
import fc from 'fast-check';
import core from 'web-tree-sitter/web-tree-sitter.wasm?url';
import javascript from 'tree-sitter-javascript/tree-sitter-javascript.wasm?url';
import typescript from 'tree-sitter-typescript/tree-sitter-typescript.wasm?url';
import python from 'tree-sitter-python/tree-sitter-python.wasm?url';
import quint from 'virtual:tree-sitter-quint.wasm?url';
import { analyzeSource } from '../../../src/syntax/analyze.ts';
import { lessonLanguage } from '../../../src/syntax/languages.ts';
import { projectSegments } from '../../segments.ts';

const grammars = { javascript, typescript, python, quint };
const analyze = (text: string, language: keyof typeof grammars) =>
  analyzeSource(text, core, grammars[language], language);
const target = (segments: ReturnType<typeof projectSegments>) =>
  segments.map((segment) => segment.target).join('');

it.each([
  ['a.mjs', 'javascript'],
  ['a.CJS', 'javascript'],
  ['a.js', 'javascript'],
  ['a.ts', 'typescript'],
  ['a.mts', 'typescript'],
  ['a.cts', 'typescript'],
  ['a.py', 'python'],
  ['a.QNT', 'quint'],
  ['a.js.txt', null],
  ['py', null],
])('selects the grammar by suffix: %s', (name, language) =>
  expect(lessonLanguage(name)).toBe(language)
);

it.each(['javascript', 'typescript'] as const)(
  'distinguishes statement endings from separators and empty statements in %s',
  async (language) => {
    const text =
      'const s = "🐈//;"; // tail\nfor (let i=0; i<2; i++);\nfor (;;) run();\n/* only */\n';
    const ranges = await analyze(text, language);
    expect(target(projectSegments(text, ranges.comments))).toBe(
      'const s = "🐈//;";\nfor (let i=0; i<2; i++);\nfor (;;) run();\n'
    );
    expect(target(projectSegments(text, ranges.terminators))).toBe(
      'const s = "🐈//;" // tail\nfor (let i=0; i<2; i++);\nfor (;;) run()\n/* only */\n'
    );
    expect(target(projectSegments(text, [...ranges.comments, ...ranges.terminators]))).toBe(
      'const s = "🐈//;"\nfor (let i=0; i<2; i++);\nfor (;;) run()\n'
    );
  }
);

it('omits only explicit statement endings, not literal or empty-statement semicolons', async () => {
  const annotated = [
    'import { x } from "pkg"§',
    'export { x }§',
    'var item = x§',
    'while (item) { if (x) break§ continue§ }',
    'do { debugger§ } while (item)§',
    'function f() { if (x) return ";"§ throw new Error(";")§ }',
    'for (var i=0; i<1; ++i) f()§',
    'if (x);',
    'const re = /[;]/§',
    'const tpl = `// ;`§',
  ].join('\n');
  const text = annotated.replaceAll('§', ';');
  const { comments, terminators } = await analyze(text, 'javascript');
  expect(comments).toEqual([]);
  expect(target(projectSegments(text, terminators))).toBe(annotated.replaceAll('§', ''));
});

it.each([
  ['/*one*/  open()  ', 'open()  '],
  ['a() /*one*/ b()', 'a()  b()'],
  ['x();\t/*one*/', 'x();'],
  ['/*one*/\nlast()', 'last()'],
  ['x();  \n/*one*/', 'x();  \n'],
])('removes whitespace only on the omitted edge: %j', (text, expected) => {
  const from = text.indexOf('/*one*/');
  expect(target(projectSegments(text, [[from, from + 7]]))).toBe(expected);
});

it('types original indentation before an omitted comment but skips the comment separator', () => {
  const text = ' /*hint*/ x\n  x /*hint*/\n  /*hint*/\n';
  const ranges = [...text.matchAll(/\/\*hint\*\//g)].map(
    ({ index }) => [index, index + 8] as const
  );
  expect(target(projectSegments(text, ranges, { typeIndent: true, enterLines: 'none' }))).toBe(
    ' x  x'
  );
});

it('treats a JS hashbang as a comment but not a hashbang in a string', async () => {
  const text = '#!/usr/bin/env node\nconsole.log("#!");';
  const { comments } = await analyze(text, 'javascript');
  expect(target(projectSegments(text, comments))).toBe('console.log("#!");');
});

it.each(['javascript', 'typescript'] as const)(
  'skips a using declaration ending in %s',
  async (language) => {
    const text = 'using x = foo();';
    const { terminators } = await analyze(text, language);
    expect(target(projectSegments(text, terminators))).toBe('using x = foo()');
  }
);

it('skips TypeScript function signature endings but not member separators', async () => {
  const text = 'declare function f(): void;\ninterface T { f(): void; }';
  const { terminators } = await analyze(text, 'typescript');
  expect(target(projectSegments(text, terminators))).toBe(
    'declare function f(): void\ninterface T { f(): void; }'
  );
});

it('retains TS type member separators', async () => {
  const text = 'interface T { x: number; }\ntype U = T;';
  expect(target(projectSegments(text, (await analyze(text, 'typescript')).terminators))).toBe(
    'interface T { x: number; }\ntype U = T'
  );
});
it('skips Python comments but retains docstrings, separators and hashes in strings', async () => {
  const text = '# 🐈\n"""doc # string"""\nx="#"; y=2 # comment\n';
  const { comments, terminators } = await analyze(text, 'python');
  expect(terminators).toEqual([]);
  expect(target(projectSegments(text, comments))).toBe('"""doc # string"""\nx="#"; y=2\n');
});
it('skips only Quint comments, preserving strings and optional declaration semicolons', async () => {
  const text = '// 🐈\nmodule M { val s = "//;"; /* tail */ }';
  const { comments, terminators } = await analyze(text, 'quint');
  expect(comments.map(([start, end]) => text.slice(start, end))).toEqual(['// 🐈', '/* tail */']);
  expect(terminators).toEqual([]);
});

it('does not guess around syntax errors', async () => {
  await expect(analyze('const = ; // ?', 'javascript')).rejects.toThrow();
});
it('preserves display and input offsets for comments crossing segments and Unicode boundaries', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 18, max: 24 }),
      fc.integer({ min: 998, max: 1010 }),
      fc.boolean(),
      fc.constantFrom('all', 'code', 'none'),
      (lines, length, typeIndent, enterLines) => {
        const comment = '/*' + ('🐈'.repeat(length) + '\n').repeat(lines) + '*/';
        const text = '  a(); ' + comment + '\n  b();';
        const segments = projectSegments(text, [[7, 7 + comment.length]], {
          typeIndent,
          enterLines,
        });
        const indent = typeIndent ? '  ' : '';
        const newlines =
          enterLines === 'all' ? '\n'.repeat(lines + 1) : enterLines === 'code' ? '\n' : '';
        expect(target(segments)).toBe(`${indent}a();${newlines}${indent}b();`);
        expect(segments.map((part) => part.display).join('')).toBe(text);
      }
    ),
    { numRuns: 10 }
  );
});
it('omits empty practice targets for comment-only files', () => {
  expect(target(projectSegments(' # hi\n', [[1, 5]]))).toBe('');
});
