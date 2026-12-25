import { keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';

/** Legend of bars with a "today" line and a marker for last year's result. */
export function PaceLegend({
  done,
  fill = '#2b3f86',
  year,
  previousYear,
}: {
  /** What the filled part of a bar shows. */
  done: string;
  fill?: string;
  year: FiscalYearProgress;
  /** `null` when no bar has a marker. */
  previousYear: string | null;
}) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3 w-5 rounded-full" style={{ background: fill }} />
        {keepWords(done)}
      </li>
      {year.isRunning && (
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#d97706]" />
          {keepWords('วันนี้ ปีงบประมาณผ่านไปแล้วร้อยละ')}{' '}
          {year.elapsedPercent < 1
            ? year.elapsedPercent.toFixed(1)
            : Math.round(year.elapsedPercent)}
        </li>
      )}
      {previousYear !== null && (
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border-2 border-kram-ink bg-white"
          />
          {keepWords(`ผลงานเมื่อสิ้นปีงบประมาณ ${previousYear}`)}
        </li>
      )}
    </ul>
  );
}
