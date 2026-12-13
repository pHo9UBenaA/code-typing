import { Language, Parser } from 'web-tree-sitter';

const terminatedStatements = new Set([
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
  'type_alias_declaration',
]);

function endsStatement(token) {
  const statement = token.parent;
  if (!terminatedStatements.has(statement.type) || token.endIndex !== statement.endIndex)
    return false;
  // The grammar includes the first for-header separator in the variable declaration.
  const parent = statement.parent;
  return parent?.type !== 'for_statement' || parent.childForFieldName('body')?.id === statement.id;
}

export async function analyzeSource(text, coreURL, grammarURL, language) {
  await Parser.init({ locateFile: () => coreURL });
  const grammar = await Language.load(grammarURL);
  const parser = new Parser();
  let tree;
  try {
    parser.setLanguage(grammar);
    tree = parser.parse(text);
    if (!tree || tree.rootNode.hasError) throw new Error('Unrecognized syntax');
    const comments = [],
      terminators = [];
    const tokens = tree.rootNode.descendantsOfType(
      language === 'python' ? ['comment'] : ['comment', 'hash_bang_line', ';']
    );
    for (const token of tokens) {
      const range = [token.startIndex, token.endIndex];
      if (token.type !== ';') comments.push(range);
      else if (endsStatement(token)) terminators.push(range);
    }
    return { comments, terminators };
  } finally {
    tree?.delete();
    parser.delete();
  }
}
