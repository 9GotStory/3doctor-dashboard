import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Building2,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Download,
  HeartPulse,
  Info,
  Loader2,
  Salad,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/card-skeleton';
import { budgetYearsQueryOptions } from '@/features/sync/queries';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { getAccessibleHeatmapCellStyle } from '@/lib/heatmap';
import { formatUnitName } from '@/lib/unit';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { OverviewTrendChart } from './components/overview-trend-chart';
import { formatPercent, NO_DATA_LABEL } from './format';
import { dashboardOverviewQueryOptions } from './queries';

export type DrilldownModuleTab = 'ncds' | 'carb' | 'elderly';

type SortKey =
  | 'unitName'
  | 'ncdsAvgPercent'
  | 'carbAvgPercent'
  | 'elderlyCoveragePercent'
  | 'elderlyWait'
  | 'elderlyRiskPercent';

interface SortState {
  key: SortKey;
  direction: 'asc' | 'desc';
}

const EMPTY_UNITS: DashboardOverviewUnitRow[] = [];
const TEAL_RGB = [13, 148, 136] as const;
const ORANGE_RGB = [234, 88, 12] as const;
const VIOLET_RGB = [124, 58, 237] as const;
const RED_RGB = [239, 68, 68] as const;

const MODULE_DATE_LABELS = [
  ['ncds', '5 บทบาท NCDs'],
  ['carb', 'ชวนนับคาร์บ'],
  ['elderlyWait', 'ผู้สูงอายุที่รอคัดกรอง'],
  ['elderlyOk', 'ผลการคัดกรองผู้สูงอายุ'],
] as const;

function NoData() {
  return <span className="text-sm text-muted-foreground">{NO_DATA_LABEL}</span>;
}

/** Figure of a row for one column, or `null` when the unit has no data for it. */
function getFigure(
  row: DashboardOverviewUnitRow,
  key: Exclude<SortKey, 'unitName'>,
): number | null {
  if (key === 'elderlyWait' && row.elderlyCoveragePercent === null) return null;
  return row[key];
}

function SortIcon({ active, direction }: { active: boolean; direction?: 'asc' | 'desc' }) {
  if (!active)
    return <ChevronsUpDown className="size-3 text-muted-foreground/60" aria-hidden="true" />;
  return direction === 'asc' ? (
    <ChevronUp className="size-3" aria-hidden="true" />
  ) : (
    <ChevronDown className="size-3" aria-hidden="true" />
  );
}

function getAriaSort(sort: SortState | null, key: SortKey): 'ascending' | 'descending' | 'none' {
  if (!sort || sort.key !== key) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

function roundDelta(current: number, previous: number): number {
  return Math.round((current - previous) * 10) / 10;
}

function exportDelta(current: number | null, previous: number | null | undefined): number | string {
  return current === null || previous === null || previous === undefined
    ? '-'
    : roundDelta(current, previous);
}

function formatSignedDelta(delta: number): string {
  if (delta > 0) return `+${delta.toFixed(1)}%`;
  if (delta < 0) return `${delta.toFixed(1)}%`;
  return '0.0%';
}

function DeltaBadge({
  current,
  previous,
  compareYear,
  surface = 'card',
  invertSentiment = false,
  compact = false,
}: {
  current: number | null;
  previous: number | null;
  compareYear: string;
  surface?: 'card' | 'heatmap';
  invertSentiment?: boolean;
  compact?: boolean;
}) {
  if (current === null || previous === null || !compareYear) return null;
  const delta = roundDelta(current, previous);
  const isUp = delta > 0;
  const isDown = delta < 0;
  const isPositiveOutcome = invertSentiment ? isDown : isUp;
  const isNegativeOutcome = invertSentiment ? isUp : isDown;

  const colorClass =
    surface === 'heatmap'
      ? isPositiveOutcome
        ? 'bg-white/95 text-emerald-800 border-emerald-200/80'
        : isNegativeOutcome
          ? 'bg-white/95 text-red-800 border-red-200/80'
          : 'bg-white/95 text-slate-700 border-slate-200/80'
      : isPositiveOutcome
        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
        : isNegativeOutcome
          ? 'bg-red-50 text-red-800 border-red-200'
          : 'bg-slate-100 text-slate-700 border-slate-200';

  const symbol = isUp ? '▲' : isDown ? '▼' : '=';
  const directionLabel = isUp ? 'เพิ่มขึ้น' : isDown ? 'ลดลง' : 'คงที่';
  const text = `${symbol} ${formatSignedDelta(delta)}`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded border font-semibold tabular-nums leading-tight ${
        compact ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]'
      } ${colorClass}`}
      title={`เทียบกับปีงบประมาณ ${compareYear} (${previous}%): ${directionLabel} ${Math.abs(delta).toFixed(1)} จุดร้อยละ`}
    >
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">
        เทียบกับปีงบประมาณ {compareYear}: {directionLabel} {Math.abs(delta).toFixed(1)} จุดร้อยละ
      </span>
    </span>
  );
}

export function OverviewDashboard({
  budgetYear,
  tambons,
  units,
  compareYear,
  onCompareYearChange,
  onDrillDown,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  compareYear: string | null;
  onCompareYearChange: (year: string | null) => void;
  onDrillDown?: (unitCode: string, targetTab: DrilldownModuleTab) => void;
}) {
  const { data, isLoading, error } = useQuery(
    dashboardOverviewQueryOptions(budgetYear, tambons, units),
  );
  const { data: budgetYearsData } = useQuery(budgetYearsQueryOptions);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortState | null>(null);
  const [exporting, setExporting] = useState(false);

  const currentYear = budgetYear ?? data?.budgetYear ?? '';

  const compareYearOptions = useMemo(() => {
    const synced =
      budgetYearsData && !budgetYearsData.error && Array.isArray(budgetYearsData.syncedYears)
        ? budgetYearsData.syncedYears
        : [];
    return synced.filter((y) => y !== currentYear);
  }, [budgetYearsData, currentYear]);

  const activeCompareYear =
    compareYear !== null && compareYearOptions.includes(compareYear) ? compareYear : '';

  const compareQuery = useQuery({
    ...dashboardOverviewQueryOptions(activeCompareYear || undefined, tambons, units),
    enabled: Boolean(activeCompareYear),
  });

  const compareData =
    activeCompareYear && compareQuery.data && !compareQuery.data.error
      ? compareQuery.data
      : undefined;

  const compareUnitByCode = useMemo(() => {
    const map = new Map<string, DashboardOverviewUnitRow>();
    if (!compareData) return map;
    for (const row of compareData.units) {
      if (!row.isUnmapped && row.unitCode) {
        map.set(row.unitCode, row);
      }
    }
    return map;
  }, [compareData]);

  const rawRows = data?.units ?? EMPTY_UNITS;

  const { displayRows, hasUnmapped } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? rawRows.filter(
          (row) =>
            row.unitName.toLowerCase().includes(q) ||
            formatUnitName(row.unitName).toLowerCase().includes(q) ||
            row.tambon.toLowerCase().includes(q) ||
            row.coveredTambons.some((t) => t.toLowerCase().includes(q)) ||
            row.unitCode.toLowerCase().includes(q),
        )
      : rawRows;

    const normalRows = filtered.filter((r) => !r.isUnmapped);
    const unmappedRows = filtered.filter((r) => r.isUnmapped);

    const sortedNormal = sort
      ? [...normalRows].sort((a, b) => {
          const mul = sort.direction === 'asc' ? 1 : -1;
          if (sort.key === 'unitName') {
            return a.unitName.localeCompare(b.unitName, 'th') * mul;
          }
          const valueA = getFigure(a, sort.key);
          const valueB = getFigure(b, sort.key);
          if (valueA === null || valueB === null) {
            // Units without data stay last in both directions
            if (valueA !== valueB) return valueA === null ? 1 : -1;
          } else if (valueA !== valueB) {
            return (valueA - valueB) * mul;
          }
          return a.unitName.localeCompare(b.unitName, 'th');
        })
      : normalRows;

    return {
      displayRows: [...sortedNormal, ...unmappedRows],
      hasUnmapped: unmappedRows.length > 0,
    };
  }, [rawRows, search, sort]);

  function handleSort(key: SortKey) {
    if (!sort || sort.key !== key) {
      setSort({ key, direction: 'asc' });
    } else if (sort.direction === 'asc') {
      setSort({ key, direction: 'desc' });
    } else {
      setSort(null);
    }
  }

  function handleMobileSortSelect(value: string) {
    if (!value) {
      setSort(null);
      return;
    }
    const [key, dir] = value.split(':') as [SortKey, 'asc' | 'desc'];
    setSort({ key, direction: dir });
  }

  async function handleExport() {
    if (exporting || displayRows.length === 0) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const exportRows = displayRows.map((row, idx) => {
        const prev =
          !row.isUnmapped && compareData ? compareUnitByCode.get(row.unitCode) : undefined;
        const baseRow: Record<string, string | number> = {
          ลำดับ: idx + 1,
          รหัสหน่วยบริการ: row.unitCode || '-',
          หน่วยบริการ: row.unitName,
          ตำบลที่ดูแล:
            row.coveredTambons.length > 0 ? row.coveredTambons.join(', ') : row.tambon || '-',
          จำนวนหมู่บ้าน: row.villageCount,
          'อสม. NCDs (ราย)': row.ncdsTotal,
          'NCDs เฉลี่ย (%)': row.ncdsAvgPercent ?? NO_DATA_LABEL,
          'อสม. นับคาร์บ (ราย)': row.carbTotal,
          'นับคาร์บ เฉลี่ย (%)': row.carbAvgPercent ?? NO_DATA_LABEL,
          'ผู้สูงอายุคัดกรองแล้ว (คน)': row.elderlyScreened,
          'ผู้สูงอายุปกติ (คน)': row.elderlyNormal,
          'ผู้สูงอายุเสี่ยง (คน)': row.elderlyRisk,
          'ผู้สูงอายุรอคัดกรอง (คน)': getFigure(row, 'elderlyWait') ?? NO_DATA_LABEL,
          'ความก้าวหน้าผู้สูงอายุ (%)': row.elderlyCoveragePercent ?? NO_DATA_LABEL,
          'ร้อยละความเสี่ยงผู้สูงอายุ (%)': row.elderlyRiskPercent ?? NO_DATA_LABEL,
        };
        if (activeCompareYear && compareData) {
          baseRow[`NCDs เทียบปี ${activeCompareYear} (%)`] = exportDelta(
            row.ncdsAvgPercent,
            prev?.ncdsAvgPercent,
          );
          baseRow[`นับคาร์บ เทียบปี ${activeCompareYear} (%)`] = exportDelta(
            row.carbAvgPercent,
            prev?.carbAvgPercent,
          );
          baseRow[`ผู้สูงอายุ เทียบปี ${activeCompareYear} (%)`] = exportDelta(
            row.elderlyCoveragePercent,
            prev?.elderlyCoveragePercent,
          );
          baseRow[`ความเสี่ยงเทียบปี ${activeCompareYear} (%)`] = exportDelta(
            row.elderlyRiskPercent,
            prev?.elderlyRiskPercent,
          );
        }
        return baseRow;
      });
      const yearPart = currentYear ? `${currentYear}_` : '';
      const comparePart = activeCompareYear && compareData ? `vs_${activeCompareYear}_` : '';
      const filename = `overview_${yearPart}${comparePart}${formatLocalDate()}.xlsx`;
      await downloadExcel(exportRows, filename, 'ภาพรวมหน่วยบริการ');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (error || data?.error || !data) {
    return (
      <Card role="alert">
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ??
            (error instanceof Error ? error.message : 'ไม่สามารถโหลดภาพรวมหน่วยบริการได้')}
        </CardContent>
      </Card>
    );
  }

  const { totals } = data;
  const compareTotals = compareData?.totals;
  const mobileSortValue = sort ? `${sort.key}:${sort.direction}` : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Building2 className="size-5 text-primary" aria-hidden="true" />
            ภาพรวมผลงานรายหน่วยบริการ
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            สรุป 3 งานหลัก (NCDs · นับคาร์บ · คัดกรองผู้สูงอายุ) รายหน่วยบริการ
          </p>
          <p id="overview-data-dates" className="mt-2 text-sm font-medium">
            วันที่ของข้อมูลแต่ละชุด
          </p>
          <dl
            aria-labelledby="overview-data-dates"
            className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground"
          >
            {MODULE_DATE_LABELS.map(([key, label]) => (
              <div key={key} className="flex flex-wrap gap-x-1">
                <dt>{label}:</dt>
                <dd className="tabular-nums">{data.moduleUpdatedAt[key] ?? NO_DATA_LABEL}</dd>
              </div>
            ))}
          </dl>
        </div>

        {compareYearOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <CalendarRange
                className="size-4 text-muted-foreground flex-shrink-0"
                aria-hidden="true"
              />
              <select
                name="compareBudgetYear"
                aria-label="เทียบกับปีงบประมาณ"
                value={activeCompareYear}
                onChange={(e) => onCompareYearChange(e.target.value || null)}
                className="h-10 sm:h-9 flex-1 sm:flex-initial min-w-0 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">ไม่เปรียบเทียบรายปี</option>
                {compareYearOptions.map((y) => (
                  <option key={y} value={y}>
                    เทียบกับปีงบฯ {y}
                  </option>
                ))}
              </select>
            </div>
            {activeCompareYear && compareQuery.isFetching && (
              <span
                role="status"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
              >
                <Loader2
                  className="size-3.5 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                กำลังเทียบปี {activeCompareYear}…
              </span>
            )}
          </div>
        )}
      </div>

      {activeCompareYear && (compareQuery.isError || compareQuery.data?.error) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
            ไม่สามารถโหลดข้อมูลเปรียบเทียบปีงบฯ {activeCompareYear} ได้
          </span>
          <button
            type="button"
            onClick={() => {
              void compareQuery.refetch();
            }}
            className="min-h-10 sm:min-h-0 px-2.5 sm:px-1 inline-flex items-center underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            ลองใหม่
          </button>
        </div>
      )}

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>หน่วยบริการในขอบเขต</span>
            <Building2 className="size-4 text-primary flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums">
            {totals.unitCount.toLocaleString('th-TH')}{' '}
            <span className="text-sm font-medium text-muted-foreground">แห่ง</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            รับผิดชอบ {totals.villageCount.toLocaleString('th-TH')} หมู่บ้าน
            {compareData && activeCompareYear ? ` · เทียบปี ${activeCompareYear}` : ''}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>5 บทบาท NCDs เฉลี่ย</span>
            <Activity className="size-4 text-teal-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span
              className={
                totals.ncdsAvgPercent === null
                  ? 'text-lg font-semibold text-muted-foreground'
                  : 'text-2xl font-extrabold tabular-nums text-teal-700'
              }
            >
              {formatPercent(totals.ncdsAvgPercent)}
            </span>
            {compareTotals && (
              <DeltaBadge
                current={totals.ncdsAvgPercent}
                previous={compareTotals.ncdsAvgPercent}
                compareYear={activeCompareYear}
              />
            )}
          </div>
          {totals.ncdsAvgPercent !== null && (
            <>
              <Progress
                value={totals.ncdsAvgPercent}
                className="mt-2 h-1.5"
                aria-label={`5 บทบาท NCDs เฉลี่ย ${totals.ncdsAvgPercent}%`}
              />
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                อสม. {totals.ncdsTotal.toLocaleString('th-TH')} ราย
              </p>
            </>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>ชวนนับคาร์บ เฉลี่ย</span>
            <Salad className="size-4 text-orange-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span
              className={
                totals.carbAvgPercent === null
                  ? 'text-lg font-semibold text-muted-foreground'
                  : 'text-2xl font-extrabold tabular-nums text-orange-700'
              }
            >
              {formatPercent(totals.carbAvgPercent)}
            </span>
            {compareTotals && (
              <DeltaBadge
                current={totals.carbAvgPercent}
                previous={compareTotals.carbAvgPercent}
                compareYear={activeCompareYear}
              />
            )}
          </div>
          {totals.carbAvgPercent !== null && (
            <>
              <Progress
                value={totals.carbAvgPercent}
                className="mt-2 h-1.5"
                aria-label={`ชวนนับคาร์บ เฉลี่ย ${totals.carbAvgPercent}%`}
              />
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                อสม. {totals.carbTotal.toLocaleString('th-TH')} ราย
              </p>
            </>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>ความก้าวหน้าผู้สูงอายุ</span>
            <HeartPulse className="size-4 text-violet-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span
              className={
                totals.elderlyCoveragePercent === null
                  ? 'text-lg font-semibold text-muted-foreground'
                  : 'text-2xl font-extrabold tabular-nums text-violet-700'
              }
            >
              {formatPercent(totals.elderlyCoveragePercent)}
            </span>
            {compareTotals && (
              <DeltaBadge
                current={totals.elderlyCoveragePercent}
                previous={compareTotals.elderlyCoveragePercent}
                compareYear={activeCompareYear}
              />
            )}
          </div>
          {totals.elderlyCoveragePercent !== null && (
            <>
              <Progress
                value={totals.elderlyCoveragePercent}
                className="mt-2 h-1.5"
                aria-label={`ความก้าวหน้าคัดกรองผู้สูงอายุ ${totals.elderlyCoveragePercent}%`}
              />
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                คัดกรองแล้ว {totals.elderlyScreened.toLocaleString('th-TH')} · รอ{' '}
                {totals.elderlyWait.toLocaleString('th-TH')} · เสี่ยง{' '}
                {formatPercent(totals.elderlyRiskPercent)}
              </p>
            </>
          )}
        </Card>
      </div>

      {/* Lazy Collapsible Daily Progress Trend LineChart */}
      <OverviewTrendChart budgetYear={budgetYear} tambons={tambons} units={units} />

      {/* Executive Summary Matrix */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base">ตารางเปรียบเทียบผลงานรายหน่วยบริการ</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                สีเข้มขึ้นหมายถึงร้อยละที่สูงขึ้น (ไม่ระบุเกรดผ่าน/ไม่ผ่าน) ·
                คลิกปุ่มเจาะดูที่แถวหน่วยเพื่อกรองเข้าแท็บงานนั้นทันที
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  autoComplete="off"
                  placeholder="ค้นหาหน่วยบริการ / ตำบล…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-10 sm:h-9 text-base sm:text-sm"
                  aria-label="ค้นหาหน่วยบริการในตารางภาพรวม"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={exporting || displayRows.length === 0}
                className="gap-1.5 h-10 sm:h-9 flex-shrink-0"
              >
                {exporting ? (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                <span className="sr-only sm:not-sr-only">
                  {exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel'}
                </span>
              </Button>
            </div>
          </div>

          {/* Mobile-only sort control */}
          <div className="md:hidden">
            <select
              aria-label="เรียงลำดับหน่วยบริการ"
              value={mobileSortValue}
              onChange={(e) => handleMobileSortSelect(e.target.value)}
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-base shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">เรียงค่าเริ่มต้น (ภาพรวมน้อย → มาก)</option>
              <option value="elderlyCoveragePercent:asc">ความก้าวหน้าผู้สูงอายุ (น้อย → มาก)</option>
              <option value="elderlyCoveragePercent:desc">ความก้าวหน้าผู้สูงอายุ (มาก → น้อย)</option>
              <option value="elderlyWait:desc">ผู้สูงอายุรอคัดกรอง (มาก → น้อย)</option>
              <option value="ncdsAvgPercent:asc">NCDs เฉลี่ย (น้อย → มาก)</option>
              <option value="carbAvgPercent:asc">นับคาร์บ เฉลี่ย (น้อย → มาก)</option>
              <option value="unitName:asc">ชื่อหน่วยบริการ (ก → ฮ)</option>
            </select>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {displayRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              ไม่พบข้อมูลหน่วยบริการตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <>
              {/* Desktop sticky-column heatmap matrix */}
              <div className="hidden md:block overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[960px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="bg-muted">
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'unitName')}
                        className="sticky left-0 z-20 min-w-[215px] border-b border-r bg-muted px-3 py-3 text-left text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('unitName')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          หน่วยบริการ
                          <SortIcon active={sort?.key === 'unitName'} direction={sort?.direction} />
                        </button>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'ncdsAvgPercent')}
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('ncdsAvgPercent')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          NCDs เฉลี่ย
                          <SortIcon
                            active={sort?.key === 'ncdsAvgPercent'}
                            direction={sort?.direction}
                          />
                        </button>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'carbAvgPercent')}
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('carbAvgPercent')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          นับคาร์บ เฉลี่ย
                          <SortIcon
                            active={sort?.key === 'carbAvgPercent'}
                            direction={sort?.direction}
                          />
                        </button>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'elderlyCoveragePercent')}
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('elderlyCoveragePercent')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          คัดกรองผู้สูงอายุ
                          <SortIcon
                            active={sort?.key === 'elderlyCoveragePercent'}
                            direction={sort?.direction}
                          />
                        </button>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'elderlyWait')}
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('elderlyWait')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          รอคัดกรอง
                          <SortIcon
                            active={sort?.key === 'elderlyWait'}
                            direction={sort?.direction}
                          />
                        </button>
                      </th>
                      <th
                        scope="col"
                        aria-sort={getAriaSort(sort, 'elderlyRiskPercent')}
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort('elderlyRiskPercent')}
                          className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          พบเสี่ยง
                          <SortIcon
                            active={sort?.key === 'elderlyRiskPercent'}
                            direction={sort?.direction}
                          />
                        </button>
                      </th>
                      {onDrillDown && (
                        <th
                          scope="col"
                          className="border-b px-2 py-3 text-center text-xs font-semibold"
                        >
                          เจาะดูรายแท็บ
                        </th>
                      )}
                    </tr>
                  </thead>

                  <tbody>
                    {displayRows.map((row) => {
                      const isUnmapped = Boolean(row.isUnmapped);
                      const shortUnit = isUnmapped ? row.unitName : formatUnitName(row.unitName);
                      const prev =
                        !isUnmapped && compareData
                          ? compareUnitByCode.get(row.unitCode)
                          : undefined;
                      return (
                        <tr
                          key={row.unitCode || '__unmapped__'}
                          className={`group ${isUnmapped ? 'bg-muted/30' : ''}`}
                        >
                          <th
                            scope="row"
                            title={row.unitName}
                            className={`sticky left-0 z-10 border-b border-r px-3 py-2.5 text-left align-middle text-xs font-medium group-last:border-b-0 ${
                              isUnmapped ? 'bg-muted' : 'bg-card'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="max-w-[185px] truncate font-semibold">
                                {shortUnit}
                              </span>
                              {isUnmapped && (
                                <Badge variant="outline" className="text-[11px] py-0 px-1.5">
                                  ตกหล่น
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] font-normal text-muted-foreground truncate max-w-[205px]">
                              {isUnmapped
                                ? 'รายการที่ยังจับคู่หน่วยบริการไม่ได้'
                                : `ต.${row.coveredTambons.length > 0 ? row.coveredTambons.join(', ') : row.tambon}${row.villageCount > 0 ? ` · ${row.villageCount} หมู่` : ''}`}
                            </div>
                          </th>

                          <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                            {row.ncdsAvgPercent !== null ? (
                              <div
                                role="group"
                                tabIndex={0}
                                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 font-semibold tabular-nums scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                style={getAccessibleHeatmapCellStyle(TEAL_RGB, row.ncdsAvgPercent)}
                                title={`${row.unitName} · NCDs เฉลี่ย ${row.ncdsAvgPercent}% (อสม. ${row.ncdsTotal} ราย)`}
                                aria-label={`${shortUnit} 5 บทบาท NCDs เฉลี่ย ${row.ncdsAvgPercent} เปอร์เซ็นต์ จาก อสม. ${row.ncdsTotal} ราย`}
                              >
                                <span>{row.ncdsAvgPercent}%</span>
                                {prev && (
                                  <DeltaBadge
                                    current={row.ncdsAvgPercent}
                                    previous={prev.ncdsAvgPercent}
                                    compareYear={activeCompareYear}
                                    surface="heatmap"
                                    compact
                                  />
                                )}
                                <span className="text-[11px] font-normal">
                                  อสม. {row.ncdsTotal.toLocaleString('th-TH')}
                                </span>
                              </div>
                            ) : (
                              <NoData />
                            )}
                          </td>

                          <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                            {row.carbAvgPercent !== null ? (
                              <div
                                role="group"
                                tabIndex={0}
                                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 font-semibold tabular-nums scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                style={getAccessibleHeatmapCellStyle(
                                  ORANGE_RGB,
                                  row.carbAvgPercent,
                                )}
                                title={`${row.unitName} · นับคาร์บ เฉลี่ย ${row.carbAvgPercent}% (อสม. ${row.carbTotal} ราย)`}
                                aria-label={`${shortUnit} ชวนนับคาร์บ เฉลี่ย ${row.carbAvgPercent} เปอร์เซ็นต์ จาก อสม. ${row.carbTotal} ราย`}
                              >
                                <span>{row.carbAvgPercent}%</span>
                                {prev && (
                                  <DeltaBadge
                                    current={row.carbAvgPercent}
                                    previous={prev.carbAvgPercent}
                                    compareYear={activeCompareYear}
                                    surface="heatmap"
                                    compact
                                  />
                                )}
                                <span className="text-[11px] font-normal">
                                  อสม. {row.carbTotal.toLocaleString('th-TH')}
                                </span>
                              </div>
                            ) : (
                              <NoData />
                            )}
                          </td>

                          <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                            {row.elderlyCoveragePercent !== null ? (
                              <div
                                role="group"
                                tabIndex={0}
                                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 font-semibold tabular-nums scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                style={getAccessibleHeatmapCellStyle(
                                  VIOLET_RGB,
                                  row.elderlyCoveragePercent,
                                )}
                                title={`${row.unitName} · คัดกรองแล้ว ${row.elderlyScreened} จาก ${row.elderlyScreened + row.elderlyWait} คน (${row.elderlyCoveragePercent}%)`}
                                aria-label={`${shortUnit} คัดกรองผู้สูงอายุแล้ว ${row.elderlyScreened} จาก ${row.elderlyScreened + row.elderlyWait} คน คิดเป็น ${row.elderlyCoveragePercent} เปอร์เซ็นต์`}
                              >
                                <span>{row.elderlyCoveragePercent}%</span>
                                {prev && (
                                  <DeltaBadge
                                    current={row.elderlyCoveragePercent}
                                    previous={prev.elderlyCoveragePercent}
                                    compareYear={activeCompareYear}
                                    surface="heatmap"
                                    compact
                                  />
                                )}
                                <span className="text-[11px] font-normal">
                                  {row.elderlyScreened.toLocaleString('th-TH')} คน
                                </span>
                              </div>
                            ) : (
                              <NoData />
                            )}
                          </td>

                          <td className="border-b px-2 py-2 text-center align-middle tabular-nums group-last:border-b-0">
                            {row.elderlyCoveragePercent !== null ? (
                              <span
                                className={
                                  row.elderlyWait > 0
                                    ? 'font-semibold text-orange-700'
                                    : 'text-muted-foreground'
                                }
                              >
                                {row.elderlyWait.toLocaleString('th-TH')}
                              </span>
                            ) : (
                              <NoData />
                            )}
                          </td>

                          <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                            {row.elderlyRiskPercent !== null ? (
                              <div
                                role="group"
                                tabIndex={0}
                                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 font-semibold tabular-nums scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                style={getAccessibleHeatmapCellStyle(
                                  RED_RGB,
                                  row.elderlyRiskPercent,
                                )}
                                title={`${row.unitName} · พบเสี่ยง ${row.elderlyRisk} จาก ${row.elderlyScreened} คน (${row.elderlyRiskPercent}%)`}
                                aria-label={`${shortUnit} ผู้สูงอายุพบเสี่ยง ${row.elderlyRisk} จาก ${row.elderlyScreened} คน คิดเป็น ${row.elderlyRiskPercent} เปอร์เซ็นต์`}
                              >
                                <span>{row.elderlyRiskPercent}%</span>
                                {prev && (
                                  <DeltaBadge
                                    current={row.elderlyRiskPercent}
                                    previous={prev.elderlyRiskPercent}
                                    compareYear={activeCompareYear}
                                    surface="heatmap"
                                    invertSentiment
                                    compact
                                  />
                                )}
                                <span className="text-[11px] font-normal">
                                  {row.elderlyRisk.toLocaleString('th-TH')} คน
                                </span>
                              </div>
                            ) : (
                              <NoData />
                            )}
                          </td>

                          {onDrillDown && (
                            <td className="border-b px-2 py-2 text-center align-middle group-last:border-b-0">
                              {isUnmapped ? (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onDrillDown(row.unitCode, 'ncds')}
                                    className="px-2 py-1 rounded text-xs font-medium bg-teal-50 text-teal-700 hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    aria-label={`เจาะดู 5 บทบาท NCDs ของ ${shortUnit}`}
                                  >
                                    NCDs
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDrillDown(row.unitCode, 'carb')}
                                    className="px-2 py-1 rounded text-xs font-medium bg-orange-50 text-orange-700 hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    aria-label={`เจาะดู นับคาร์บ ของ ${shortUnit}`}
                                  >
                                    คาร์บ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDrillDown(row.unitCode, 'elderly')}
                                    className="px-2 py-1 rounded text-xs font-medium bg-violet-50 text-violet-700 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    aria-label={`เจาะดู คัดกรองผู้สูงอายุ ของ ${shortUnit}`}
                                  >
                                    ผู้สูงอายุ
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Intensity legend matching DESIGN.md §5.2 */}
              <div className="hidden md:flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>น้อย</span>
                <div
                  className="h-2.5 w-28 rounded-full"
                  style={{
                    background:
                      'linear-gradient(to right, rgba(13,148,136,0.10), rgba(13,148,136,0.88))',
                  }}
                  aria-hidden="true"
                />
                <span>มาก</span>
                <span className="ml-1">· วางเมาส์หรือโฟกัสที่ช่องเพื่อดูรายละเอียดจำนวน</span>
              </div>

              {/* Mobile card list (<768px) */}
              <div className="md:hidden">
                <MobileCardList
                  records={displayRows}
                  getKey={(row) => row.unitCode || '__unmapped__'}
                  page={1}
                  totalPages={1}
                  pageSize={Math.max(1, displayRows.length)}
                  total={displayRows.length}
                  startIndex={0}
                  onPageChange={() => {}}
                  renderCard={(row) => {
                    const isUnmapped = Boolean(row.isUnmapped);
                    const shortUnit = isUnmapped ? row.unitName : formatUnitName(row.unitName);
                    const prev =
                      !isUnmapped && compareData ? compareUnitByCode.get(row.unitCode) : undefined;
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">{shortUnit}</div>
                            <div className="text-xs text-muted-foreground">
                              {isUnmapped
                                ? 'รายการที่ยังจับคู่หน่วยบริการไม่ได้'
                                : `ต.${row.coveredTambons.length > 0 ? row.coveredTambons.join(', ') : row.tambon}${row.villageCount > 0 ? ` · ${row.villageCount} หมู่บ้าน` : ''}`}
                            </div>
                          </div>
                          {isUnmapped && (
                            <Badge variant="outline" className="text-[11px]">
                              ตกหล่น
                            </Badge>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5 sm:p-2 space-y-0.5">
                            <div className="text-[11px] text-muted-foreground">NCDs</div>
                            {row.ncdsAvgPercent !== null ? (
                              <div className="font-bold text-sm tabular-nums text-teal-700">
                                {row.ncdsAvgPercent}%
                              </div>
                            ) : (
                              <NoData />
                            )}
                            {prev &&
                              row.ncdsAvgPercent !== null &&
                              prev.ncdsAvgPercent !== null && (
                                <div className="flex justify-center">
                                  <DeltaBadge
                                    current={row.ncdsAvgPercent}
                                    previous={prev.ncdsAvgPercent}
                                    compareYear={activeCompareYear}
                                    compact
                                  />
                                </div>
                              )}
                            {row.ncdsAvgPercent !== null && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                อสม. {row.ncdsTotal.toLocaleString('th-TH')}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5 sm:p-2 space-y-0.5">
                            <div className="text-[11px] text-muted-foreground">นับคาร์บ</div>
                            {row.carbAvgPercent !== null ? (
                              <div className="font-bold text-sm tabular-nums text-orange-700">
                                {row.carbAvgPercent}%
                              </div>
                            ) : (
                              <NoData />
                            )}
                            {prev &&
                              row.carbAvgPercent !== null &&
                              prev.carbAvgPercent !== null && (
                                <div className="flex justify-center">
                                  <DeltaBadge
                                    current={row.carbAvgPercent}
                                    previous={prev.carbAvgPercent}
                                    compareYear={activeCompareYear}
                                    compact
                                  />
                                </div>
                              )}
                            {row.carbAvgPercent !== null && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                อสม. {row.carbTotal.toLocaleString('th-TH')}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5 sm:p-2 space-y-0.5">
                            <div className="text-[11px] text-muted-foreground">ผู้สูงอายุ</div>
                            {row.elderlyCoveragePercent !== null ? (
                              <div className="font-bold text-sm tabular-nums text-violet-700">
                                {row.elderlyCoveragePercent}%
                              </div>
                            ) : (
                              <NoData />
                            )}
                            {prev &&
                              row.elderlyCoveragePercent !== null &&
                              prev.elderlyCoveragePercent !== null && (
                                <div className="flex justify-center">
                                  <DeltaBadge
                                    current={row.elderlyCoveragePercent}
                                    previous={prev.elderlyCoveragePercent}
                                    compareYear={activeCompareYear}
                                    compact
                                  />
                                </div>
                              )}
                            {row.elderlyCoveragePercent !== null && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                รอ {row.elderlyWait.toLocaleString('th-TH')} · เสี่ยง{' '}
                                {formatPercent(row.elderlyRiskPercent)}
                              </div>
                            )}
                          </div>
                        </div>

                        {onDrillDown && !isUnmapped && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => onDrillDown(row.unitCode, 'ncds')}
                              aria-label={`เจาะดู 5 บทบาท NCDs ของ ${shortUnit}`}
                              className="inline-flex items-center gap-1 min-h-10 px-3 rounded-md text-xs font-medium bg-teal-50 text-teal-700 hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              NCDs <ArrowUpRight className="size-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDrillDown(row.unitCode, 'carb')}
                              aria-label={`เจาะดู นับคาร์บ ของ ${shortUnit}`}
                              className="inline-flex items-center gap-1 min-h-10 px-3 rounded-md text-xs font-medium bg-orange-50 text-orange-700 hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              นับคาร์บ <ArrowUpRight className="size-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDrillDown(row.unitCode, 'elderly')}
                              aria-label={`เจาะดู คัดกรองผู้สูงอายุ ของ ${shortUnit}`}
                              className="inline-flex items-center gap-1 min-h-10 px-3 rounded-md text-xs font-medium bg-violet-50 text-violet-700 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              ผู้สูงอายุ <ArrowUpRight className="size-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              </div>

              {hasUnmapped && (
                <div className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <Info className="size-4 flex-shrink-0 mt-0.5 text-primary" aria-hidden="true" />
                  <span>
                    แถว <strong>ยังไม่ระบุหน่วยบริการ</strong> รวมรายการที่ยังจับคู่หน่วยบริการไม่ได้ในชุดข้อมูลที่เลือก
                    (เช่น ผู้คัดกรองผู้สูงอายุที่ชื่อยังไม่ตรงทะเบียน อสม. NCDs — แสดงเฉพาะระดับ สสอ.
                    เพื่อให้ผลรวมทุกแถวตรงกับ KPI ด้านบน 100%)
                  </span>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
