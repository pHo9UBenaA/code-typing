import type { JSX } from 'preact';
import { octicon, type IconName } from './octicon.tsx';

type Props = Pick<JSX.IntrinsicElements['button'], 'id' | 'onClick' | 'popovertarget'> &
  Readonly<{ label: string; icon: IconName; class?: string }>;

export function IconButton({ label, icon, class: variant, ...buttonProps }: Props) {
  return (
    <button
      type="button"
      class={variant ? `icon-button ${variant}` : 'icon-button'}
      aria-label={label}
      title={label}
      {...buttonProps}
    >
      {octicon(icon)}
    </button>
  );
}
