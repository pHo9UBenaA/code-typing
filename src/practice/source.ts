export const maxSourceBytes = 1024 * 1024;
export const defaultLimits = Object.freeze({ maxLines: 20, maxPoints: 1000 });

export type Limits = Readonly<{ maxLines: number; maxPoints: number }>;
export type LayoutOptions = Partial<Limits> &
  Readonly<{ typeIndent?: boolean; enterLines?: 'all' | 'none' | 'code' }>;

function positiveInteger(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validLimits(limits: unknown): limits is Limits {
  return (
    typeof limits === 'object' &&
    limits !== null &&
    'maxLines' in limits &&
    'maxPoints' in limits &&
    positiveInteger(limits.maxLines) &&
    positiveInteger(limits.maxPoints)
  );
}

export class SourceError extends Error {}

export function decodeSource(bytes: BufferSource) {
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

export const sourceLines = (text: string) => text.matchAll(/[^\n]*\n|[^\n]+$/g);

// Boundaries use code points; offsets into the original string use UTF-16 units.
function* chunks(line: string, maxPoints: number) {
  let start = 0;
  let end = 0;
  let points = 0;
  for (const char of line) {
    if (points === maxPoints) {
      yield { start, end, points, isolated: true };
      start = end;
      points = 0;
    }
    points++;
    end += char.length;
  }
  yield { start, end, points, isolated: start !== 0 };
}

function* sourceParts(
  text: string,
  { maxLines = defaultLimits.maxLines, maxPoints = defaultLimits.maxPoints }: Partial<Limits>
) {
  if (!validLimits({ maxLines, maxPoints })) throw new RangeError('Invalid segment limits.');
  let lines = 0;
  let points = 0;
  let number = 0;
  for (const match of sourceLines(text)) {
    number++;
    const line = match[0];
    const indent = line.search(/[^ \t]|$/);
    const blank = indent === line.length || line[indent] === '\n';
    for (const part of chunks(line, maxPoints)) {
      if (part.isolated || lines === maxLines || points + part.points > maxPoints) {
        lines = 0;
        points = 0;
      }
      yield {
        first: lines === 0,
        number,
        start: match.index + part.start,
        end: match.index + part.end,
        indentEnd: match.index + indent,
        blank,
      };
      if (!part.isolated) {
        lines++;
        points += part.points;
      }
    }
  }
}

export function segmentCount(text: string, limits: Partial<Limits> = {}) {
  let count = 0;
  let counted = false;
  for (const part of sourceParts(text, limits)) {
    if (part.first) counted = false;
    if (!counted && (!part.blank || part.end > part.indentEnd)) {
      count++;
      counted = true;
    }
  }
  return count;
}

type LineBounds = Readonly<{ start: number; end: number; indentEnd: number; blank: boolean }>;

function bodyStart(part: LineBounds, { typeIndent, enterLines }: LayoutOptions) {
  if (part.blank && enterLines !== 'all') return part.end;
  if (!part.blank && typeIndent) return part.start;
  return Math.min(part.end, Math.max(part.start, part.indentEnd));
}

export function* sourceLayout(text: string, options: LayoutOptions) {
  for (const part of sourceParts(text, options)) {
    yield { ...part, bodyStart: bodyStart(part, options) };
  }
}

export async function checkpointKey(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return `v3:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
