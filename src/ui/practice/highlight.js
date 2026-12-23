// Bound both the number of DOM nodes for a long line and the amount of text
// replaced by a single edit. Skipped source never occupies a target position.
const blockSize = 256;

function sourceBlocks(fragment, runs) {
  const blocks = [];
  let start = 0;
  let size = 0;
  let text = '';
  function flush() {
    if (!size) return;
    const node = fragment.ownerDocument.createElement('span');
    node.textContent = text;
    fragment.append(node);
    blocks.push({ start, end: start + size, node });
    start += size;
    size = 0;
    text = '';
  }
  for (const run of runs) {
    if (run.skipped) {
      flush();
      fragment.append(run.text);
      continue;
    }
    for (const char of run.text) {
      text += char;
      if (++size === blockSize) flush();
    }
  }
  flush();
  return blocks;
}

function paint({ node, start, end }, { length, target }, errors) {
  const fragment = node.ownerDocument.createDocumentFragment();
  function append(from, to, style) {
    const span = node.ownerDocument.createElement('span');
    span.className = style;
    span.textContent = target.slice(from, to).join('');
    fragment.append(span);
    return span;
  }
  let position = start;
  const typedEnd = Math.min(end, length);
  while (position < typedEnd) {
    const first = position;
    const wrong = errors.has(position++);
    while (position < typedEnd && errors.has(position) === wrong) position++;
    append(first, position, wrong ? 'wrong' : 'correct');
  }
  let cursor;
  if (position === length && position < end) {
    cursor = append(position, position + 1, 'cursor');
    if (target[position] === '\n') cursor.dataset.newline = '';
    position++;
  }
  if (position < end) fragment.append(target.slice(position, end).join(''));
  node.replaceChildren(fragment);
  return cursor;
}

export function showSegment(node, segment, initial) {
  const document = node.ownerDocument;
  const fragment = document.createDocumentFragment();
  const blocks = sourceBlocks(fragment, segment.runs);
  const overflow = document.createElement('span');
  overflow.className = 'wrong';
  const excess = document.createTextNode('');
  overflow.append(excess);
  fragment.append(overflow);
  node.replaceChildren(fragment);
  let current = 0;
  paint(blocks[current], initial, new Set());

  return function highlight(previous, lesson, edit) {
    const limit = lesson.target.length;
    if (edit === null && previous.length > limit) {
      const removed = previous.utf16Length - lesson.utf16Length;
      excess.deleteData(excess.length - removed, removed);
      return overflow;
    }
    if (lesson.length > limit) {
      const from = Math.max(0, limit - previous.length);
      excess.appendData([...edit].slice(from).join(''));
      if (previous.length >= limit) return overflow;
    }
    const before = current;
    while (blocks[current].start > lesson.length) current--;
    while (current + 1 < blocks.length && blocks[current].end <= lesson.length) current++;
    const first = Math.min(before, current);
    const errors = new Set();
    for (
      let diff = lesson.differences;
      diff && diff.index >= blocks[first].start;
      diff = diff.previous
    ) {
      errors.add(diff.index);
    }
    let cursor;
    for (let i = first; i <= Math.max(before, current); i++) {
      const active = paint(blocks[i], lesson, errors);
      if (active) cursor = active;
    }
    return cursor ?? overflow;
  };
}
