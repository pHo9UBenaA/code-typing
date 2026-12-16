export function SectionHeading({ caption, id, children, focusTarget = false }) {
  return (
    <div class="section-heading">
      <small>{caption}</small>
      <h2 id={id} tabindex={focusTarget ? -1 : undefined}>
        {children}
      </h2>
    </div>
  );
}
