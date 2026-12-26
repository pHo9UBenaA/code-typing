export function required<T>(value: T | null | undefined, description = 'fixture value'): T {
  if (value === null || value === undefined) throw new Error(`Missing ${description}`);
  return value;
}

const controlTags = {
  entry: 'textarea',
  'home-link': 'a',
  'github-controls': 'fieldset',
  'github-select': 'button',
  'github-url': 'input',
  'enter-code': 'input',
  'skip-comments': 'input',
  'skip-terminators': 'input',
  'skip-indentation': 'input',
  source: 'input',
  start: 'button',
  retry: 'button',
  segment: 'select',
  'segment-range': 'select',
} as const;

type Controls = typeof controlTags;
function isControl(id: string): id is keyof Controls {
  return Object.hasOwn(controlTags, id);
}

export function el<K extends keyof Controls>(
  id: K,
  doc?: Document
): HTMLElementTagNameMap[Controls[K]];
export function el(id: string | null, doc?: Document): HTMLElement;
export function el(id: string | null, doc = document) {
  if (!id) throw new Error('Missing element ID');
  const node = required(doc.getElementById(id), `#${id}`);
  if (isControl(id) && node.localName !== controlTags[id])
    throw new Error(`Unexpected element for #${id}`);
  return node;
}

export function find<K extends keyof HTMLElementTagNameMap>(
  selector: K,
  root?: ParentNode
): HTMLElementTagNameMap[K];
export function find(selector: string, root?: ParentNode): HTMLElement;
export function find(selector: string, root: ParentNode = document) {
  return required(root.querySelector<HTMLElement>(selector), selector);
}
