import { isDistrictRole } from '@shared/index';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { useAuth } from '@/hooks/use-auth';
import { ncdsQueryOptions } from './queries';
import { NCDS_PAGE_SIZE, type NcdsFilters, type NcdsSort, type NcdsRecord } from './types';
import {
  computeKpis,
  computeChartData,
  filterRecords,
  sortRecords,
  computeUnitPerformance,
} from './utils';
import { KpiGrid } from './components/ncds-kpi-card';
import { NcdsStatusChart } from './components/ncds-status-chart';
import { NcdsComparisonChart } from './components/ncds-comparison-chart';
import { NcdsUnitPerformanceChart } from './components/ncds-unit-performance-chart';
import { NcdsFilters as NcdsFiltersBar } from './components/ncds-filters';
import { NcdsTable } from './components/ncds-table';
import { NcdsExcelExport } from './components/ncds-excel-export';

// NOTE: previously used select-based derivation for kpis/chartData, but `select`
// can't access the tambon prop. Switched to useMemo over tambon-scoped records
// so KPIs + chart reflect the global tambon filter dynamically.

// Stable empty array ref — avoids creating new [] each render when data is
// undefined (loading), which would invalidate useMemo dependencies.
const EMPTY_RECORDS: NcdsRecord[] = [];

export function NcdsDashboard({ tambons, budgetYear }: { tambons: string[]; budgetYear?: string }) {
  // ─── Data: one underlying query ───
  const { data: user } = useAuth();
  const { data, isLoading, error } = useQuery(ncdsQueryOptions(budgetYear));

  // ─── UI state ───
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<NcdsFilters['statusFilter']>('all');
  const [sort, setSort] = useState<NcdsSort | null>(null);
  const filterKey = `${search}|${tambons.join(',')}|${statusFilter}|${budgetYear ?? ''}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });

  // ─── Derived data ───
  // scoped = records matching ANY selected tambon (multi-select OR logic)
  const records = (data?.records ?? EMPTY_RECORDS) as NcdsRecord[];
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
  const totalPages = Math.max(1, Math.ceil(sorted.length / NCDS_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => sorted.slice((effectivePage - 1) * NCDS_PAGE_SIZE, effectivePage * NCDS_PAGE_SIZE),
    [sorted, effectivePage],
  );

  // ─── Loading state ───
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[300px] rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  // ─── Error state ───
  if (error || data?.error) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}
        </CardContent>
      </Card>
    );
  }

  // ─── Success render ───
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Activity className="size-5 text-[#0d9488]" />
            ต่อสู้โรค NCDs
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            อสม. ทั้งหมด {data?.total ?? 0} ราย · อัปเดต: {data?.updatedAt ?? '—'}
            {tambons.length > 0 && (
              <span className="ml-2 text-[#0d9488] font-medium">· กรอง: {tambons.join(', ')}</span>
            )}
          </p>
        </div>
      </div>

      {kpis && <KpiGrid kpis={kpis} />}

      {chartData && <NcdsStatusChart data={chartData} />}

      {unitPerformance.length > 0 && <NcdsUnitPerformanceChart data={unitPerformance} />}

      {tambons.length >= 2 && <NcdsComparisonChart records={scoped} tambons={tambons} />}

      <NcdsFiltersBar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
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
    </div>
  );
}
