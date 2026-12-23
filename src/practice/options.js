import { sourceLayout, sourceLines } from './source.js';

export function lessonLanguage(name) {
  const extension = name.toLowerCase().match(/\.([^.]+)$/)?.[1];
  if (['js', 'mjs', 'cjs'].includes(extension)) return 'javascript';
  if (['ts', 'mts', 'cts'].includes(extension)) return 'typescript';
  return extension === 'py' ? 'python' : null;
}

// Keep Enter after a line with code, not after a line containing only omitted syntax.
function markSkippedText(text, ranges) {
  const skipped = new Uint8Array(text.length);
  for (const [from, to] of ranges) skipped.fill(1, from, to);
  if (!ranges.length) return skipped;
  for (const match of sourceLines(text)) {
    const start = match.index;
    const end = start + match[0].length;
    const line = skipped.subarray(start, end);
    if (!line.includes(1)) continue;
    let first = end,
      last = start - 1;
    for (let i = start; i < end; i++) {
      if (!skipped[i] && !' \t\n'.includes(text[i])) {
        first = Math.min(first, i);
        last = i;
      }
    }
    if (last < start) {
      skipped.fill(1, start, end);
      continue;
    }
    const firstOmitted = skipped.subarray(start, first).indexOf(1);
    if (firstOmitted !== -1) skipped.fill(1, start + firstOmitted, first);
    if (skipped.subarray(last + 1, end).includes(1)) skipped.fill(1, last + 1, end);
    if (text[end - 1] === '\n') skipped[end - 1] = 0;
  }
  return skipped;
}

function openSegment(text, skipped, { start, end }) {
  const runs = [];
  let offset = start;
  while (offset < end) {
    const from = offset++;
    while (offset < end && skipped[offset] === skipped[from]) offset++;
    runs.push({ text: text.slice(from, offset), skipped: Boolean(skipped[from]) });
  }
  const target = runs
    .filter((run) => !run.skipped)
    .map((run) => run.text)
    .join('');
  return { runs, target };
}

// Keep offsets rather than a second copy of every line, display run and target.
export function planSegments(text, syntaxRanges, options = {}) {
  const { enterLines = 'code' } = options;
  const skipped = markSkippedText(text, syntaxRanges);
  if (enterLines !== 'code') {
    for (const newline of text.matchAll(/\n/g))
      skipped[newline.index] = Number(enterLines === 'none');
  }
  const ranges = [];
  for (const part of sourceLayout(text, options)) {
    skipped.fill(1, part.start, part.bodyStart);
    if (part.first) {
      ranges.push({
        sourceIndex: ranges.length,
        start: part.start,
        end: part.end,
        firstLine: part.number,
        lastLine: part.number,
      });
    } else {
      const range = ranges.at(-1);
      range.end = part.end;
      range.lastLine = part.number;
    }
  }
  return {
    ranges,
    segments: ranges.filter(({ start, end }) => skipped.subarray(start, end).includes(0)),
    open: (range) => openSegment(text, skipped, range),
  };
}
