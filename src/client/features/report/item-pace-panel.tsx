import { lazy } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { itemPaceChartHeight, type ItemPace } from './item-pace';
import { LazyChart } from './lazy-chart';
import { PaceLegend } from './pace-legend';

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
      <PaceLegend
        done="สัดส่วน อสม. ที่ทำแล้ว"
        year={year}
        previousYear={hasPrevious ? previousYear : null}
      />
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
