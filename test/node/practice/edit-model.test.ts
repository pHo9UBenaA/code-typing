import fc from 'fast-check';
import { expect, it } from 'vitest';
import { editLesson, newLesson, type Lesson } from '../../../src/practice/lesson.ts';

type Model = {
  target: string;
  text: string;
  started: number | null;
  removed: number;
  errors: number;
};
type Editor = { lesson: Lesson; tick: number };

// The reference editor stores text, not an array of key events. Count inserted
// characters from the final length and the number of successful deletions.
function command(edit: string | null): fc.Command<Model, Editor> {
  return {
    check: () => true,
    toString: () => JSON.stringify(edit),
    run(model, actual) {
      const now = actual.tick++;
      const before = model.text;
      if (before !== model.target) {
        if (edit === null && before) {
          model.text = before.replace(/.$/su, '');
          model.removed++;
        } else if (edit) {
          for (const point of edit) {
            const aligned = model.target.startsWith(model.text);
            model.text += point;
            if (aligned && !model.target.startsWith(model.text)) model.errors++;
          }
        }
      }
      if (before !== model.text) model.started ??= now;
      actual.lesson = editLesson(actual.lesson, edit, now);
      expect(actual.lesson.text).toBe(model.text);
      const points = Array.from(model.text);
      const target = Array.from(model.target);
      const mismatch = points.findIndex((point, i) => point !== target[i]);
      expect(actual.lesson).toMatchObject({
        target,
        length: points.length,
        matched: mismatch < 0 ? points.length : mismatch,
        inputs: points.length + 2 * model.removed,
        corrections: model.removed,
        mistakes: model.errors,
        started: model.started,
        complete: model.text === model.target,
      });
    },
  };
}

it('edits arbitrary ranges without splitting code points or changing the original lesson', () => {
  const point = fc.constantFrom('a', 'b', '🐈', '\n', '\uffff');
  const text = fc.array(point, { maxLength: 15 });
  fc.assert(
    fc.property(text, text, fc.nat(), fc.nat(), (prefix, insert, left, right) => {
      const target = [...prefix, '!'];
      const original = editLesson(newLesson(target.join('')), prefix.join(''), 1);
      const start = left % (prefix.length + 1);
      const end = start + (right % (prefix.length - start + 1));
      const offset = (index: number) => prefix.slice(0, index).join('').length;
      const edited = editLesson(original, insert.join('') || null, 2, offset(start), offset(end));
      const from = !insert.length && start === end ? Math.max(0, start - 1) : start;
      const expected = prefix.toSpliced(from, end - from, ...insert);
      const mismatch = expected.findIndex((value, index) => value !== target[index]);
      expect(edited).toMatchObject({
        text: expected.join(''),
        length: expected.length,
        matched: mismatch < 0 ? expected.length : mismatch,
        inputs: prefix.length + insert.length + end - from,
        corrections: end - from,
      });
      expect(original.text).toBe(prefix.join(''));
    })
  );
});

it('matches a text editor after every commit, correction and late input', () => {
  const extended = process.env.EXTENDED_TESTS === '1';
  const targets = fc.constantFrom('a', 'ab', '猫🐈', 'a\n');
  const edits = fc.constantFrom(null, '', 'a', 'b', 'ab', '猫🐈', 'ab🐈', '\n');
  const sequences = fc.commands([edits.map(command)], { maxCommands: extended ? 80 : 16 });
  fc.assert(
    fc.property(targets, sequences, (target, commands) => {
      fc.modelRun(
        () => ({
          model: { target, text: '', started: null, errors: 0, removed: 0 },
          real: { lesson: newLesson(target), tick: 0 },
        }),
        commands
      );
    }),
    { numRuns: extended ? 500 : 50 }
  );
});
