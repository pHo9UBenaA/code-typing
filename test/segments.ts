import { planSegments, type SyntaxRange } from '../src/practice/options.ts';
import type { LayoutOptions } from '../src/practice/source.ts';

// Exercise the same lazy projection as the screen, including source ranges
// with no target, to check that concatenating the display recovers the file.
export function projectSegments(
  text: string,
  ranges: readonly SyntaxRange[],
  options?: LayoutOptions
) {
  const plan = planSegments(text, ranges, options);
  return plan.ranges.map((part) => {
    const { target, runs } = plan.open(part);
    return { ...part, target, display: runs.map((run) => run.text).join('') };
  });
}

export const splitSource = (text: string, options?: LayoutOptions) =>
  projectSegments(text, [], options);
