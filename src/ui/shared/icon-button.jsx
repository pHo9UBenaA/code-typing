export function IconButton({ label, children, class: variant, ...buttonProps }) {
  return (
    <button
      type="button"
      class={variant ? `icon-button ${variant}` : 'icon-button'}
      aria-label={label}
      title={label}
      {...buttonProps}
    >
      {children}
    </button>
  );
}
