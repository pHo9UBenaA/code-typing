import { existsSync } from 'node:fs';
import { test } from 'vitest';
import { editLesson, newLesson } from '../../src/practice/lesson.js';

for (const length of [100, 1_000, 10_000]) {
  test(`insert one character after ${length} typed characters`, async ({ bench }) => {
    const prefix = 'a'.repeat(length);
    // Keep Vitest's module export getter outside the timed callback.
    const edit = editLesson;
    const lesson = edit(newLesson(`${prefix}bc`), prefix, 0);

    const path = `.tools/bench/insert-${length}.json`;
    const current = bench('editLesson', { writeResult: path }, () => edit(lesson, 'b', 1));
    const options = { time: 250, warmupTime: 100 };
    if (existsSync(path)) await bench.compare(bench.from('previous', path), current, options);
    else await current.run(options);
  });
}
