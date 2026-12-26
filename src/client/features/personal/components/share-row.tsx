import { describeShare, keepWords } from '@/features/overview/format';
import { COLUMN_COLORS } from './chart-colors';

/** One share on a track from 0 to 100, to stand in a list. Name and figure are above it if narrow. */
export function ShareRow({
  name,
  percent,
  count,
  columns,
}: {
  name: string;
  /** `null`: too little for a share, so the count alone. */
  percent: number | null;
  /** The count behind the share, `8 จาก 40 คน`. */
  count: string;
  /** Tailwind class with the widths of the three columns, from `xl` up. */
  columns: string;
}) {
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 text-[15px] xl:items-center ${columns}`}
    >
      <span>{keepWords(name)}</span>
      {percent !== null && (
        <span
          aria-hidden="true"
          className="order-last col-span-2 h-2.5 rounded-[3px] bg-kram-track xl:order-none xl:col-span-1"
        >
          <span
            className="block h-full rounded-[3px]"
            style={{ width: `${percent}%`, backgroundColor: COLUMN_COLORS.marked }}
          />
        </span>
      )}
      <span className="text-right xl:col-start-3 xl:text-left">
        {percent !== null && (
          <span className="font-semibold">{keepWords(describeShare(percent))} </span>
        )}
        <span className="whitespace-nowrap text-sm text-kram-soft">{keepWords(count)}</span>
      </span>
    </li>
  );
}
