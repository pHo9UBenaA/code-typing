import { planSegments } from '../src/practice/options.js';

// Exercise the same lazy projection as the screen, including source ranges
// with no target, to check that concatenating the display recovers the file.
export function projectSegments(text, ranges, options) {
  const plan = planSegments(text, ranges, options);
  return plan.ranges.map((part) => {
    const { target, runs } = plan.open(part);
    return { ...part, target, display: runs.map((run) => run.text).join('') };
  });
}

export const splitSource = (text, options) => projectSegments(text, [], options);
