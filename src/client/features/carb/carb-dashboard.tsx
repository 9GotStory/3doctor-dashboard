import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DashboardUnitOption } from '@/types/api';
import { useAnsweredArea } from '@/hooks/use-answered-area';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { CareNotice } from '@/features/report/care-notice';
import { DataNotes } from '@/features/report/data-notes';
import {
  ReloadingNotice,
  REPORT_CONTENT,
  ReportError,
  ReportSkeleton,
} from '@/features/report/report-states';
import { StageHeader } from '@/features/report/stage-header';
import { BottleneckSection } from './components/bottleneck-section';
import { DistributionSection } from './components/distribution-section';
import { PaceSection } from './components/pace-section';
import { UnitSection } from './components/unit-section';
import { buildNotes } from './notes';
import { buildHeadline, buildStageRows } from './progress';
import { carbSummaryQueryOptions } from './queries';

const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

export function CarbDashboard({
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
  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } = useQuery({
    ...carbSummaryQueryOptions(budgetYear, tambons, units),
    // The Worker adds up each area, so a filter asks again; the page stays until the answer
    placeholderData: keepPreviousData,
  });

  const answered = useAnsweredArea({ tambons, units }, isPlaceholderData);

  if (isLoading) return <ReportSkeleton label="นับคาร์บ" />;
  // A failed retry keeps the figures already on the page
  if (!data) {
    return (
      <ReportError
        message={error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'}
        onRetry={refetch}
      />
    );
  }

  const { total } = data;
  const year = getFiscalYearProgress(data.budgetYear);
  const careNotice =
    data.careStatus === 'failed' ? (
      <CareNotice problem="failed" isRetrying={isFetching} onRetry={refetch} />
    ) : (
      <CareNotice problem="empty" />
    );

  return (
    <>
      <ReloadingNotice active={isPlaceholderData} />
      <div className="font-looped tabular-nums text-kram-ink" aria-busy={isPlaceholderData}>
        <StageHeader
          label="ขั้นของงานนับคาร์บ"
          headline={buildHeadline(total, year.isRunning)}
          rows={total ? buildStageRows(total, year.isRunning) : []}
          total={total?.volunteers ?? 0}
          year={year}
          budgetYear={data.budgetYear}
          updatedAt={data.updatedAt}
        />

        {total && (
          <div className={`${REPORT_CONTENT} space-y-8 pb-16 pt-7`}>
            <PaceSection
              total={total}
              year={year}
              budgetYear={data.budgetYear}
              careNotice={careNotice}
            />
            <BottleneckSection total={total} isRunning={year.isRunning} />
            <DistributionSection
              total={total}
              budgetYear={data.budgetYear}
              isRunning={year.isRunning}
            />
            <UnitSection
              summaryUnits={data.units}
              area={{ ...answered, unitOptions }}
              year={year}
              budgetYear={data.budgetYear}
              careNotice={careNotice}
            />
            <DataNotes notes={buildNotes(data, year, unitOptions, answered.tambons)} />
          </div>
        )}
      </div>
    </>
  );
}
