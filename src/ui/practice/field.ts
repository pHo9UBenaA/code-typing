export type Selection = Readonly<{ anchor: number; focus: number }>;

type FieldActions = {
  commit: (
    text: string | null,
    range: Selection | undefined,
    restore: boolean,
    forward?: boolean
  ) => void;
  render: () => void;
  preview: (text: string) => void;
  pointAt: (x: number, y: number) => number;
  moveLine: (
    offset: number,
    direction: -1 | 1,
    column: number | undefined
  ) => { offset: number; column: number };
};

export function selectionOf(field: HTMLTextAreaElement): Selection {
  const { selectionStart: start, selectionEnd: end, selectionDirection } = field;
  return selectionDirection === 'backward'
    ? { anchor: end, focus: start }
    : { anchor: start, focus: end };
}

export function select(field: HTMLTextAreaElement, { anchor, focus }: Selection) {
  field.setSelectionRange(
    Math.min(anchor, focus),
    Math.max(anchor, focus),
    focus < anchor ? 'backward' : 'forward'
  );
}

function committedText(event: InputEvent) {
  switch (event.inputType) {
    case 'insertText':
      return event.data ?? '';
    case 'insertLineBreak':
      return '\n';
    case 'deleteContentBackward':
    case 'deleteContentForward':
      return null;
    default:
      return '';
  }
}

export function bindPracticeField(
  field: HTMLTextAreaElement,
  code: HTMLPreElement,
  { commit, render, preview, pointAt, moveLine }: FieldActions
) {
  const controller = new AbortController();
  const listen = <K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    target: HTMLElement = field
  ) => target.addEventListener(type, handler, { signal: controller.signal });
  let composition: Selection | undefined;
  let pending: Selection | undefined;
  listen('compositionstart', () => {
    composition = selectionOf(field);
  });
  listen('compositionupdate', (event) => preview(event.data));
  listen('compositionend', (event) => {
    if (!composition) return;
    preview('');
    const selection = composition;
    composition = undefined;
    commit(event.data, selection, true);
  });
  const preventInsertion = (event: Event) => event.preventDefault();
  listen('paste', preventInsertion);
  listen('drop', preventInsertion);
  listen('drop', preventInsertion, code);
  listen('beforeinput', (event) => {
    if (composition || event.isComposing) return;
    if (!event.cancelable) {
      pending = selectionOf(field);
      return;
    }
    event.preventDefault();
    commit(
      committedText(event),
      selectionOf(field),
      false,
      event.inputType === 'deleteContentForward'
    );
  });
  listen('input', (event) => {
    if (!(event instanceof InputEvent) || composition || event.isComposing) return;
    commit(committedText(event), pending, true, event.inputType === 'deleteContentForward');
    pending = undefined;
  });
  const refresh = () => {
    if (!composition && !pending) render();
  };
  listen('selectionchange', refresh);
  listen('select', refresh);
  listen('keyup', refresh);
  const macKeys: Readonly<Record<string, string>> = {
    p: 'ArrowUp',
    n: 'ArrowDown',
    b: 'ArrowLeft',
    f: 'ArrowRight',
    a: 'Home',
    e: 'End',
  };
  let column: number | undefined;
  listen('keydown', (event) => {
    if (composition || event.isComposing || event.altKey || event.metaKey) return;
    const shortcut =
      event.ctrlKey && /Mac/.test(navigator.platform) && macKeys[event.key.toLowerCase()];
    const key = shortcut || event.key;
    const vertical = key === 'ArrowUp' || key === 'ArrowDown';
    if (!vertical) column = undefined;
    if (!vertical && !shortcut) return;
    event.preventDefault();
    const { anchor, focus } = selectionOf(field);
    const text = field.value;
    let next;
    if (vertical) {
      const moved = moveLine(focus, key === 'ArrowUp' ? -1 : 1, column);
      next = moved.offset;
      column = moved.column;
    } else if (key === 'Home') next = text.slice(0, focus).lastIndexOf('\n') + 1;
    else if (key === 'End')
      next = text.indexOf('\n', focus) < 0 ? text.length : text.indexOf('\n', focus);
    else if (key === 'ArrowLeft')
      next = Math.max(0, focus - ((text.codePointAt(focus - 2) ?? 0) > 0xffff ? 2 : 1));
    else next = Math.min(text.length, focus + ((text.codePointAt(focus) ?? 0) > 0xffff ? 2 : 1));
    select(field, { anchor: event.shiftKey ? anchor : next, focus: next });
    render();
  });
  let dragAnchor: number | undefined;
  function drag(event: PointerEvent) {
    const focus = pointAt(event.clientX, event.clientY);
    dragAnchor ??= focus;
    select(field, { anchor: dragAnchor, focus });
    render();
  }
  listen(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || composition) return;
      event.preventDefault();
      column = undefined;
      field.focus({ preventScroll: true });
      code.setPointerCapture(event.pointerId);
      dragAnchor = event.shiftKey ? selectionOf(field).anchor : undefined;
      drag(event);
    },
    code
  );
  listen(
    'pointermove',
    (event) => {
      if (code.hasPointerCapture(event.pointerId)) drag(event);
    },
    code
  );
  return () => controller.abort();
}
