import { assert, expect, it } from 'vitest';
import fc from 'fast-check';
import { planSegments } from '../../../src/practice/options.ts';

it('opens only the chosen source range, preserving its original line and segment numbers', () => {
  const text = '  🐈xy\n   z\n';
  const plan = planSegments(text, [], { maxPoints: 2, maxLines: 1 });
  expect(plan.segments.map(({ sourceIndex }) => sourceIndex)).toEqual([1, 2, 4, 5]);
  const part = plan.segments.at(-2);
  assert.isDefined(part);
  expect(part).toMatchObject({ firstLine: 2, lastLine: 2 });
  expect(plan.open(part)).toEqual({
    runs: [
      { text: ' ', skipped: true },
      { text: 'z', skipped: false },
    ],
    target: 'z',
  });
});

it('reproduces a normalized source exactly when every segment has a target', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('a', '🐈', 'b', '\n', 'xyz')),
      fc.integer({ min: 1, max: 10 }),
      fc.integer({ min: 1, max: 20 }),
      (parts, maxLines, maxPoints) => {
        const text = parts.join('');
        const plan = planSegments(text, [], {
          maxLines,
          maxPoints,
          typeIndent: true,
          enterLines: 'all',
        });
        expect(plan.segments.map((part) => plan.open(part).target).join('')).toBe(text);
      }
    )
  );
});
