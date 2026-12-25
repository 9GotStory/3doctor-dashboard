import { isDistrictRole } from '@shared/index';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { useAuth } from '@/hooks/use-auth';
import type { DashboardUnitOption } from '@/types/api';
import { carbQueryOptions } from '../queries';
import { CARB_PAGE_SIZE, type CarbRecord, type CarbFilters, type CarbSort } from '../types';
import { computeUnitPerformance, filterRecords, sortRecords } from '../utils';
import { CarbUnitPerformanceChart } from './carb-unit-performance-chart';
import { CarbFiltersBar } from './carb-filters';
import { CarbTable } from './carb-table';
import { CarbExcelExport } from './carb-excel-export';

const EMPTY_RECORDS: CarbRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

/** The previous unit chart and list, until #96 and #97 replace them. */
export function CarbClassicSection({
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
  const { data, isLoading, error } = useQuery(carbQueryOptions(budgetYear));

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CarbFilters['statusFilter']>('all');
  const [sort, setSort] = useState<CarbSort | null>(null);
  const filterKey = `${search}|${tambons.join(',')}|${units.join(',')}|${statusFilter}|${budgetYear ?? ''}`;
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

  const records = (data?.records ?? EMPTY_RECORDS) as CarbRecord[];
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

  const unitPerformance = useMemo(() => computeUnitPerformance(scoped), [scoped]);
  const filtered = useMemo(
    () => filterRecords(scoped, { search, tambon: '', statusFilter }),
    [scoped, search, statusFilter],
  );
  const sorted = useMemo(() => {
    if (!sort) return filtered;
    return sortRecords(filtered, sort);
  }, [filtered, sort]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / CARB_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => sorted.slice((effectivePage - 1) * CARB_PAGE_SIZE, effectivePage * CARB_PAGE_SIZE),
    [sorted, effectivePage],
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (error || data?.error) {
    return (
      <Card role="alert">
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {unitPerformance.length >= 2 && <CarbUnitPerformanceChart data={unitPerformance} />}

      <CarbFiltersBar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        resultCount={filtered.length}
        isSuperAdmin={isDistrictRole(user)}
      />
      <div className="flex justify-end">
        <CarbExcelExport records={filtered} budgetYear={budgetYear} />
      </div>
      <CarbTable
        records={paginated}
        sort={sort}
        onSortChange={setSort}
        page={effectivePage}
        totalPages={totalPages}
        onPageChange={setPage}
        total={sorted.length}
      />
    </div>
  );
}
