import { Language, Parser } from 'web-tree-sitter';
import { languages } from './languages.js';

function endsStatement(token, terminatedStatements) {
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
    const rules = languages[language];
    const types = rules.terminators ? [...rules.comments, ';'] : rules.comments;
    const tokens = tree.rootNode.descendantsOfType(types);
    for (const token of tokens) {
      const range = [token.startIndex, token.endIndex];
      if (token.type !== ';') comments.push(range);
      else if (endsStatement(token, rules.terminators)) terminators.push(range);
    }
    return { comments, terminators };
  } finally {
    tree?.delete();
    parser.delete();
  }
}
