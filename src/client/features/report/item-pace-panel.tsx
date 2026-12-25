import { lazy } from 'react';
import { keepWords } from '@/features/overview/format';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { itemPaceChartHeight, type ItemPace } from './item-pace';
import { LazyChart } from './lazy-chart';

const ItemPaceChart = lazy(() =>
  import('./item-pace-chart').then((m) => ({ default: m.ItemPaceChart })),
);

function describeChart(items: readonly ItemPace[], previousYear: string): string {
  return items
    .map((item) => {
      const now = `${item.name} ร้อยละ ${item.percent.toFixed(1)}`;
      return item.previousPercent === null
        ? now
        : `${now} สิ้นปีงบประมาณ ${previousYear} ทำได้ร้อยละ ${item.previousPercent.toFixed(1)}`;
    })
    .join(', ');
}

/** The share of volunteers who did each item, with its legend and what the "today" line means. */
export function ItemPacePanel({
  items,
  total,
  year,
  budgetYear,
}: {
  items: readonly ItemPace[];
  total: number;
  year: FiscalYearProgress;
  budgetYear: string;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const previousYear = String(Number(budgetYear) - 1);
  const hasPrevious = items.some((i) => i.previousPercent !== null);

  return (
    <>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-5 rounded-full bg-kram-fill" />
          สัดส่วน อสม. ที่ทำแล้ว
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
        {hasPrevious && (
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border-2 border-kram-ink bg-white"
            />
            {keepWords(`ผลงานเมื่อสิ้นปีงบประมาณ ${previousYear}`)}
          </li>
        )}
      </ul>
      <div className="mt-2">
        <LazyChart height={itemPaceChartHeight(items.length)}>
          <div
            role="img"
            aria-label={`สัดส่วน อสม. ที่ทำแต่ละรายการแล้ว: ${describeChart(items, previousYear)}`}
          >
            <ItemPaceChart
              items={items}
              total={total}
              progress={year}
              previousYear={previousYear}
              wide={wide}
            />
          </div>
        </LazyChart>
      </div>
      {year.isRunning && (
        <p className="mt-1 max-w-[95ch] text-sm text-kram-soft">
          เส้นวันนี้ถือว่างานกระจายเท่ากันตลอดปี ใช้ดูจังหวะของงานเท่านั้น ไม่ใช่เป้าหมายที่ทางการกำหนด
        </p>
      )}
    </>
  );
}
