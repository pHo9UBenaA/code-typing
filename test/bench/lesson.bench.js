import { test } from 'vitest';
import { editLesson, newLesson } from '../../src/practice/lesson.js';

for (const length of [100, 1_000, 10_000]) {
  test(`insert one character after ${length} typed characters`, async ({ bench }) => {
    const prefix = 'a'.repeat(length);
    // Keep Vitest's module export getter outside the timed callback.
    const edit = editLesson;
    const lesson = edit(newLesson(`${prefix}bc`), prefix, 0);

    await bench('editLesson', () => edit(lesson, 'b', 1)).run();
  });
}
