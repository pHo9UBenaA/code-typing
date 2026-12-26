import { Language, Parser, type Node } from 'web-tree-sitter';
import type { SyntaxRange } from '../practice/options.ts';
import { languages, type LessonLanguage } from './languages.ts';

export type Analysis = { comments: SyntaxRange[]; terminators: SyntaxRange[] };

function endsStatement(token: Node, terminatedStatements: ReadonlySet<string>) {
  const statement = token.parent;
  if (
    !statement ||
    !terminatedStatements.has(statement.type) ||
    token.endIndex !== statement.endIndex
  )
    return false;
  // The grammar includes the first for-header separator in the variable declaration.
  const parent = statement.parent;
  return parent?.type !== 'for_statement' || parent.childForFieldName('body')?.id === statement.id;
}

export async function analyzeSource(
  text: string,
  coreURL: string,
  grammarURL: string,
  language: LessonLanguage
): Promise<Analysis> {
  await Parser.init({ locateFile: () => coreURL });
  const grammar = await Language.load(grammarURL);
  const parser = new Parser();
  let tree;
  try {
    parser.setLanguage(grammar);
    tree = parser.parse(text);
    if (!tree || tree.rootNode.hasError) throw new Error('Unrecognized syntax');
    const comments: SyntaxRange[] = [],
      terminators: SyntaxRange[] = [];
    const rules = languages[language];
    const statements = 'terminators' in rules ? rules.terminators : undefined;
    const types = statements ? [...rules.comments, ';'] : rules.comments;
    const tokens = tree.rootNode.descendantsOfType(types);
    for (const token of tokens) {
      const range: SyntaxRange = [token.startIndex, token.endIndex];
      if (token.type !== ';') comments.push(range);
      else if (statements && endsStatement(token, statements)) terminators.push(range);
    }
    return { comments, terminators };
  } finally {
    tree?.delete();
    parser.delete();
  }
}
