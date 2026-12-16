// Preserve existing mode keys so saved preferences and progress still match.
export function modeKey({ comments, terminators, enterLines, typeIndent }) {
  const syntax =
    comments && terminators ? 'both' : comments ? 'comments' : terminators ? 'terminators' : '';
  return (
    [
      syntax,
      enterLines === 'none' && 'skip-enter',
      enterLines === 'all' && 'enter-all',
      typeIndent && 'type-indent',
    ]
      .filter(Boolean)
      .join('+') || undefined
  );
}

export function modeOptions(key) {
  const parts = key?.split('+') ?? [];
  return {
    comments: parts.includes('comments') || parts.includes('both'),
    terminators: parts.includes('terminators') || parts.includes('both'),
    enterLines: parts.includes('skip-enter')
      ? 'none'
      : parts.includes('enter-all')
        ? 'all'
        : 'code',
    typeIndent: parts.includes('type-indent'),
  };
}

export function modeLabel(key, t) {
  const { comments, terminators, enterLines, typeIndent } = modeOptions(key);
  const syntax =
    comments && terminators
      ? t('Skip comments and statement semicolons')
      : comments
        ? t('Skip comments')
        : terminators && t('Skip statement semicolons');
  return [
    syntax,
    enterLines === 'none' && t('Skip Enter'),
    enterLines === 'all' && t('Enter on every line'),
    typeIndent && t('Type indentation'),
  ]
    .filter(Boolean)
    .join(' · ');
}
