function committedText(event) {
  switch (event.inputType) {
    case 'insertText':
      return event.data ?? '';
    case 'insertLineBreak':
      return '\n';
    case 'deleteContentBackward':
      return null;
    default:
      return '';
  }
}

export function bindPracticeField(field, commit, previewComposition) {
  const controller = new AbortController();
  const listen = (type, handler) =>
    field.addEventListener(type, handler, { signal: controller.signal });
  let composing = false;
  listen('compositionstart', () => {
    composing = true;
  });
  listen('compositionupdate', (event) => previewComposition(event.data));
  listen('compositionend', (event) => {
    composing = false;
    previewComposition('');
    commit(event.data, true);
  });
  const preventInsertion = (event) => event.preventDefault();
  listen('paste', preventInsertion);
  listen('drop', preventInsertion);
  listen('beforeinput', (event) => {
    if (composing || event.isComposing) return;
    if (!event.cancelable) return;
    event.preventDefault();
    commit(committedText(event));
  });
  listen('input', (event) => {
    if (composing || event.isComposing) return;
    // Some keyboards send non-cancelable edits. Rebuild the field from accepted input only.
    commit(committedText(event), true);
  });
  return () => controller.abort();
}
