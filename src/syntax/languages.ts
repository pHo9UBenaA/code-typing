const scriptComments = ['comment', 'hash_bang_line'];
const scriptStatements = [
  'lexical_declaration',
  'variable_declaration',
  'expression_statement',
  'return_statement',
  'throw_statement',
  'break_statement',
  'continue_statement',
  'debugger_statement',
  'do_statement',
  'import_statement',
  'export_statement',
];

export const languages = {
  javascript: {
    name: 'JavaScript',
    extensions: ['js', 'mjs', 'cjs'],
    comments: scriptComments,
    terminators: new Set([...scriptStatements, 'using_declaration']),
  },
  typescript: {
    name: 'TypeScript',
    extensions: ['ts', 'mts', 'cts'],
    comments: scriptComments,
    terminators: new Set([...scriptStatements, 'type_alias_declaration', 'function_signature']),
  },
  python: { name: 'Python', extensions: ['py'], comments: ['comment'] },
  quint: { name: 'Quint', extensions: ['qnt'], comments: ['comment'] },
};

export function lessonLanguage(name) {
  const extension = name.toLowerCase().match(/\.([^.]+)$/)?.[1];
  return (
    Object.keys(languages).find((key) => languages[key].extensions.includes(extension)) ?? null
  );
}
