import { isDistrictRole } from '@shared/index';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { useAuth } from '@/hooks/use-auth';
import { formatUnitName } from '@/lib/unit';
import type { DashboardUnitOption } from '@/types/api';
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

const EMPTY_RECORDS: NcdsRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];

export function NcdsDashboard({
  tambons,
  units = EMPTY_STRING_ARRAY,
  unitOptions = EMPTY_UNIT_OPTIONS,
  unitLabels = EMPTY_STRING_ARRAY,
  budgetYear,
}: {
  tambons: string[];
  units?: string[];
  unitOptions?: DashboardUnitOption[];
  unitLabels?: string[];
  budgetYear?: string;
}) {
  const { data: user } = useAuth();
  const { data, isLoading, error } = useQuery(ncdsQueryOptions(budgetYear));

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<NcdsFilters['statusFilter']>('all');
  const [sort, setSort] = useState<NcdsSort | null>(null);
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

  if (error || data?.error) {
    return (
      <Card role="alert">
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}
        </CardContent>
      </Card>
    );
  }

  const filterLabelParts: string[] = [];
  if (tambons.length > 0) filterLabelParts.push(`ตำบล: ${tambons.join(', ')}`);
  if (unitLabels.length > 0) {
    filterLabelParts.push(`หน่วย: ${unitLabels.join(', ')}`);
  } else if (selectedUnitOptions.length > 0) {
    filterLabelParts.push(
      `หน่วย: ${selectedUnitOptions.map((u) => formatUnitName(u.name)).join(', ')}`,
    );
  } else if (units.length > 0) {
    filterLabelParts.push(`หน่วย: ${units.join(', ')}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Activity className="size-5 text-teal-700" aria-hidden="true" />
            ต่อสู้โรค NCDs
          </h2>
          <p className="text-sm text-muted-foreground mt-1 tabular-nums">
            อสม. {scoped.length.toLocaleString('th-TH')} ราย
            {scoped.length !== (data?.total ?? 0) &&
              ` (จากทั้งหมด ${(data?.total ?? 0).toLocaleString('th-TH')} ราย)`}{' '}
            · อัปเดต: {data?.updatedAt ?? '—'}
            {filterLabelParts.length > 0 && (
              <span className="ml-2 text-teal-700 font-medium">
                · กรอง: {filterLabelParts.join(' | ')}
              </span>
            )}
          </p>
        </div>
      </div>

      {kpis && <KpiGrid kpis={kpis} />}

      {chartData && <NcdsStatusChart data={chartData} />}

      {unitPerformance.length >= 2 && <NcdsUnitPerformanceChart data={unitPerformance} />}

      {(selectedUnitOptions.length >= 2 || tambons.length >= 2) && (
        <NcdsComparisonChart records={scoped} tambons={tambons} units={selectedUnitOptions} />
      )}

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
