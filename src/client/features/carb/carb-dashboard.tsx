import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DashboardUnitOption } from '@/types/api';
import { keepWords } from '@/features/overview/format';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { CareNotice } from '@/features/report/care-notice';
import {
  ReloadingNotice,
  REPORT_CONTENT,
  ReportError,
  ReportSkeleton,
} from '@/features/report/report-states';
import { StageHeader } from '@/features/report/stage-header';
import { BottleneckSection } from './components/bottleneck-section';
import { DistributionSection } from './components/distribution-section';
import { FollowUpSection } from './components/follow-up-section';
import { PaceSection } from './components/pace-section';
import { UnitSection } from './components/unit-section';
import { buildHeadline, buildStageRows, describeLastYear } from './progress';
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
  const careNotice = (problem: 'empty' | 'unmatched') =>
    data.careStatus === 'failed' ? (
      <CareNotice problem="failed" isRetrying={isFetching} onRetry={refetch} />
    ) : (
      <CareNotice problem={problem} />
    );
  // The registry can know the area without knowing any of its volunteers
  const careProblem = total?.care ? 'unmatched' : 'empty';

  return (
    <>
      <ReloadingNotice active={isPlaceholderData} />
      <div className="font-looped tabular-nums text-kram-ink" aria-busy={isPlaceholderData}>
        <StageHeader
          label="ขั้นของงานนับคาร์บ"
          lead="งานนับคาร์บมี 2 รายการ ได้แก่ การนับคาร์บของตนเองและการนับคาร์บให้ประชาชน"
          headline={buildHeadline(total, data.budgetYear, year.isRunning)}
          rows={total ? buildStageRows(total, year.isRunning) : []}
          total={total?.volunteers ?? 0}
          unitCount={data.units.filter((u) => u.unitCode !== '' && u.volunteers > 0).length}
          year={year}
          budgetYear={data.budgetYear}
          updatedAt={data.updatedAt}
          lastYearNote={
            total?.lastYear ? (
              <p>{keepWords(describeLastYear(total.lastYear, data.budgetYear, year.isRunning))}</p>
            ) : (
              <p className="text-kram-pale">
                {keepWords(
                  `ไม่มีข้อมูลของปีงบประมาณ ${Number(data.budgetYear) - 1} ${total?.yearOnYear ? 'ในพื้นที่ที่เลือก' : ''}ให้เทียบ`,
                )}
              </p>
            )
          }
        />

        {total && (
          <div className={`${REPORT_CONTENT} space-y-8 pb-16 pt-7`}>
            <PaceSection
              total={total}
              year={year}
              budgetYear={data.budgetYear}
              registryUpdatedAt={data.registryUpdatedAt}
              careNotice={careNotice('empty')}
            />
            <BottleneckSection total={total} year={year} careNotice={careNotice(careProblem)} />
            <FollowUpSection
              total={total}
              isRunning={year.isRunning}
              careNotice={careNotice(careProblem)}
            />
            <DistributionSection
              total={total}
              budgetYear={data.budgetYear}
              isRunning={year.isRunning}
              careNotice={careNotice('empty')}
            />
            <UnitSection
              summaryUnits={data.units}
              citizensCounted={total.citizensCounted}
              unitOptions={unitOptions}
              tambons={tambons}
              year={year}
              budgetYear={data.budgetYear}
              careNotice={careNotice('empty')}
            />
          </div>
        )}
      </div>
    </>
  );
}
