import { isDistrictRole } from '@shared/index';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Salad } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { useAuth } from '@/hooks/use-auth';
import { carbQueryOptions } from './queries';
import { CARB_PAGE_SIZE, type CarbRecord, type CarbFilters, type CarbSort } from './types';
import {
  computeKpis,
  computeChartData,
  computeUnitPerformance,
  filterRecords,
  sortRecords,
} from './utils';
import { CarbKpiGrid } from './components/carb-kpi-card';
import { CarbStatusChart } from './components/carb-status-chart';
import { CarbComparisonChart } from './components/carb-comparison-chart';
import { CarbUnitPerformanceChart } from './components/carb-unit-performance-chart';
import { CarbFiltersBar } from './components/carb-filters';
import { CarbTable } from './components/carb-table';
import { CarbExcelExport } from './components/carb-excel-export';

// NOTE: select-based derivation removed — KPIs + chart now derived via useMemo
// over tambon-scoped records so they reflect the global filter dynamically.

// Stable empty array ref — see ncds-dashboard.tsx for rationale.
const EMPTY_RECORDS: CarbRecord[] = [];

export function CarbDashboard({ tambons, budgetYear }: { tambons: string[]; budgetYear?: string }) {
  const { data: user } = useAuth();
  const { data, isLoading, error } = useQuery(carbQueryOptions(budgetYear));

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CarbFilters['statusFilter']>('all');
  const [sort, setSort] = useState<CarbSort | null>(null);
  const filterKey = `${search}|${tambons.join(',')}|${statusFilter}|${budgetYear ?? ''}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });

  const records = (data?.records ?? EMPTY_RECORDS) as CarbRecord[];
  const scoped = useMemo(
    () =>
      tambons.length > 0
        ? records.filter((r) => tambons.includes(String(r['ตำบล'] ?? '').trim()))
        : records,
    [records, tambons],
  );
  const kpis = useMemo(() => computeKpis(scoped), [scoped]);
  const chartData = useMemo(() => computeChartData(scoped), [scoped]);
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
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[200px] rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (error || data?.error) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Salad className="size-5 text-[#ea580c]" />
          ชวนนับคาร์บ
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          อสม. ทั้งหมด {data?.total ?? 0} ราย · อัปเดต: {data?.updatedAt ?? '—'}
          {tambons.length > 0 && (
            <span className="ml-2 text-[#ea580c] font-medium">· กรอง: {tambons.join(', ')}</span>
          )}
        </p>
      </div>
      {kpis && <CarbKpiGrid kpis={kpis} />}
      {chartData && <CarbStatusChart data={chartData} />}

      {unitPerformance.length > 0 && <CarbUnitPerformanceChart data={unitPerformance} />}

      {tambons.length >= 2 && <CarbComparisonChart records={scoped} tambons={tambons} />}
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
