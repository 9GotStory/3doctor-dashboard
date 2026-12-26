import { keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';

/** The caution about the "today" line, for the notes of a page that draws one. */
export const PACE_NOTE =
  'เส้นวันนี้แสดงเวลาที่ผ่านไปของปีงบประมาณ โดยถือว่างานกระจายเท่ากันตลอดปี ใช้ดูจังหวะของงานเท่านั้น ไม่ใช่เป้าหมายที่ทางการกำหนด';

/** Legend of bars with a "today" line and a marker for last year's result. */
export function PaceLegend({
  done,
  fill = '#2b3f86',
  year,
  previousYear,
  marker = '',
}: {
  /** What the filled part of a bar shows. */
  done: string;
  fill?: string;
  /** `null` when the bars are not measured against it. */
  year: FiscalYearProgress | null;
  /** `null` when no bar has a marker. */
  previousYear: string | null;
  /** What the marker shows, when it is not the same as `done`. */
  marker?: string;
}) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-3 w-5 rounded-full" style={{ background: fill }} />
        {keepWords(done)}
      </li>
      {year?.isRunning && (
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#d97706]" />
          วันนี้
        </li>
      )}
      {previousYear !== null && (
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border-2 border-kram-ink bg-white"
          />
          {keepWords(`${marker}สิ้นปีงบประมาณ ${previousYear}`)}
        </li>
      )}
    </ul>
  );
}
