import type { CSSProperties } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import type { RankedRow } from '../vulnerable';

const ROW =
  'grid min-h-10 w-full gap-x-4 gap-y-1 px-2 py-2 text-left text-[15px] lg:grid-cols-[210px_minmax(0,1fr)] lg:items-center lg:py-1.5';

/** The bar with its figures: behind its end where there is room, else above and below it. */
function Row({ row, most }: { row: RankedRow; most: number }) {
  const share = most > 0 ? row.count / most : 0;
  const count = `${formatCount(row.count)} คน`;
  return (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span>{keepWords(row.name)}</span>
        <span className="whitespace-nowrap font-semibold lg:hidden">{count}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:flex-nowrap">
        {row.count > 0 && (
          <span
            aria-hidden="true"
            className="h-3 w-[calc(100%*var(--share))] min-w-1 flex-none rounded-[3px] bg-kram lg:h-4 lg:w-[calc((100%-400px)*var(--share))]"
            style={{ '--share': share } as CSSProperties}
          />
        )}
        <span className="hidden whitespace-nowrap font-semibold lg:inline">{count}</span>
        {row.note && (
          <span className="basis-full text-sm text-kram-soft lg:basis-auto">
            {keepWords(row.note)}
          </span>
        )}
      </span>
    </>
  );
}

/** Head counts from the largest down. A row is one button as wide as the chart. */
export function RankedBars<T extends RankedRow>({
  rows,
  label,
  most,
  onOpen,
  canOpen = () => onOpen !== undefined,
}: {
  rows: readonly T[];
  label: string;
  /** The count that fills the width. */
  most: number;
  /** Without it no row is a button. */
  onOpen?: (row: T) => void;
  canOpen?: (row: T) => boolean;
}) {
  return (
    <ul aria-label={label} className="-mx-2">
      {rows.map((row) => (
        <li key={row.code}>
          {canOpen(row) ? (
            <button
              type="button"
              onClick={() => onOpen?.(row)}
              className={`${ROW} rounded-md hover:bg-kram-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
            >
              <Row row={row} most={most} />
            </button>
          ) : (
            <div className={ROW}>
              <Row row={row} most={most} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
