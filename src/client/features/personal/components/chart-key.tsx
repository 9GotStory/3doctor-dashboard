import type { ReactNode } from 'react';
import { keepWords } from '@/features/overview/format';

/** What the colours of a chart mean. */
export function ChartKey({
  items,
  children,
}: {
  items: ReadonlyArray<{ name: string; color: string; edge?: string }>;
  /** How to read the rest of the chart. */
  children?: ReactNode;
}) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
      {items.map(({ name, color, edge = color }) => (
        <li key={name} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-3 flex-none rounded-[3px] border"
            style={{ backgroundColor: color, borderColor: edge }}
          />
          {keepWords(name)}
        </li>
      ))}
      {children && <li>{children}</li>}
    </ul>
  );
}
