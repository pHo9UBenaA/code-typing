import { octicon } from './octicon.jsx';

export function IconButton({ label, icon, class: variant, ...buttonProps }) {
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
