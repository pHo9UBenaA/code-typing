export function newLesson(target) {
  return {
    target: [...target],
    length: 0,
    utf16Length: 0,
    differences: null,
    inputs: 0,
    mistakes: 0,
    corrections: 0,
    started: null,
    complete: false,
  };
}

// Correct characters already exist in the target. Only native edits outside our
// control (including IME updates) require reconstructing the field value.
export function typedText({ target, length, differences }) {
  const points = target.slice(0, length);
  for (let node = differences; node; node = node.previous) points[node.index] = node.value;
  return points.join('');
}

function removeLast({ target, length, differences, utf16Length, inputs, corrections }) {
  const index = length - 1;
  const wrong = differences?.index === index;
  const removed = wrong ? differences.value : target[index];
  return {
    length: index,
    utf16Length: utf16Length - removed.length,
    differences: wrong ? differences.previous : differences,
    inputs: inputs + 1,
    corrections: corrections + 1,
  };
}

function append(lesson, text) {
  let { differences, length, mistakes } = lesson;
  for (const value of text) {
    if (value !== lesson.target[length]) {
      differences = { index: length, value, previous: differences };
      mistakes++;
    }
    length++;
  }
  return {
    length,
    utf16Length: lesson.utf16Length + text.length,
    differences,
    mistakes,
    inputs: lesson.inputs + (length - lesson.length),
  };
}

export function editLesson(lesson, edit, now) {
  if (lesson.complete || edit === '' || (edit === null && !lesson.length)) return lesson;
  const next = edit === null ? removeLast(lesson) : append(lesson, edit);
  return {
    ...lesson,
    ...next,
    started: lesson.started ?? now,
    complete: next.length === lesson.target.length && !next.differences,
  };
}
