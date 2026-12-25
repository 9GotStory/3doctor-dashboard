import type { ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';

export interface Segment {
  label: string;
  count: number;
  color: string;
}

/** One whole split in parts, in text and as a bar. Bars under each other share a 0–100% scale. */
export function SegmentedBar({
  title,
  segments,
  children,
}: {
  title: string;
  segments: readonly Segment[];
  /** A note under the figures. */
  children?: ReactNode;
}) {
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  return (
    <div>
      <p className="text-[15px] font-semibold">{keepWords(title)}</p>
      <div
        aria-hidden="true"
        className="my-2 flex h-5 gap-px overflow-hidden rounded-md bg-kram-track"
      >
        {segments
          .filter((s) => s.count > 0)
          .map((s) => (
            <span key={s.label} style={{ flex: `${s.count} 0 3px`, backgroundColor: s.color }} />
          ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
        {segments.map((s) => (
          <li key={s.label} className="flex items-baseline gap-2">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-[3px]"
              style={{ backgroundColor: s.color }}
            />
            <span>
              {keepWords(`${s.label} ${formatCount(s.count)} คน`)}
              {total > 0 && (
                <span className="text-kram-soft">
                  {' '}
                  {keepWords(`(ร้อยละ ${((s.count / total) * 100).toFixed(1)})`)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
