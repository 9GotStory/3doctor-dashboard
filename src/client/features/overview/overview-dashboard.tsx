import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { budgetYearsQueryOptions } from '@/features/sync/queries';
import { useAnsweredArea } from '@/hooks/use-answered-area';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { DataNotes } from '@/features/report/data-notes';
import { ReloadingNotice, REPORT_CONTENT, ReportError } from '@/features/report/report-states';
import type { DashboardOverviewUnitRow, DashboardUnitOption } from '@/types/api';
import { PaceHeader } from './components/pace-header';
import { UnitDetail, type DrilldownModuleTab } from './components/unit-detail';
import { UnitRoster } from './components/unit-roster';
import { VillageWaitSection } from './components/village-wait-section';
import { VolunteerStartSection } from './components/volunteer-start-section';
import { WorkByPeriodCard } from './components/work-by-period-card';
import { buildOverviewExportRows } from './export-rows';
import { buildNotes } from './notes';
import { getFiscalYearProgress } from './pace';
import { dashboardOverviewQueryOptions } from './queries';
import { getOnlyUnit } from './roster';
import type { OpenPeople } from './volunteer-start';

export type { DrilldownModuleTab };

const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

function OverviewSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">กำลังโหลดภาพรวม…</span>
      <div className="bg-kram">
        <div className={`${REPORT_CONTENT} space-y-4 pb-7 pt-8 motion-safe:animate-pulse`}>
          <div className="h-7 w-2/5 rounded-lg bg-kram-line" />
          <div className="h-10 w-4/5 rounded-lg bg-kram-line" />
          <div className="h-[330px] rounded-xl bg-kram-line/50" />
        </div>
      </div>
      <div className={`${REPORT_CONTENT} pt-8`}>
        <div className="h-96 rounded-xl border border-kram-rule bg-white" />
      </div>
    </div>
  );
}

export function OverviewDashboard({
  budgetYear,
  tambons,
  units,
  unitOptions = EMPTY_UNIT_OPTIONS,
  compareYear,
  onCompareYearChange,
  onDrillDown,
  onOpenVolunteers,
  onOpenPeople,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  unitOptions?: DashboardUnitOption[];
  compareYear: string | null;
  onCompareYearChange: (year: string | null) => void;
  onDrillDown?: (unitCode: string, targetTab: DrilldownModuleTab) => void;
  /** Opens the อสม. of a unit who have not started, on the elderly tab. */
  onOpenVolunteers?: (unitCode: string) => void;
  /** Opens the people waiting with one อสม., on the elderly tab. */
  onOpenPeople?: OpenPeople;
}) {
  const { data, isLoading, isPlaceholderData, error, refetch } = useQuery({
    ...dashboardOverviewQueryOptions(budgetYear, tambons, units),
    // Keeps the chosen sort, filter and open row while another area or year loads
    placeholderData: keepPreviousData,
  });
  const answered = useAnsweredArea({ tambons, units }, isPlaceholderData);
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
        'ภาพรวม',
      );
    } catch (err) {
      toast.error(`ดาวน์โหลดไฟล์ไม่สำเร็จ: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  if (isLoading) return <OverviewSkeleton />;

  if (error || data?.error || !data) {
    return (
      <ReportError
        message={data?.error ?? (error instanceof Error ? error.message : 'โหลดภาพรวมไม่สำเร็จ')}
        onRetry={refetch}
      />
    );
  }

  const progress = getFiscalYearProgress(data.budgetYear);
  const unmappedRows = data.units.filter((row) => row.isUnmapped);
  const area = { ...answered, unitOptions };
  const onlyUnit = getOnlyUnit(data.units, area);
  const hasOtherUnits = data.units.some((row) => !row.isUnmapped && row !== onlyUnit);

  return (
    <>
      <ReloadingNotice active={isPlaceholderData} />
      <div className="font-looped tabular-nums text-kram-ink" aria-busy={isPlaceholderData}>
        <PaceHeader
          data={data}
          progress={progress}
          onlyUnit={onlyUnit}
          // The filter bar names a chosen unit, but not the only one of a chosen tambon
          namesUnit={units.length === 0 && tambons.length > 0}
          hasOtherUnits={hasOtherUnits}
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

        <div className={`${REPORT_CONTENT} space-y-8 pb-16 pt-7`}>
          <VolunteerStartSection
            budgetYear={budgetYear}
            tambons={tambons}
            units={units}
            onlyUnit={onlyUnit}
            ready={!isPlaceholderData}
            onOpenVolunteers={onOpenVolunteers}
            onOpenPeople={onOpenPeople}
          />
          {onlyUnit ? (
            <VillageWaitSection
              row={onlyUnit}
              budgetYear={data.budgetYear}
              tambons={tambons}
              isRunning={progress.isRunning}
              ready={!isPlaceholderData}
            />
          ) : (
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
                  {exporting ? 'กำลังดาวน์โหลด…' : 'ดาวน์โหลด Excel'}
                </button>
              )}
            />
          )}
          <WorkByPeriodCard
            budgetYear={budgetYear}
            tambons={tambons}
            // This card counts whole units, also what the others did outside the chosen tambon
            units={onlyUnit && hasOtherUnits && !isPlaceholderData ? [onlyUnit.unitCode] : units}
            isRunning={progress.isRunning}
          />
          <DataNotes notes={buildNotes(data, progress, area)} />
        </div>
      </div>
    </>
  );
}
