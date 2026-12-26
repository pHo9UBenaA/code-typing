export function newLesson(target) {
  return {
    target: [...target],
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

function pointCount(text) {
  return [...text].length;
}

export function pointIndex(lesson, offset) {
  return lesson.length - pointCount(lesson.text.slice(offset));
}

export function editLesson(lesson, edit, now, start = lesson.text.length, end = start) {
  if (lesson.complete || edit === '') return lesson;
  if (edit === null && start === end) {
    if (!start) return lesson;
    start -= lesson.text.codePointAt(start - 2) > 0xffff ? 2 : 1;
  }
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
