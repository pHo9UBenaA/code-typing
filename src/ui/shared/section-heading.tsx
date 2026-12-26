import type { ComponentChildren } from 'preact';

type Props = Readonly<{
  caption: string;
  id: string;
  children: ComponentChildren;
  focusTarget?: boolean;
}>;

export function SectionHeading({ caption, id, children, focusTarget = false }: Props) {
  return (
    <div class="section-heading">
      <small>{caption}</small>
      <h2 id={id} tabindex={focusTarget ? -1 : undefined}>
        {children}
      </h2>
    </div>
  );
}
