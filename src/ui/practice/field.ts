export function selectionOf(field) {
  const { selectionStart: start, selectionEnd: end, selectionDirection } = field;
  return selectionDirection === 'backward'
    ? { anchor: end, focus: start }
    : { anchor: start, focus: end };
}

export function select(field, { anchor, focus }) {
  field.setSelectionRange(
    Math.min(anchor, focus),
    Math.max(anchor, focus),
    focus < anchor ? 'backward' : 'forward'
  );
}

function committedText(event) {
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

export function bindPracticeField(field, code, { commit, render, preview, pointAt, moveLine }) {
  const controller = new AbortController();
  const listen = (type, handler, target = field) =>
    target.addEventListener(type, handler, { signal: controller.signal });
  let composition;
  let pending;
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
  const preventInsertion = (event) => event.preventDefault();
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
    if (composition || event.isComposing) return;
    commit(committedText(event), pending, true, event.inputType === 'deleteContentForward');
    pending = undefined;
  });
  const refresh = () => {
    if (!composition && !pending) render();
  };
  listen('selectionchange', refresh);
  listen('select', refresh);
  listen('keyup', refresh);
  const macKeys = {
    p: 'ArrowUp',
    n: 'ArrowDown',
    b: 'ArrowLeft',
    f: 'ArrowRight',
    a: 'Home',
    e: 'End',
  };
  let column;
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
      next = Math.max(0, focus - (text.codePointAt(focus - 2) > 0xffff ? 2 : 1));
    else next = Math.min(text.length, focus + (text.codePointAt(focus) > 0xffff ? 2 : 1));
    select(field, { anchor: event.shiftKey ? anchor : next, focus: next });
    render();
  });
  let dragAnchor;
  function drag(event) {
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
