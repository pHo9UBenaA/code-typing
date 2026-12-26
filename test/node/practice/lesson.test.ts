import { expect, it } from 'vitest';
import fc from 'fast-check';
import { newLesson, editLesson } from '../../../src/practice/lesson.ts';

it('counts committed edits through the first full match', () => {
  let lesson = newLesson('ab');
  expect(editLesson(lesson, null, 0)).toBe(lesson);
  expect(editLesson(lesson, '', 0)).toBe(lesson);
  lesson = editLesson(lesson, 'ax', 10);
  expect(lesson).toMatchObject({ complete: false, inputs: 2, mistakes: 1, started: 10 });
  lesson = editLesson(lesson, null, 15);
  lesson = editLesson(lesson, 'b', 20);
  expect(lesson).toMatchObject({
    complete: true,
    inputs: 4,
    mistakes: 1,
    corrections: 1,
    started: 10,
  });
  expect(editLesson(lesson, 'more', 25)).toBe(lesson);
});

it('can finish by deleting an extra code point after an IME commit', () => {
  const pending = editLesson(newLesson('ab'), 'ab🐈', 0);
  expect(pending).toMatchObject({ complete: false, mistakes: 1, inputs: 3 });
  expect(editLesson(pending, null, 5)).toMatchObject({
    complete: true,
    started: 0,
    corrections: 1,
  });
});

it('backspaces one point between a BMP boundary character and a surrogate pair', () => {
  const lesson = editLesson(newLesson('\uffff🐈'), '\uffffx🐈', 1);
  expect(editLesson(lesson, null, 2, 2)).toMatchObject({ text: '\uffff🐈', complete: true });
});

it('counts corrections independently of mistakes for arbitrary Unicode targets', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'binary', minLength: 1 }), (target) => {
      let lesson = editLesson(newLesson(target + '!'), target, 1);
      for (const _ of target) lesson = editLesson(lesson, null, 2);
      lesson = editLesson(lesson, target + '!', 3);
      expect(lesson).toMatchObject({
        complete: true,
        corrections: Array.from(target).length,
        mistakes: 0,
        inputs: 3 * Array.from(target).length + 1,
      });
    })
  );
});
