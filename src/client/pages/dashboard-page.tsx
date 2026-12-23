import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { isDistrictRole } from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  HeartPulse,
  LayoutGrid,
  Salad,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Header } from '@/components/layout/header';
import { Skeleton } from '@/components/ui/card-skeleton';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { TambonMultiSelect } from '@/components/tambon-multi-select';
import { UnitMultiSelect } from '@/components/unit-multi-select';
import { useAuth } from '@/hooks/use-auth';
import { formatUnitName } from '@/lib/unit';
import {
  buildDashboardBudgetYears,
  getCurrentBudgetYear,
  normalizeBudgetYear,
} from '@/lib/budget-year';
import { budgetYearsQueryOptions } from '@/features/sync/queries';
import { dashboardUnitsQueryOptions } from '@/features/overview/queries';
import type { DrilldownModuleTab } from '@/features/overview/overview-dashboard';
import type { DashboardUnitOption } from '@/types/api';

const OverviewDashboard = lazy(() =>
  import('@/features/overview/overview-dashboard').then((m) => ({
    default: m.OverviewDashboard,
  })),
);
const NcdsDashboard = lazy(() =>
  import('@/features/ncds/ncds-dashboard').then((m) => ({ default: m.NcdsDashboard })),
);
const CarbDashboard = lazy(() =>
  import('@/features/carb/carb-dashboard').then((m) => ({ default: m.CarbDashboard })),
);
const ElderlyDashboard = lazy(() =>
  import('@/features/elderly/elderly-dashboard').then((m) => ({ default: m.ElderlyDashboard })),
);

const EMPTY_UNIT_OPTIONS: DashboardUnitOption[] = [];
const EMPTY_STRINGS: string[] = [];

function DashboardSkeleton() {
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[300px] rounded-xl" />
    </div>
  );
}

/**
 * GlobalFilterBar — fiscal year selector + cascading Tambon & Service-Unit multi-selects.
 * Drives all dashboard tabs (Overview, NCDs, CARB, Elderly) with independent per-year caches.
 */
function GlobalFilterBar({
  budgetYear,
  budgetYears,
  isBudgetYearsPending,
  onBudgetYearChange,
  tambons,
  selectedTambons,
  onTambonsChange,
  unitOptions,
  selectedUnits,
  onUnitsChange,
  canSelectMultipleUnits,
  unitsError,
  onRetryUnits,
}: {
  budgetYear: string;
  budgetYears: string[];
  isBudgetYearsPending: boolean;
  onBudgetYearChange: (year: string) => void;
  tambons: string[];
  selectedTambons: string[];
  onTambonsChange: (v: string[]) => void;
  unitOptions: DashboardUnitOption[];
  selectedUnits: string[];
  onUnitsChange: (v: string[]) => void;
  canSelectMultipleUnits: boolean;
  unitsError?: boolean;
  onRetryUnits?: () => void;
}) {
  const { data: user } = useAuth();
  const scopedUnitLabels =
    user && !isDistrictRole(user) && user.unitNames && user.unitNames.length > 0
      ? user.unitNames.map((name) => formatUnitName(name))
      : [];

  // Cascading unit dropdown options: narrow by selected tambons while preserving already-selected units
  const visibleUnitOptions = useMemo(() => {
    if (selectedTambons.length === 0) return unitOptions;
    const tambonSet = new Set(selectedTambons);
    const selectedSet = new Set(selectedUnits);
    return unitOptions.filter(
      (u) =>
        selectedSet.has(u.code) ||
        tambonSet.has(u.tambon) ||
        u.coveredTambons.some((t) => tambonSet.has(t)),
    );
  }, [unitOptions, selectedTambons, selectedUnits]);

  const hasActiveFilters = selectedTambons.length > 0 || selectedUnits.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b bg-muted/30 rounded-t-2xl">
      <div className="flex items-center gap-1.5">
        <Calendar className="size-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
        <select
          aria-label="เลือกปีงบประมาณ"
          value={budgetYear}
          onChange={(e) => onBudgetYearChange(e.target.value)}
          disabled={isBudgetYearsPending}
          className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          {budgetYears.map((y) => (
            <option key={y} value={y}>
              ปีงบประมาณ {y}
            </option>
          ))}
        </select>
      </div>

      {tambons.length > 1 && (
        <TambonMultiSelect
          options={tambons}
          selected={selectedTambons}
          onChange={onTambonsChange}
        />
      )}

      {canSelectMultipleUnits && (
        <UnitMultiSelect
          options={visibleUnitOptions}
          selected={selectedUnits}
          onChange={onUnitsChange}
        />
      )}

      {!canSelectMultipleUnits && scopedUnitLabels.length > 0 && (
        <Badge
          variant="secondary"
          className="gap-1 font-normal text-xs py-1 max-w-full min-w-0"
          title={`ขอบเขตหน่วยบริการที่ได้รับสิทธิ์: ${scopedUnitLabels.join(', ')}`}
        >
          <Building2 className="size-3 text-primary flex-shrink-0" aria-hidden="true" />
          <span className="truncate">หน่วยบริการ: {scopedUnitLabels.join(', ')}</span>
        </Badge>
      )}

      {hasActiveFilters && (
        <button
          type="button"
          onClick={() => {
            onTambonsChange([]);
            onUnitsChange([]);
          }}
          className="min-h-10 sm:min-h-0 px-1.5 text-xs text-muted-foreground hover:text-foreground underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ล้างตัวกรอง
        </button>
      )}

      {unitsError && (
        <div
          role="alert"
          className="inline-flex items-center gap-1.5 text-xs text-destructive ml-auto"
        >
          <AlertCircle className="size-3.5 flex-shrink-0" aria-hidden="true" />
          <span>โหลดรายการหน่วยบริการไม่สำเร็จ</span>
          {onRetryUnits && (
            <button
              type="button"
              onClick={onRetryUnits}
              className="underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              ลองใหม่
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function DashboardPage() {
  const { data: user } = useAuth();
  const tabsRef = useRef<HTMLDivElement>(null);
  const [globalTambons, setGlobalTambons] = useState<string[]>([]);
  const [globalUnits, setGlobalUnits] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [selectedTab, setSelectedTab] = useState<string | null>(null);

  const fallbackCurrentYear = useMemo(() => getCurrentBudgetYear(), []);
  const { data: budgetYearsData, isPending: isBudgetYearsPending } =
    useQuery(budgetYearsQueryOptions);

  const validBudgetYears = budgetYearsData && !budgetYearsData.error ? budgetYearsData : undefined;
  const currentBudgetYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ?? fallbackCurrentYear;
  const defaultBudgetYear =
    normalizeBudgetYear(validBudgetYears?.defaultBudgetYear) ?? currentBudgetYear;
  const activeBudgetYear = selectedYear ?? defaultBudgetYear;
  const availableYears = validBudgetYears?.availableYears;
  const budgetYears = useMemo(
    () =>
      buildDashboardBudgetYears(
        [...(Array.isArray(availableYears) ? availableYears : []), defaultBudgetYear],
        currentBudgetYear,
      ),
    [availableYears, defaultBudgetYear, currentBudgetYear],
  );

  const {
    data: unitsData,
    isError: isUnitsError,
    refetch: refetchUnits,
  } = useQuery({
    ...dashboardUnitsQueryOptions(activeBudgetYear),
    enabled: !isBudgetYearsPending,
  });

  const tambonOptions = unitsData?.tambons ?? EMPTY_STRINGS;
  const unitOptions = unitsData?.units ?? EMPTY_UNIT_OPTIONS;

  // Use synchronous `user.unitNames` fallback while `/api/dashboard/units` is loading so
  // multi-unit UNIT_ADMIN/STAFF users immediately land on `overview` without flashing `ncds`.
  const canSelectMultipleUnits =
    isDistrictRole(user) ||
    (unitsData ? unitOptions.length >= 2 : (user?.unitNames?.length ?? 0) >= 2);
  const showOverviewTab = canSelectMultipleUnits;

  const defaultTab = showOverviewTab ? 'overview' : 'ncds';
  const activeTab =
    selectedTab && (selectedTab !== 'overview' || showOverviewTab) ? selectedTab : defaultTab;

  const selectedUnitLabels = useMemo(() => {
    if (globalUnits.length === 0) return EMPTY_STRINGS;
    const byCode = new Map(unitOptions.map((u) => [u.code, formatUnitName(u.name)]));
    return globalUnits.map((code) => byCode.get(code) ?? code);
  }, [globalUnits, unitOptions]);

  function handleDrillDown(unitCode: string, targetTab: DrilldownModuleTab) {
    setGlobalTambons([]);
    setGlobalUnits([unitCode]);
    setSelectedTab(targetTab);
    if (tabsRef.current && typeof tabsRef.current.scrollIntoView === 'function') {
      const reduceMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      tabsRef.current.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground focus:shadow-lg"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header budgetYear={activeBudgetYear} />
        <main id="main-content" ref={tabsRef}>
          <Tabs
            value={activeTab}
            onValueChange={setSelectedTab}
            className="bg-card border rounded-2xl"
          >
            <GlobalFilterBar
              budgetYear={activeBudgetYear}
              budgetYears={budgetYears}
              isBudgetYearsPending={isBudgetYearsPending}
              onBudgetYearChange={setSelectedYear}
              tambons={tambonOptions}
              selectedTambons={globalTambons}
              onTambonsChange={setGlobalTambons}
              unitOptions={unitOptions}
              selectedUnits={globalUnits}
              onUnitsChange={setGlobalUnits}
              canSelectMultipleUnits={canSelectMultipleUnits}
              unitsError={isUnitsError}
              onRetryUnits={() => {
                void refetchUnits();
              }}
            />
            <div className="overflow-x-auto">
              <TabsList className="bg-transparent border-b rounded-none p-0 h-auto flex w-max">
                {showOverviewTab && (
                  <TabsTrigger
                    value="overview"
                    className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none"
                  >
                    <LayoutGrid className="size-5" aria-hidden="true" />
                    <span>ภาพรวมหน่วยบริการ</span>
                  </TabsTrigger>
                )}
                <TabsTrigger value="ncds" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                  <Activity className="size-5" aria-hidden="true" />
                  <span>5 บทบาท NCDs</span>
                </TabsTrigger>
                <TabsTrigger value="carb" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                  <Salad className="size-5" aria-hidden="true" />
                  <span>นับคาร์บ</span>
                </TabsTrigger>
                <TabsTrigger
                  value="elderly"
                  className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none"
                >
                  <HeartPulse className="size-5" aria-hidden="true" />
                  <span>คัดกรองผู้สูงอายุ</span>
                </TabsTrigger>
              </TabsList>
            </div>
            {showOverviewTab && (
              <TabsContent value="overview" className="p-4 sm:p-6 mt-0">
                <ChunkErrorBoundary>
                  {isBudgetYearsPending ? (
                    <DashboardSkeleton />
                  ) : (
                    <Suspense fallback={<DashboardSkeleton />}>
                      <OverviewDashboard
                        budgetYear={activeBudgetYear}
                        tambons={globalTambons}
                        units={globalUnits}
                        onDrillDown={handleDrillDown}
                      />
                    </Suspense>
                  )}
                </ChunkErrorBoundary>
              </TabsContent>
            )}
            <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
              <ChunkErrorBoundary>
                {isBudgetYearsPending ? (
                  <DashboardSkeleton />
                ) : (
                  <Suspense fallback={<DashboardSkeleton />}>
                    <NcdsDashboard
                      tambons={globalTambons}
                      units={globalUnits}
                      unitOptions={unitOptions}
                      unitLabels={selectedUnitLabels}
                      budgetYear={activeBudgetYear}
                    />
                  </Suspense>
                )}
              </ChunkErrorBoundary>
            </TabsContent>
            <TabsContent value="carb" className="p-4 sm:p-6 mt-0">
              <ChunkErrorBoundary>
                {isBudgetYearsPending ? (
                  <DashboardSkeleton />
                ) : (
                  <Suspense fallback={<DashboardSkeleton />}>
                    <CarbDashboard
                      tambons={globalTambons}
                      units={globalUnits}
                      unitOptions={unitOptions}
                      unitLabels={selectedUnitLabels}
                      budgetYear={activeBudgetYear}
                    />
                  </Suspense>
                )}
              </ChunkErrorBoundary>
            </TabsContent>
            <TabsContent value="elderly" className="p-4 sm:p-6 mt-0">
              <ChunkErrorBoundary>
                {isBudgetYearsPending ? (
                  <DashboardSkeleton />
                ) : (
                  <Suspense fallback={<DashboardSkeleton />}>
                    <ElderlyDashboard
                      tambons={globalTambons}
                      units={globalUnits}
                      unitLabels={selectedUnitLabels}
                      budgetYear={activeBudgetYear}
                    />
                  </Suspense>
                )}
              </ChunkErrorBoundary>
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}
