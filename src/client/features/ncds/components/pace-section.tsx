import { lazy, type ReactNode } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { describeItemPace, itemPaceChartHeight, type ItemPace } from '../progress';
import type { CareComparison } from '../care';
import { CareComparisons } from './care-comparisons';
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

export function PaceSection({
  items,
  total,
  year,
  budgetYear,
  comparisons,
  careNotice,
}: {
  /** `null` when ฐานข้อมูล อสม. has nothing to compare with; `careNotice` then says why. */
  comparisons: readonly CareComparison[] | null;
  careNotice: ReactNode;
  items: readonly ItemPace[];
  total: number;
  year: FiscalYearProgress;
  budgetYear: string;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const previousYear = String(Number(budgetYear) - 1);
  const hasPrevious = items.some((i) => i.previousPercent !== null);

  return (
    <section aria-labelledby="ncds-pace-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-pace-heading" className="text-xl font-semibold lg:text-2xl">
        {year.isRunning
          ? 'งานแต่ละรายการคืบหน้าทันกับเวลาที่ผ่านไปหรือไม่'
          : `งานแต่ละรายการทำได้เท่าใดเมื่อสิ้นปีงบประมาณ ${budgetYear}`}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeItemPace(items, year))}</p>

      <div className="mt-4 rounded-xl border border-kram-rule bg-white xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-5 rounded-full bg-kram-fill" />
              สัดส่วน อสม. ที่ทำแล้ว
            </li>
            {year.isRunning && (
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#d97706]" />
                วันนี้ ปีงบประมาณผ่านไปแล้วร้อยละ{' '}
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
                ผลงานเมื่อสิ้นปีงบประมาณ {previousYear}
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
        </div>
        <div className="border-t border-kram-rule px-4 py-4 sm:px-6 xl:border-l xl:border-t-0">
          <h3 className="text-[17px] font-semibold">เทียบกับผู้ที่อยู่ในความดูแลของ อสม.</h3>
          {comparisons ? <CareComparisons comparisons={comparisons} /> : careNotice}
        </div>
      </div>
    </section>
  );
}
