import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { budgetYearsQueryOptions } from '@/features/sync/queries';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { OverviewTrendChart } from './components/overview-trend-chart';
import { PaceHeader } from './components/pace-header';
import { UnitDetail, type DrilldownModuleTab } from './components/unit-detail';
import { UnitRoster } from './components/unit-roster';
import { buildOverviewExportRows } from './export-rows';
import { getFiscalYearProgress } from './pace';
import { dashboardOverviewQueryOptions } from './queries';

export type { DrilldownModuleTab };

const CONTENT = 'mx-auto max-w-[1240px] px-3.5 sm:px-6';

function OverviewSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">กำลังโหลดภาพรวม…</span>
      <div className="bg-kram">
        <div className={`${CONTENT} space-y-4 pb-7 pt-8 motion-safe:animate-pulse`}>
          <div className="h-7 w-2/5 rounded-lg bg-kram-line" />
          <div className="h-10 w-4/5 rounded-lg bg-kram-line" />
          <div className="h-[330px] rounded-xl bg-kram-line/50" />
        </div>
      </div>
      <div className={`${CONTENT} pt-8`}>
        <div className="h-96 rounded-xl border border-kram-rule bg-white" />
      </div>
    </div>
  );
}

export function OverviewDashboard({
  budgetYear,
  tambons,
  units,
  compareYear,
  onCompareYearChange,
  onDrillDown,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  compareYear: string | null;
  onCompareYearChange: (year: string | null) => void;
  onDrillDown?: (unitCode: string, targetTab: DrilldownModuleTab) => void;
}) {
  const { data, isLoading, isPlaceholderData, error, refetch } = useQuery({
    ...dashboardOverviewQueryOptions(budgetYear, tambons, units),
    // Keeps the chosen sort, filter and open row while another area or year loads
    placeholderData: keepPreviousData,
  });
  const { data: budgetYearsData } = useQuery(budgetYearsQueryOptions);
  const [exporting, setExporting] = useState(false);

  const currentYear = budgetYear ?? data?.budgetYear ?? '';

  // Only an earlier year can be shown as "the result at the end of that year"
  const compareYearOptions = (budgetYearsData?.syncedYears ?? []).filter((y) => y < currentYear);
  const activeCompareYear =
    compareYear !== null && compareYearOptions.includes(compareYear) ? compareYear : '';
  const compareQuery = useQuery({
    ...dashboardOverviewQueryOptions(activeCompareYear || undefined, tambons, units),
    enabled: Boolean(activeCompareYear),
  });
  const previous =
    activeCompareYear && compareQuery.data && !compareQuery.data.error
      ? compareQuery.data
      : undefined;
  const previousByCode = useMemo(
    () => new Map((previous?.units ?? []).map((row) => [row.unitCode, row])),
    [previous],
  );
  const previousYear = previous ? activeCompareYear : null;

  async function handleExport(rows: DashboardOverviewUnitRow[]) {
    if (exporting || !data) return;
    setExporting(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const comparePart = previousYear ? `vs_${previousYear}_` : '';
      await downloadExcel(
        buildOverviewExportRows(rows, previousByCode, previousYear),
        `overview_${data.budgetYear}_${comparePart}${formatLocalDate()}.xlsx`,
        'ภาพรวมหน่วยบริการ',
      );
    } catch (err) {
      toast.error(`ส่งออกไม่สำเร็จ: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  if (isLoading) return <OverviewSkeleton />;

  if (error || data?.error || !data) {
    return (
      <div className={`${CONTENT} pt-8`}>
        <div
          role="alert"
          className="rounded-xl border border-kram-rule bg-white px-5 py-9 text-center text-kram-ink"
        >
          <p>{data?.error ?? (error instanceof Error ? error.message : 'โหลดภาพรวมไม่สำเร็จ')}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 min-h-10 rounded-lg bg-kram-fill px-4 font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
          >
            ลองใหม่
          </button>
        </div>
      </div>
    );
  }

  const progress = getFiscalYearProgress(data.budgetYear);
  const unmappedRows = data.units.filter((row) => row.isUnmapped);

  return (
    <div className="font-looped tabular-nums text-kram-ink" aria-busy={isPlaceholderData}>
      <p
        role="status"
        className={
          isPlaceholderData
            ? 'fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-kram-ink px-4 py-2 text-[15px] text-white shadow-lg'
            : 'sr-only'
        }
      >
        {isPlaceholderData && 'กำลังโหลดข้อมูล…'}
      </p>
      <PaceHeader
        data={data}
        progress={progress}
        previous={previous?.totals}
        previousYear={activeCompareYear}
        controls={
          compareYearOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[15px]">
              <select
                name="compareBudgetYear"
                aria-label="เทียบกับปีงบประมาณ"
                value={activeCompareYear}
                onChange={(e) => onCompareYearChange(e.target.value || null)}
                className="min-h-10 rounded-lg border border-kram-edge bg-kram-line px-3 text-base text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:text-[15px]"
              >
                <option value="">ไม่เทียบกับปีก่อน</option>
                {compareYearOptions.map((y) => (
                  <option key={y} value={y}>
                    เทียบกับสิ้นปี {y}
                  </option>
                ))}
              </select>
              {activeCompareYear && compareQuery.isFetching && (
                <span role="status" className="text-sm text-kram-pale">
                  กำลังโหลดข้อมูลปี {activeCompareYear}…
                </span>
              )}
              {activeCompareYear && (compareQuery.isError || compareQuery.data?.error) && (
                <span role="alert" className="text-sm">
                  โหลดข้อมูลปี {activeCompareYear} ไม่สำเร็จ{' '}
                  <button
                    type="button"
                    onClick={() => void compareQuery.refetch()}
                    className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    ลองใหม่
                  </button>
                </span>
              )}
            </div>
          )
        }
      />

      <div className={`${CONTENT} space-y-8 pb-16 pt-7`}>
        <UnitRoster
          units={data.units}
          previousByCode={previousByCode}
          previousYear={previousYear}
          progress={progress}
          renderDetail={(row, rows) => (
            <UnitDetail
              row={row}
              rows={rows}
              previous={previousByCode.get(row.unitCode)}
              previousYear={previousYear}
              budgetYear={data.budgetYear}
              tambons={tambons}
              ready={!isPlaceholderData}
              onDrillDown={onDrillDown}
            />
          )}
          actions={(shown) => (
            <button
              type="button"
              // The unmapped row keeps the sheet's sums equal to the totals on the page
              onClick={() =>
                void handleExport(
                  shown.length === data.units.length - unmappedRows.length
                    ? [...shown, ...unmappedRows]
                    : shown,
                )
              }
              disabled={exporting || isPlaceholderData || shown.length === 0}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-kram-control bg-white px-3.5 text-[15px] font-semibold text-kram-fill hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              {exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel'}
            </button>
          )}
        />
        <OverviewTrendChart budgetYear={budgetYear} tambons={tambons} units={units} />
      </div>
    </div>
  );
}
