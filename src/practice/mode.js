// Keep the original syntax-only keys so existing preferences and progress still match.
export function modeKey({ comments, terminators, skipEnter, typeIndent }) {
  const syntax =
    comments && terminators ? 'both' : comments ? 'comments' : terminators ? 'terminators' : '';
  return (
    [syntax, skipEnter && 'skip-enter', typeIndent && 'type-indent'].filter(Boolean).join('+') ||
    undefined
  );
}

export function modeOptions(key) {
  const parts = key?.split('+') ?? [];
  return {
    comments: parts.includes('comments') || parts.includes('both'),
    terminators: parts.includes('terminators') || parts.includes('both'),
    skipEnter: parts.includes('skip-enter'),
    typeIndent: parts.includes('type-indent'),
  };
}

export function modeLabel(key, t) {
  const { comments, terminators, skipEnter, typeIndent } = modeOptions(key);
  const syntax =
    comments && terminators
      ? t('Skip comments and statement semicolons')
      : comments
        ? t('Skip comments')
        : terminators && t('Skip statement semicolons');
  return [syntax, skipEnter && t('Skip Enter'), typeIndent && t('Type indentation')]
    .filter(Boolean)
    .join(' · ');
}
