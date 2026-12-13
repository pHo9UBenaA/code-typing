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
  let composing = false;
  field.addEventListener('compositionstart', () => {
    composing = true;
  });
  field.addEventListener('compositionupdate', (event) => previewComposition(event.data));
  field.addEventListener('compositionend', (event) => {
    composing = false;
    previewComposition('');
    commit(event.data);
  });
  field.onpaste = field.ondrop = (event) => event.preventDefault();
  field.onbeforeinput = (event) => {
    if (composing || event.isComposing) return;
    if (!event.cancelable) return;
    event.preventDefault();
    commit(committedText(event));
  };
  field.oninput = (event) => {
    if (composing || event.isComposing) return;
    // Some keyboards send non-cancelable edits. Rebuild the field from accepted input only.
    commit(committedText(event));
  };
}

export function showSegment(node, segment) {
  const document = node.ownerDocument;
  const fragment = document.createDocumentFragment();
  const characters = [];
  for (const { prefix, body, runs = [{ text: body }] } of segment.lines) {
    fragment.append(prefix);
    for (const run of runs) {
      if (run.skipped) {
        fragment.append(run.text);
        continue;
      }
      for (const char of run.text) {
        const span = document.createElement('span');
        span.textContent = char;
        if (char === '\n') span.dataset.newline = '';
        fragment.append(span);
        characters.push(span);
      }
    }
  }
  const overflow = document.createElement('span');
  overflow.className = 'wrong';
  fragment.append(overflow);
  node.replaceChildren(fragment);
  characters[0].className = 'cursor';

  return function highlight(typed, previousLength) {
    // Edits only append or remove a suffix; earlier characters keep their highlighting.
    const first = Math.min(previousLength, typed.length);
    const end = Math.min(characters.length, Math.max(previousLength, typed.length) + 1);
    for (let i = first; i < end; i++) {
      const span = characters[i];
      if (i < typed.length) span.className = typed[i] === span.textContent ? 'correct' : 'wrong';
      else span.className = i === typed.length ? 'cursor' : '';
    }
    if (Math.max(previousLength, typed.length) > characters.length) {
      overflow.textContent = typed.slice(characters.length).join('');
    }
  };
}
