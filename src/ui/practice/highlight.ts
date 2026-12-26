import type { Lesson } from '../../practice/lesson.ts';
import type { Segment } from '../../practice/options.ts';
import type { Selection } from './field.ts';

type Block = {
  start: number;
  end: number;
  node: HTMLSpanElement;
  pieces: { from: number; span: HTMLSpanElement }[];
};

// Skipped source is visible, but never occupies an editable position.
const blockSize = 256;

function sourceBlocks(fragment: DocumentFragment, runs: Segment['runs']) {
  const blocks: Block[] = [];
  let start = 0;
  let size = 0;
  let text = '';
  function flush() {
    if (!size) return;
    const node = fragment.ownerDocument.createElement('span');
    node.textContent = text;
    fragment.append(node);
    blocks.push({ start, end: start + size, node, pieces: [] });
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

function paint(
  block: Block,
  points: readonly string[],
  { length, matched, complete }: Lesson,
  { anchor, focus }: Selection
) {
  const { node, start, end } = block;
  const cuts = [matched, matched + 1, length, anchor, focus, focus + 1].filter(
    (index) => index > start && index < end
  );
  const boundaries = [...new Set([start, ...cuts, end])].sort((a, b) => a - b);
  const pieces = boundaries.slice(0, -1).map((from, index) => {
    const span = node.ownerDocument.createElement('span');
    const to = boundaries[index + 1] ?? end;
    span.textContent = points.slice(from - start, to - start).join('');
    if (from < matched) span.className = 'correct';
    else if (from < length) span.className = from === matched ? 'wrong' : 'warning';
    if (from >= Math.min(anchor, focus) && from < Math.max(anchor, focus))
      span.classList.add('selected');
    if (!complete && from === focus) span.classList.add('cursor');
    if (span.textContent === '\n') span.dataset.newline = '';
    return { from, span };
  });
  block.pieces = pieces;
  node.replaceChildren(...pieces.map(({ span }) => span));
}

export function showSegment(node: HTMLPreElement, segment: Segment) {
  const document = node.ownerDocument;
  const fragment = document.createDocumentFragment();
  const blocks = sourceBlocks(fragment, segment.runs);
  const overflow = document.createElement('span');
  const tail = document.createElement('span');
  fragment.append(overflow, tail);
  node.replaceChildren(fragment);
  const extraBlock: Block = { node: overflow, start: 0, end: 0, pieces: [] };
  let previous: number[] | undefined;
  function highlight(lesson: Lesson, selection: Selection) {
    const { target, length, matched } = lesson;
    const { anchor, focus } = selection;
    const current = [length, matched, anchor, focus];
    const changed = current.flatMap((value, i) => {
      const old = previous?.[i];
      if (old === undefined) return [value];
      return value === old ? [] : [value, old];
    });
    const first = Math.min(...changed);
    const last = Math.max(...changed);
    for (const block of blocks) {
      if (block.start > last) break;
      if (block.end > first) paint(block, target.slice(block.start, block.end), lesson, selection);
    }
    previous = current;
    extraBlock.start = target.length;
    extraBlock.end = Math.max(length, target.length);
    if (length > target.length || overflow.hasChildNodes()) {
      paint(extraBlock, Array.from(lesson.text).slice(target.length), lesson, selection);
    }
    tail.className =
      !lesson.complete && focus === length && length >= target.length ? 'cursor' : '';
    return node.querySelector('.cursor');
  }
  // Measure the source, not the transparent textarea: indentation, skipped
  // lines and wrapping can give the same offset different screen coordinates.
  function rectangle(index: number) {
    const block = blocks.find(({ end }) => index < end) ?? extraBlock;
    if (index === block.end) return tail.getBoundingClientRect();
    const piece = block.pieces.findLast((candidate) => candidate.from <= index);
    const text = piece?.span.firstChild;
    if (!piece || !(text instanceof Text)) throw new Error('Missing character at caret');
    const offset = Array.from(text.data)
      .slice(0, index - piece.from)
      .join('').length;
    const range = document.createRange();
    range.setStart(text, offset);
    range.setEnd(text, offset + ((text.data.codePointAt(offset) ?? 0) > 0xffff ? 2 : 1));
    return range.getBoundingClientRect();
  }
  function lowerBound(length: number, before: (rect: DOMRect) => boolean) {
    let low = 0;
    let high = length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (before(rectangle(mid))) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  function positionAt(x: number, y: number, length: number) {
    return lowerBound(
      length,
      (rect) =>
        y > rect.bottom || (y >= rect.top && x > rect.left + rect.width / 2 && rect.width > 0)
    );
  }
  function adjacentLine(
    index: number,
    direction: -1 | 1,
    column: number | undefined,
    length: number
  ) {
    const current = rectangle(index);
    const x = column ?? current.left;
    // A skipped line has no caret positions. Seek the nearest editable row
    // rather than assuming the next position is one line-height away.
    const up = direction < 0;
    const boundary = up ? current.top : current.bottom;
    const first = lowerBound(length, (rect) => rect.top + rect.height / 2 < boundary);
    const adjacent = up ? first - 1 : first;
    if (adjacent < 0) return { column: x, index: 0 };
    const row = rectangle(adjacent);
    if (!up && row.top < boundary) return { column: x, index: length };
    return { column: x, index: positionAt(x, row.top + row.height / 2, length) };
  }
  return { highlight, adjacentLine, positionAt };
}
