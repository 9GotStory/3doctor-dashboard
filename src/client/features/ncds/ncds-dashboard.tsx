import { countByCitizensScreened, isDistrictRole, type NcdsStage } from '@shared/index';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { getFiscalYearProgress } from '@/features/overview/pace';
import type { DashboardUnitOption } from '@/types/api';
import { ncdsLastYearQueryOptions, ncdsQueryOptions } from './queries';
import type { NcdsRecord } from './types';
import { buildItemPace, describeLastYear, summarizeProgress } from './progress';
import { PaceSection } from './components/pace-section';
import { StageHeader } from './components/stage-header';
import { UnitSection } from './components/unit-section';
import { summarizeUnits } from './units';
import { CitizensSection } from './components/citizens-section';
import { VolunteerSection } from './components/volunteer-section';
import { buildVolunteerRows } from './volunteers';

const EMPTY_RECORDS: NcdsRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

const CONTENT = 'mx-auto max-w-[1240px] px-3.5 sm:px-6';

function NcdsSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">กำลังโหลด 5 บทบาท NCDs…</span>
      <div className="bg-kram">
        <div className={`${CONTENT} space-y-4 pb-7 pt-8 motion-safe:animate-pulse`}>
          <div className="h-7 w-2/5 rounded-lg bg-kram-line" />
          <div className="h-10 w-4/5 rounded-lg bg-kram-line" />
          <div className="h-[240px] rounded-xl bg-kram-line/50" />
        </div>
      </div>
      <div className={`${CONTENT} pt-8`}>
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
      </div>
    </div>
  );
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
  const { data: user } = useAuth();
  const { data, isLoading, error, refetch } = useQuery(ncdsQueryOptions(budgetYear));

  const [search, setSearch] = useState('');
  const [stage, setStage] = useState<NcdsStage | null>(null);
  const listRef = useRef<HTMLHeadingElement>(null);
  const [listUnit, setListUnit] = useState<string | null>(null);
  // A unit chosen in one area or year does not carry over to another
  const scopeKey = `${tambons.join(',')}|${units.join(',')}|${budgetYear ?? ''}`;
  const [listScope, setListScope] = useState(scopeKey);
  if (listScope !== scopeKey) {
    setListScope(scopeKey);
    setListUnit(null);
  }
  const filterKey = `${search}|${listUnit ?? ''}|${tambons.join(',')}|${units.join(',')}|${stage ?? ''}|${budgetYear ?? ''}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });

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
  const listUnits = useMemo(
    () => unitProgress.toSorted((a, b) => a.name.localeCompare(b.name, 'th')),
    [unitProgress],
  );
  // The chosen unit may leave when the data is refreshed
  const activeListUnit = unitProgress.some((u) => u.code === listUnit) ? listUnit : null;
  // The charts are drawn again only when these change, and not at every letter typed in the search
  const year = useMemo(() => getFiscalYearProgress(activeYear), [activeYear]);
  const itemPace = useMemo(() => buildItemPace(progress, lastYear), [progress, lastYear]);
  const citizens = useMemo(() => countByCitizensScreened(scoped), [scoped]);
  const volunteerRows = useMemo(() => buildVolunteerRows(scoped), [scoped]);

  if (isLoading) return <NcdsSkeleton />;

  if (error || data?.error || !data) {
    return (
      <div className={`${CONTENT} pt-8`}>
        <div
          role="alert"
          className="rounded-xl border border-kram-rule bg-white px-5 py-9 text-center text-kram-ink"
        >
          <p>{data?.error ?? (error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ')}</p>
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

  function showList() {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    listRef.current?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  return (
    <div className="font-looped tabular-nums text-kram-ink">
      <StageHeader
        progress={progress}
        year={year}
        budgetYear={activeYear}
        updatedAt={data.updatedAt}
        selected={stage}
        onSelect={setStage}
        onShowList={showList}
        lastYearNote={lastYearNote()}
      />

      <div className={`${CONTENT} space-y-8 pb-16 pt-7`}>
        {progress.total > 0 && (
          <PaceSection
            items={itemPace}
            total={progress.total}
            year={year}
            budgetYear={activeYear}
          />
        )}

        {progress.total > 0 && (
          <CitizensSection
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
          onShowList={(code) => {
            // The button promises every volunteer of the unit
            setListUnit(code);
            setStage(null);
            setSearch('');
            showList();
          }}
        />

        <VolunteerSection
          rows={volunteerRows}
          units={listUnits}
          filters={{ search, unitCode: activeListUnit, stage }}
          onFiltersChange={(next) => {
            setSearch(next.search);
            setListUnit(next.unitCode);
            setStage(next.stage);
          }}
          page={page}
          onPageChange={setPage}
          headingRef={listRef}
          onShowTop={showList}
          budgetYear={activeYear}
          isRunning={year.isRunning}
          canSearchNames={isDistrictRole(user)}
        />
      </div>
    </div>
  );
}
