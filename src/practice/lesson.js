export function newLesson(target) {
  return {
    target: [...target],
    typed: [],
    inputs: 0,
    mistakes: 0,
    corrections: 0,
    started: null,
    complete: false,
  };
}

export function editLesson(lesson, edit, now) {
  if (lesson.complete) return lesson;
  const backspace = edit === null;
  const inserted = backspace ? [] : [...edit];
  if (backspace ? !lesson.typed.length : !inserted.length) return lesson;
  const typed = backspace ? lesson.typed.slice(0, -1) : lesson.typed.concat(inserted);
  const errors = inserted.filter((char, i) => char !== lesson.target[lesson.typed.length + i]);
  return {
    ...lesson,
    typed,
    started: lesson.started ?? now,
    inputs: lesson.inputs + (backspace ? 1 : inserted.length),
    mistakes: lesson.mistakes + errors.length,
    corrections: lesson.corrections + Number(backspace),
    complete:
      typed.length === lesson.target.length && typed.every((char, i) => char === lesson.target[i]),
  };
}
