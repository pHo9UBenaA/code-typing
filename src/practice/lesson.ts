export type Lesson = Readonly<{
  target: readonly string[];
  text: string;
  length: number;
  matched: number;
  inputs: number;
  mistakes: number;
  corrections: number;
  started: number | null;
  complete: boolean;
}>;

export function newLesson(target: string): Lesson {
  return {
    target: Array.from(target),
    text: '',
    length: 0,
    matched: 0,
    inputs: 0,
    mistakes: 0,
    corrections: 0,
    started: null,
    complete: false,
  };
}

function pointCount(text: string) {
  return Array.from(text).length;
}

function previousPointStart(text: string, end: number) {
  const point = text.codePointAt(end - 2);
  return end - (point !== undefined && point > 0xffff ? 2 : 1);
}

export function pointIndex(lesson: Lesson, offset: number) {
  return lesson.length - pointCount(lesson.text.slice(offset));
}

export function editLesson(
  lesson: Lesson,
  edit: string | null,
  now: number,
  selectionStart = lesson.text.length,
  end = selectionStart
): Lesson {
  if (lesson.complete || edit === '') return lesson;
  const backspace = edit === null && selectionStart === end;
  if (backspace && !end) return lesson;
  const start = backspace ? previousPointStart(lesson.text, end) : selectionStart;
  const insert = edit ?? '';
  const before = lesson.text.slice(0, start);
  const after = lesson.text.slice(end);
  const removed = pointCount(lesson.text.slice(start, end));
  const added = pointCount(insert);
  const length = lesson.length + added - removed;
  const position = pointIndex(lesson, start);
  let matched = lesson.matched;
  if (position <= matched) {
    matched = position;
    for (const point of insert + after) {
      if (point !== lesson.target[matched]) break;
      matched++;
    }
  }
  // A shifted suffix is not evidence of additional typing errors.
  const newMistake = position <= lesson.matched && matched < position + added;
  return {
    ...lesson,
    text: before + insert + after,
    length,
    matched,
    inputs: lesson.inputs + added + removed,
    mistakes: lesson.mistakes + Number(newMistake),
    corrections: lesson.corrections + removed,
    started: lesson.started ?? now,
    complete: matched === length && length === lesson.target.length,
  };
}
