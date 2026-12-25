import { countByCitizensScreened } from '@shared/index';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCount, formatDataDateTime } from '@/features/overview/format';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { CareNotice } from '@/features/report/care-notice';
import { REPORT_CONTENT, ReportError, ReportSkeleton } from '@/features/report/report-states';
import { StageHeader } from '@/features/report/stage-header';
import type { DashboardUnitOption } from '@/types/api';
import { ncdsLastYearQueryOptions, ncdsQueryOptions } from './queries';
import type { NcdsRecord } from './types';
import {
  buildHeadline,
  buildItemPace,
  buildStageRows,
  describeLastYear,
  summarizeProgress,
} from './progress';
import { PaceSection } from './components/pace-section';
import { UnitSection } from './components/unit-section';
import { summarizeUnits } from './units';
import { CitizensSection } from './components/citizens-section';
import { StartersSection } from './components/starters-section';
import { compareWithCare, type CareByRecord } from './care';

const EMPTY_RECORDS: NcdsRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

/** What ฐานข้อมูล อสม. means on this page, and whom it leaves out. */
function CareFootnote({
  matched,
  total,
  updatedAt,
  endedYear,
}: {
  /** `null` when there are no counts to speak of. */
  matched: number | null;
  total: number;
  updatedAt: string | null;
  /** The fiscal year on view when it is over. */
  endedYear: string | null;
}) {
  const date = formatDataDateTime(updatedAt);
  const sentences = [
    'ฐานข้อมูล อสม. ในหน้านี้หมายถึงข้อมูลหมอคนที่ 1 ในทะเบียน 3 หมอ ซึ่งบอกว่า อสม. แต่ละคนดูแลใครบ้าง และคนเหล่านั้นอาศัยอยู่หมู่บ้านใด',
    ...(matched === null
      ? []
      : [
          ...(date ? [`ข้อมูลล่าสุดเมื่อวันที่ ${date}`] : []),
          ...(endedYear ? [`ฐานข้อมูลนี้เป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณ ${endedYear}`] : []),
          `จับคู่ อสม. กับฐานข้อมูลนี้ได้ ${formatCount(matched)} คน จาก ${formatCount(total)} คน`,
          ...(matched < total
            ? [
                `ส่วนอีก ${formatCount(total - matched)} คนยังจับคู่ไม่ได้ จึงไม่อยู่ในการเทียบกับผู้ที่อยู่ในความดูแล แต่ยังนับรวมในยอดอื่นทุกยอด`,
              ]
            : []),
        ]),
  ];
  return <p className="max-w-[95ch] text-sm text-kram-soft">{sentences.join(' ')}</p>;
}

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
  const year = getFiscalYearProgress(activeYear);
  const care = data?.care ?? null;
  const careOf = useMemo<CareByRecord | null>(
    () => care && new Map(records.map((record, i) => [record, care.volunteers[i] ?? null])),
    [records, care],
  );
  const citizens = useMemo(() => countByCitizensScreened(scoped), [scoped]);

  if (isLoading) return <ReportSkeleton label=" 5 บทบาท NCDs" />;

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
  const careNotice = careFailed ? (
    <CareNotice problem="failed" isRetrying={isFetching} onRetry={refetch} />
  ) : (
    <CareNotice problem={careOf ? 'unmatched' : 'empty'} />
  );
  // Without a single match every figure from ฐานข้อมูล อสม. would be missing
  const usableCare = comparisons ? careOf : null;
  const matched = usableCare && scoped.filter((r) => usableCare.get(r)).length;

  function lastYearNote() {
    if (lastYear) return <p>{describeLastYear(lastYear, activeYear, year.isRunning)}</p>;
    const previous = Number(activeYear) - 1;
    if (lastYearQuery.isError) {
      return (
        <p role="alert">
          โหลดผลงานของปีงบประมาณ {previous} ไม่สำเร็จ{' '}
          <button
            type="button"
            onClick={() => void lastYearQuery.refetch()}
            className="min-h-10 rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            ลองใหม่
          </button>
        </p>
      );
    }
    return (
      <p className="text-kram-pale">
        {lastYearQuery.isSuccess
          ? `ไม่มีข้อมูลของปีงบประมาณ ${previous} ให้เทียบ`
          : `กำลังโหลดผลงานของปีงบประมาณ ${previous}…`}
      </p>
    );
  }

  return (
    <div className="font-looped tabular-nums text-kram-ink">
      <StageHeader
        label="ขั้นของงาน 5 บทบาท NCDs"
        lead="งาน NCDs มี 6 รายการ ได้แก่ การคัดกรองตนเองและงานตาม 5 บทบาท"
        headline={buildHeadline(progress, year.isRunning)}
        rows={buildStageRows(progress, year.isRunning)}
        total={progress.total}
        unitCount={progress.unitCount}
        year={year}
        budgetYear={activeYear}
        updatedAt={data.updatedAt}
        lastYearNote={lastYearNote()}
      />

      <div className={`${REPORT_CONTENT} space-y-8 pb-16 pt-7`}>
        {progress.total > 0 && (
          <PaceSection
            items={buildItemPace(progress, lastYear)}
            total={progress.total}
            year={year}
            budgetYear={activeYear}
            comparisons={comparisons}
            careNotice={careNotice}
          />
        )}

        {progress.total > 0 && (
          <StartersSection
            records={scoped}
            careOf={usableCare}
            careNotice={careNotice}
            isRunning={year.isRunning}
          />
        )}

        {progress.total > 0 && (
          <CitizensSection
            records={scoped}
            careOf={usableCare}
            careNotice={careNotice}
            now={citizens}
            last={lastYear?.citizens ?? null}
            budgetYear={activeYear}
            isRunning={year.isRunning}
          />
        )}

        <UnitSection
          units={unitProgress}
          withoutUnit={withoutUnit}
          isRunning={year.isRunning}
          careOf={usableCare}
          careNotice={careNotice}
        />

        {progress.total > 0 && (
          <CareFootnote
            matched={matched}
            total={progress.total}
            updatedAt={care?.registryUpdatedAt ?? null}
            endedYear={year.isRunning ? null : activeYear}
          />
        )}
      </div>
    </div>
  );
}
