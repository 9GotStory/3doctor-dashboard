import { lazy, Suspense, type ReactNode } from 'react';
import { useKeptState } from '@/hooks/use-kept-state';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatUnitName } from '@/lib/unit';
import type { DashboardOverviewResponse, DashboardOverviewUnitRow } from '@/types/api';
import {
  describeDataDates,
  formatCount,
  formatDataDateTime,
  keepWords,
  NO_DATA_LABEL,
} from '../format';
import { buildVerdict, type FiscalYearProgress } from '../pace';
import { startWords } from '../volunteer-start';
import { buildPaceRows, paceChartHeight, type PaceRow } from './pace-rows';

// Recharts is most of this tab's JavaScript; the verdict and the counts must not wait for it
const PaceChart = lazy(() => import('./pace-chart').then((m) => ({ default: m.PaceChart })));

function describeChart(
  rows: readonly PaceRow[],
  progress: FiscalYearProgress,
  previousYear: string,
): string {
  const figures = rows
    .filter((row) => row.kind !== 'gap')
    .map((row) => {
      const figure =
        row.percent === null
          ? `${row.name} ${NO_DATA_LABEL}`
          : `${row.name} ร้อยละ ${row.percent.toFixed(1)} (${row.note})`;
      return row.previousPercent == null
        ? figure
        : `${figure} สิ้นปี ${previousYear} ทำได้ร้อยละ ${row.previousPercent.toFixed(1)}`;
    });
  const elapsed = progress.isRunning
    ? ` ขณะนี้เวลาผ่านไปแล้วร้อยละ ${Math.round(progress.elapsedPercent)}`
    : '';
  return `ความคืบหน้าของงานเทียบกับเวลาของปีงบประมาณ${elapsed}: ${figures.join(', ')}`;
}

export function PaceHeader({
  data,
  progress,
  onlyUnit,
  namesUnit,
  hasOtherUnits,
  previous,
  previousYear,
  controls,
}: {
  data: DashboardOverviewResponse;
  progress: FiscalYearProgress;
  /** Set when one service unit is on view. */
  onlyUnit: DashboardOverviewUnitRow | undefined;
  /** Say which unit it is. */
  namesUnit: boolean;
  /** The area has units without data as well. */
  hasOtherUnits: boolean;
  previous: DashboardOverviewResponse['totals'] | undefined;
  previousYear: string;
  controls?: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const [showItems, setShowItems] = useKeptState('paceItems', wide);
  const { totals } = data;
  // Several units keep the words of a running year, like their table below (#173)
  const words = startWords(progress.isRunning || !onlyUnit);
  const rows = buildPaceRows(totals, previous, showItems, words);
  const verdict = buildVerdict(
    {
      elderly: totals.elderlyCoveragePercent,
      ncds: totals.ncdsAvgPercent,
      carb: totals.carbAvgPercent,
    },
    progress,
  );
  const latest = formatDataDateTime(data.updatedAt);
  const hasItems = totals.ncdsTotal > 0 || totals.carbTotal > 0;

  return (
    <section aria-label="ความคืบหน้าของงาน" className="bg-kram text-white">
      <div className="mx-auto max-w-[1240px] px-3.5 pb-7 pt-5 sm:px-6 lg:pt-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 basis-full text-[22px] font-semibold leading-normal lg:flex-1 lg:text-[30px]">
            <span className="mb-0.5 block text-base font-medium text-kram-pale lg:text-xl">
              {progress.isRunning
                ? `ปีงบประมาณ ${data.budgetYear} ผ่านไปแล้ว ${progress.elapsedDays} จาก ${progress.totalDays} วัน`
                : `ผลงานเมื่อสิ้นปีงบประมาณ ${data.budgetYear}`}{' '}
            </span>
            {verdict.map((part) => (
              <span key={part} className="inline-block">
                {keepWords(part)}
                {part.endsWith(' ') && '\u00a0'}
              </span>
            ))}
          </h2>
          {controls}
        </div>
        <p className="mt-1.5 text-[15px] text-kram-pale">
          {keepWords(
            [
              ...(onlyUnit && namesUnit
                ? [
                    `ตำบลที่เลือกมี${hasOtherUnits ? 'ข้อมูลของ' : ''}หน่วยบริการแห่งเดียวคือ ${formatUnitName(onlyUnit.unitName)}`,
                  ]
                : []),
              ...(latest ? [`ข้อมูลวันที่ ${latest}`] : []),
              ...describeDataDates(data.moduleUpdatedAt, data.updatedAt),
            ].join(' '),
          )}
        </p>

        <div className="mt-5 min-w-0" style={{ minHeight: paceChartHeight(rows) }}>
          <ChunkErrorBoundary
            fallback={
              <p className="py-6 text-[15px]">
                โหลดกราฟไม่สำเร็จ{' '}
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="min-h-10 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  โหลดหน้านี้ใหม่
                </button>
              </p>
            }
          >
            <div role="img" aria-label={describeChart(rows, progress, previousYear)}>
              <Suspense fallback={null}>
                <PaceChart
                  rows={rows}
                  progress={progress}
                  previousYear={previousYear}
                  wide={wide}
                />
              </Suspense>
            </div>
          </ChunkErrorBoundary>
        </div>

        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 text-sm text-kram-pale">
          <p>{previous && keepWords(`วงกลมคือผลงานเมื่อสิ้นปีงบประมาณ ${previousYear}`)}</p>
          {hasItems && (
            <button
              type="button"
              aria-expanded={showItems}
              onClick={() => setShowItems(!showItems)}
              className="min-h-10 rounded-sm text-white underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {showItems ? 'ซ่อนแต่ละรายการ' : 'แสดงแต่ละรายการ'}
            </button>
          )}
        </div>

        <ul className="mt-2.5 text-[15px] text-kram-pale lg:hidden">
          {totals.elderlyCoveragePercent !== null && (
            <li>
              {keepWords(words.waiting)}{' '}
              <b className="font-semibold text-white">{formatCount(totals.elderlyWait)}</b> คน
            </li>
          )}
          {totals.ncdsTotal > 0 && (
            <li>
              อสม. ที่{words.notStarted}งาน NCDs{' '}
              <b className="font-semibold text-white">{formatCount(totals.ncdsNotStarted)}</b> คน
            </li>
          )}
          {totals.carbTotal > 0 && (
            <li>
              {keepWords(`อสม. ที่${words.notStarted}งานนับคาร์บ`)}{' '}
              <b className="font-semibold text-white">{formatCount(totals.carbNotStarted)}</b> คน
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
