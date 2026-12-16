export const maxSourceBytes = 1024 * 1024;
export const defaultLimits = Object.freeze({ maxLines: 20, maxPoints: 1000 });

export function validLimits(limits) {
  return [limits?.maxLines, limits?.maxPoints].every((n) => Number.isSafeInteger(n) && n > 0);
}

export class SourceError extends Error {}

export function decodeSource(bytes) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new SourceError('This file is not valid UTF-8.');
  }
  if (!text) throw new SourceError('This file is empty.');
  const normalized = text.replace(/\r\n?/g, '\n');
  if (/[^\P{Cc}\n\t]/u.test(normalized))
    throw new SourceError('This file contains unsupported control characters.');
  return normalized;
}

export function splitSource(
  text,
  {
    typeIndent = false,
    enterLines = 'code',
    maxLines = defaultLimits.maxLines,
    maxPoints = defaultLimits.maxPoints,
  } = {}
) {
  if (!validLimits({ maxLines, maxPoints })) throw new RangeError('Invalid segment limits.');
  const segments = [];
  let lines = [];
  let points = 0;
  let lineNumber = 0;
  function flush() {
    if (!lines.length) return;
    segments.push({ lines, target: lines.map((line) => line.body).join('') });
    lines = [];
    points = 0;
  }
  for (const [line] of text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    lineNumber++;
    const chars = [...line];
    const indentation = line.match(/^[ \t]*/)[0].length;
    const blank = indentation === line.length || line[indentation] === '\n';
    const skippedPrefixLength = blank
      ? enterLines === 'all'
        ? indentation
        : line.length
      : typeIndent
        ? 0
        : indentation;
    for (let start = 0; start < chars.length; start += maxPoints) {
      const chunk = chars.slice(start, start + maxPoints);
      if (lines.length === maxLines || points + chunk.length > maxPoints) flush();
      const targetStart = Math.max(0, skippedPrefixLength - start);
      lines.push({
        number: lineNumber,
        prefix: chunk.slice(0, targetStart).join(''),
        body: chunk.slice(targetStart).join(''),
      });
      points += chunk.length;
    }
  }
  flush();
  return segments;
}

export async function checkpointKey(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return `v2:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
