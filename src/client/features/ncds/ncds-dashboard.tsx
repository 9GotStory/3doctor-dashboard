import { isDistrictRole, type NcdsStage } from '@shared/index';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { getFiscalYearProgress } from '@/features/overview/pace';
import type { DashboardUnitOption } from '@/types/api';
import { ncdsLastYearQueryOptions, ncdsQueryOptions } from './queries';
import { NCDS_PAGE_SIZE, type NcdsSort, type NcdsRecord } from './types';
import { filterRecords, sortRecords } from './utils';
import { buildItemPace, describeLastYear, summarizeProgress } from './progress';
import { PaceSection } from './components/pace-section';
import { StageHeader } from './components/stage-header';
import { UnitSection } from './components/unit-section';
import { summarizeUnits } from './units';
import { NcdsFilters as NcdsFiltersBar } from './components/ncds-filters';
import { NcdsTable } from './components/ncds-table';
import { NcdsExcelExport } from './components/ncds-excel-export';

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
  const [sort, setSort] = useState<NcdsSort | null>(null);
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
  const filtered = useMemo(
    () => filterRecords(scoped, { search, tambon: '', unitCode: activeListUnit, stage }),
    [scoped, search, activeListUnit, stage],
  );
  const sorted = useMemo(() => {
    if (!sort) return filtered;
    return sortRecords(filtered, sort);
  }, [filtered, sort]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / NCDS_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => sorted.slice((effectivePage - 1) * NCDS_PAGE_SIZE, effectivePage * NCDS_PAGE_SIZE),
    [sorted, effectivePage],
  );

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

  const year = getFiscalYearProgress(activeYear);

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
            items={buildItemPace(progress, lastYear)}
            total={progress.total}
            year={year}
            budgetYear={activeYear}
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

        <section aria-labelledby="ncds-list-heading" className="space-y-4">
          <h2
            id="ncds-list-heading"
            ref={listRef}
            tabIndex={-1}
            className="scroll-mt-4 text-xl font-semibold outline-none lg:text-2xl"
          >
            รายชื่อ อสม.
          </h2>
          <NcdsFiltersBar
            search={search}
            onSearchChange={setSearch}
            units={listUnits}
            unitCode={activeListUnit}
            onUnitChange={setListUnit}
            stage={stage}
            onStageChange={setStage}
            resultCount={filtered.length}
            isSuperAdmin={isDistrictRole(user)}
          />

          <div className="flex justify-end">
            <NcdsExcelExport records={filtered} budgetYear={budgetYear} />
          </div>

          <NcdsTable
            records={paginated}
            sort={sort}
            onSortChange={setSort}
            page={effectivePage}
            totalPages={totalPages}
            onPageChange={setPage}
            total={sorted.length}
            pageSize={NCDS_PAGE_SIZE}
          />
        </section>
      </div>
    </div>
  );
}
