import type { Translate } from '../../i18n/locale.ts';
import type { SegmentRange } from '../../practice/options.ts';

type Props = Readonly<{
  segments: readonly SegmentRange[];
  index: number;
  label: (segment: SegmentRange, index: number) => string;
  onSelect: (index: number) => void;
  t: Translate;
}>;

// A one-byte target per segment can produce 2^20 choices. Two levels bound
// both native selects to 2^10 options without changing visible numbering.
const rangeSize = 1024;

export function SegmentPicker({ segments, index, label, onSelect, t }: Props) {
  const range = Math.floor(index / rangeSize);
  const start = range * rangeSize;
  const ranges = Math.ceil(segments.length / rangeSize);
  return (
    <>
      {ranges > 1 && (
        <label>
          <span>{t('Segment range')}</span>
          <select
            id="segment-range"
            onChange={(e) => onSelect(e.currentTarget.selectedIndex * rangeSize)}
          >
            {Array.from({ length: ranges }, (_, i) => (
              <option key={i} selected={i === range}>
                {i * rangeSize + 1}–{Math.min((i + 1) * rangeSize, segments.length)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span>{t('Segment')}</span>
        <select
          id="segment"
          disabled={!segments.length}
          onChange={(e) => onSelect(start + e.currentTarget.selectedIndex)}
        >
          {segments.slice(start, start + rangeSize).map((segment, i) => (
            <option key={segment.sourceIndex} selected={start + i === index}>
              {label(segment, start + i)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
