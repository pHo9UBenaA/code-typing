import { splitSource } from './source.js';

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
  for (const match of text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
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

export function projectSegments(text, ranges, { typeIndent = false, enterLines = 'code' } = {}) {
  const segments = splitSource(text, { typeIndent, enterLines });
  if (!ranges.length && enterLines !== 'none') return segments;
  const skipped = markSkippedText(text, ranges);
  if (enterLines !== 'code') {
    for (const newline of text.matchAll(/\n/g))
      skipped[newline.index] = Number(enterLines === 'none');
  }
  let offset = 0;
  return segments.map((segment) => {
    const lines = segment.lines.map((line) => {
      offset += line.prefix.length;
      const end = offset + line.body.length;
      const runs = [];
      while (offset < end) {
        const start = offset++;
        while (offset < end && skipped[offset] === skipped[start]) offset++;
        runs.push({ text: text.slice(start, offset), skipped: Boolean(skipped[start]) });
      }
      return { ...line, runs };
    });
    const target = lines
      .flatMap((line) => line.runs.filter((run) => !run.skipped).map((run) => run.text))
      .join('');
    return { lines, target };
  });
}
