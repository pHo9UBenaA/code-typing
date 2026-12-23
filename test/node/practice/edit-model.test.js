import fc from 'fast-check';
import { expect, it } from 'vitest';
import { editLesson, newLesson, typedText } from '../../../src/practice/lesson.js';

// The reference editor stores text, not an array of key events. Count inserted
// characters from the final length and the number of successful deletions.
function command(edit) {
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
            const position = Array.from(model.text).length;
            if (point !== Array.from(model.target)[position]) model.errors++;
            model.text += point;
          }
        }
      }
      if (before !== model.text) model.started ??= now;
      actual.lesson = editLesson(actual.lesson, edit, now);
      expect(typedText(actual.lesson)).toBe(model.text);
      expect(actual.lesson).toMatchObject({
        target: [...model.target],
        length: [...model.text].length,
        utf16Length: model.text.length,
        inputs: [...model.text].length + 2 * model.removed,
        corrections: model.removed,
        mistakes: model.errors,
        started: model.started,
        complete: model.text === model.target,
      });
    },
  };
}

it('matches a text editor after every commit, correction and late input', () => {
  const extended = process.env.EXTENDED_TESTS === '1';
  const target = fc.constantFrom('a', 'ab', '猫🐈', 'a\n');
  const edits = fc.constantFrom(null, '', 'a', 'b', 'ab', '猫🐈', 'ab🐈', '\n');
  const commands = fc.commands([edits.map(command)], { maxCommands: extended ? 80 : 16 });
  fc.assert(
    fc.property(target, commands, (target, commands) => {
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
