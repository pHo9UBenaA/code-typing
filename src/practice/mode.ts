import type { Translate } from '../i18n/locale.ts';
import type { LayoutOptions } from './source.ts';

export type Mode = Required<Pick<LayoutOptions, 'enterLines' | 'typeIndent'>> &
  Readonly<{ comments: boolean; terminators: boolean }>;

export function modeKey({ comments, terminators, enterLines, typeIndent }: Partial<Mode>) {
  return (
    [
      comments && 'comments',
      terminators && 'terminators',
      enterLines === 'none' && 'skip-enter',
      enterLines === 'all' && 'enter-all',
      typeIndent && 'type-indent',
    ]
      .filter(Boolean)
      .join('+') || undefined
  );
}

export function modeOptions(key?: string): Mode {
  const parts = key?.split('+') ?? [];
  return {
    comments: parts.includes('comments'),
    terminators: parts.includes('terminators'),
    enterLines: parts.includes('skip-enter')
      ? 'none'
      : parts.includes('enter-all')
        ? 'all'
        : 'code',
    typeIndent: parts.includes('type-indent'),
  };
}

export function modeLabel(key: string | undefined, t: Translate) {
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
