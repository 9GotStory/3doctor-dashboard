import { countByCitizensScreened } from '@shared/index';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { CareNotice } from '@/features/report/care-notice';
import { DataNotes } from '@/features/report/data-notes';
import { REPORT_CONTENT, ReportError, ReportSkeleton } from '@/features/report/report-states';
import { StageHeader } from '@/features/report/stage-header';
import { getUnitOnView } from '@/lib/unit-on-view';
import type { DashboardUnitOption } from '@/types/api';
import { ncdsLastYearQueryOptions, ncdsQueryOptions } from './queries';
import type { NcdsRecord } from './types';
import { buildHeadline, buildItemPace, buildStageRows, summarizeProgress } from './progress';
import { buildNotes } from './notes';
import { PaceSection } from './components/pace-section';
import { UnitSection } from './components/unit-section';
import { summarizeUnits } from './units';
import { CitizensSection } from './components/citizens-section';
import { StartersSection } from './components/starters-section';
import { compareWithCare, type CareByRecord } from './care';

const EMPTY_RECORDS: NcdsRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

export function NcdsDashboard({
  tambons,
  units = EMPTY_STRING_ARRAY,
  unitOptions = EMPTY_UNIT_OPTIONS,
  budgetYear,
}: {
  tambons: string[];
  units?: string[];
  unitOptions?: DashboardUnitOption[];
  budgetYear?: string;
}) {
  const { data, isLoading, isFetching, error, refetch } = useQuery(ncdsQueryOptions(budgetYear));

  const selectedUnitOptions = useMemo(() => {
    if (units.length === 0) return EMPTY_UNIT_OPTIONS;
    const set = new Set(units);
    return unitOptions.filter((u) => set.has(u.code));
  }, [units, unitOptions]);

  const records = (data?.records ?? EMPTY_RECORDS) as NcdsRecord[];
  const scoped = useMemo(() => {
    const unitCodeSet = units.length > 0 ? new Set(units) : null;
    const unitNameSet =
      selectedUnitOptions.length > 0 ? new Set(selectedUnitOptions.map((u) => u.name)) : null;

    return records.filter((r) => {
      if (tambons.length > 0 && !tambons.includes(String(r['ตำบล'] ?? '').trim())) {
        return false;
      }
      if (unitCodeSet) {
        const recCode = String(r.unit_code ?? '').trim();
        const recUnitName = String(r['สังกัดหน่วยบริการ'] ?? '').trim();
        const matchesCode = recCode !== '' && unitCodeSet.has(recCode);
        const matchesName =
          unitNameSet !== null && recUnitName !== '' && unitNameSet.has(recUnitName);
        if (!matchesCode && !matchesName) return false;
      }
      return true;
    });
  }, [records, tambons, units, selectedUnitOptions]);

  const progress = useMemo(() => summarizeProgress(scoped), [scoped]);
  const activeYear = data?.budgetYear ?? budgetYear ?? '';
  const lastYearQuery = useQuery({
    ...ncdsLastYearQueryOptions(activeYear, tambons, units),
    enabled: Boolean(activeYear) && progress.total > 0,
  });
  const lastYear = lastYearQuery.data?.lastYear ?? null;
  const { units: unitProgress, withoutUnit } = useMemo(() => summarizeUnits(scoped), [scoped]);
  const onlyUnitCode = getUnitOnView(
    { tambons, units, unitOptions },
    unitProgress.map((unit) => unit.code),
  );
  const year = getFiscalYearProgress(activeYear);
  const care = data?.care ?? null;
  const careOf = useMemo<CareByRecord | null>(
    () => care && new Map(records.map((record, i) => [record, care.volunteers[i] ?? null])),
    [records, care],
  );
  const citizens = useMemo(() => countByCitizensScreened(scoped), [scoped]);

  if (isLoading) return <ReportSkeleton label="5 บทบาท NCDs" />;

  // A failed retry keeps the figures already on the page
  if (!data || data.error) {
    return (
      <ReportError
        message={data?.error ?? (error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ')}
        onRetry={refetch}
      />
    );
  }

  const comparisons = careOf && compareWithCare(scoped, careOf, year.isRunning);
  const careFailed = !careOf && data.careStatus !== 'empty';
  const careNotice = careFailed && (
    <CareNotice problem="failed" isRetrying={isFetching} onRetry={refetch} />
  );
  // Without a single match every figure from ฐานข้อมูล อสม. would be missing
  const usableCare = comparisons ? careOf : null;

  const previousYear = Number(activeYear) - 1;
  const lastYearMessage = lastYearQuery.isError ? (
    <p role="alert" className="mt-4 text-[15px]">
      โหลดผลงานของปีงบประมาณ {previousYear} ไม่สำเร็จ{' '}
      <button
        type="button"
        onClick={() => void lastYearQuery.refetch()}
        className="min-h-10 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        ลองใหม่
      </button>
    </p>
  ) : (
    lastYearQuery.isPending && (
      <p className="mt-4 text-[15px] text-kram-pale">กำลังโหลดผลงานของปีงบประมาณ {previousYear}…</p>
    )
  );

  return (
    <div className="font-looped tabular-nums text-kram-ink">
      <StageHeader
        label="ขั้นของงาน 5 บทบาท NCDs"
        headline={buildHeadline(progress, year.isRunning)}
        rows={buildStageRows(progress, year.isRunning)}
        total={progress.total}
        year={year}
        budgetYear={activeYear}
        updatedAt={data.updatedAt}
      >
        {lastYearMessage}
      </StageHeader>

      <div className={`${REPORT_CONTENT} space-y-8 pb-16 pt-7`}>
        {progress.total > 0 && (
          <>
            <PaceSection
              items={buildItemPace(progress, lastYear)}
              total={progress.total}
              year={year}
              budgetYear={activeYear}
              comparisons={comparisons}
              careNotice={careNotice}
            />
            <StartersSection records={scoped} careOf={usableCare} isRunning={year.isRunning} />
            <CitizensSection
              records={scoped}
              careOf={usableCare}
              now={citizens}
              last={lastYear?.citizens ?? null}
              budgetYear={activeYear}
              isRunning={year.isRunning}
            />
            <UnitSection
              units={unitProgress}
              onlyUnitCode={onlyUnitCode}
              careOf={usableCare}
              isRunning={year.isRunning}
            />
            <DataNotes
              notes={buildNotes({
                records: scoped,
                units: unitProgress,
                withoutUnit,
                citizens,
                lastYear: lastYearQuery.data?.lastYear,
                careOf,
                isCareEmpty: data.careStatus === 'empty',
                registryUpdatedAt: care?.registryUpdatedAt ?? null,
                budgetYear: activeYear,
                isRunning: year.isRunning,
              })}
            />
          </>
        )}
      </div>
    </div>
  );
}
