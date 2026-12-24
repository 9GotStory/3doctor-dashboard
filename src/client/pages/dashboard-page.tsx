import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { isDistrictRole } from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  HeartPulse,
  Info,
  LayoutGrid,
  Salad,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Header } from '@/components/layout/header';
import { Skeleton } from '@/components/ui/card-skeleton';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { TambonMultiSelect } from '@/components/tambon-multi-select';
import { UnitMultiSelect } from '@/components/unit-multi-select';
import { useAuth } from '@/hooks/use-auth';
import { useLatestSearchParams } from '@/hooks/use-latest-search-params';
import {
  parseDashboardView,
  resolveDashboardView,
  resolveLinkedYear,
  serializeDashboardView,
  type DashboardTab,
  type DashboardView,
} from '@/lib/dashboard-view';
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

function toggleValue(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}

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
  onTambonToggle,
  onTambonsClear,
  unitOptions,
  selectedUnits,
  onUnitToggle,
  onUnitsClear,
  onClearFilters,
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
  onTambonToggle: (tambon: string) => void;
  onTambonsClear: () => void;
  unitOptions: DashboardUnitOption[];
  selectedUnits: string[];
  onUnitToggle: (code: string) => void;
  onUnitsClear: () => void;
  onClearFilters: () => void;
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
          onToggle={onTambonToggle}
          onClear={onTambonsClear}
        />
      )}

      {canSelectMultipleUnits && (
        <UnitMultiSelect
          options={visibleUnitOptions}
          selected={selectedUnits}
          onToggle={onUnitToggle}
          onClear={onUnitsClear}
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
          onClick={onClearFilters}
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

/** Same wording for "no access" and "does not exist", and never names the rejected value. */
function RejectedFiltersNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
    >
      <span className="inline-flex items-center gap-1.5">
        <Info className="size-4 flex-shrink-0" aria-hidden="true" />
        ตัวกรองบางรายการในลิงก์ใช้ไม่ได้ จึงแสดงข้อมูลตามสิทธิ์ของคุณ
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="ปิดข้อความแจ้งเตือน"
        className="inline-flex size-10 sm:size-8 flex-shrink-0 items-center justify-center rounded-md hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function DashboardPage() {
  const { data: user } = useAuth();
  const tabsRef = useRef<HTMLDivElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const getLatestSearchParams = useLatestSearchParams();
  const [showRejectedNotice, setShowRejectedNotice] = useState(false);
  // Deactivated units keep an overview row while they have data, but are not selectable options.
  const [drilledUnits, setDrilledUnits] = useState(EMPTY_STRINGS);
  const linkedView = useMemo(() => parseDashboardView(searchParams), [searchParams]);

  const fallbackCurrentYear = useMemo(() => getCurrentBudgetYear(), []);
  const { data: budgetYearsData, isPending: isBudgetYearsPending } =
    useQuery(budgetYearsQueryOptions);

  const validBudgetYears = budgetYearsData && !budgetYearsData.error ? budgetYearsData : undefined;
  const currentBudgetYear =
    normalizeBudgetYear(validBudgetYears?.currentBudgetYear) ?? fallbackCurrentYear;
  const defaultBudgetYear =
    normalizeBudgetYear(validBudgetYears?.defaultBudgetYear) ?? currentBudgetYear;
  const availableYears = validBudgetYears?.availableYears;
  const budgetYears = useMemo(
    () =>
      buildDashboardBudgetYears(
        [...(Array.isArray(availableYears) ? availableYears : []), defaultBudgetYear],
        currentBudgetYear,
      ),
    [availableYears, defaultBudgetYear, currentBudgetYear],
  );
  // Without the list of fiscal years a linked year cannot be judged, so it is kept as is.
  const knownYears = validBudgetYears ? budgetYears : null;
  const activeBudgetYear = resolveLinkedYear(linkedView.view, knownYears) ?? defaultBudgetYear;
  const yearOptions = budgetYears.includes(activeBudgetYear)
    ? budgetYears
    : [activeBudgetYear, ...budgetYears];

  const {
    data: unitsData,
    isError: isUnitsError,
    isPending: isUnitsPending,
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
  const defaultTab: DashboardTab = showOverviewTab ? 'overview' : 'ncds';

  const { view, hasRejectedFilters } = useMemo(
    () =>
      resolveDashboardView(linkedView, {
        years: knownYears,
        compareYears: validBudgetYears?.syncedYears ?? null,
        defaultYear: defaultBudgetYear,
        tambons: unitsData?.tambons ?? null,
        unitCodes: unitsData ? [...unitsData.units.map((u) => u.code), ...drilledUnits] : null,
        defaultTab,
        canViewOverview: showOverviewTab,
      }),
    [
      linkedView,
      knownYears,
      validBudgetYears,
      defaultBudgetYear,
      unitsData,
      drilledUnits,
      defaultTab,
      showOverviewTab,
    ],
  );
  const activeTab = view.tab ?? defaultTab;
  const { tambons: globalTambons, units: globalUnits } = view;

  const isViewSettled = Boolean(user) && !isBudgetYearsPending && !isUnitsPending;
  // Linked filters must be checked before any module query can carry them.
  const isModuleDataBlocked =
    isBudgetYearsPending ||
    (isUnitsPending && (globalTambons.length > 0 || globalUnits.length > 0));

  if (isViewSettled && hasRejectedFilters && !showRejectedNotice) {
    setShowRejectedNotice(true);
  }

  useEffect(() => {
    if (!isViewSettled) return;
    // A newer URL is about to render; cleaning this one would overwrite it.
    if (getLatestSearchParams().toString() !== searchParams.toString()) return;
    const cleaned = serializeDashboardView(view);
    if (cleaned.toString() !== searchParams.toString()) setSearchParams(cleaned, { replace: true });
  }, [isViewSettled, view, searchParams, getLatestSearchParams, setSearchParams]);

  function updateView(
    change: Partial<DashboardView> | ((latest: DashboardView) => Partial<DashboardView>),
    history: 'push' | 'replace',
  ) {
    const { view: latest } = parseDashboardView(getLatestSearchParams());
    const patch = typeof change === 'function' ? change(latest) : change;
    const next = { ...latest, ...patch };
    if (next.tab === defaultTab) next.tab = null;
    // A comparison belongs to one fiscal year on the overview tab.
    if (patch.tab || patch.year) next.compare = null;
    setSearchParams(serializeDashboardView(next), { replace: history === 'replace' });
  }

  const selectedUnitLabels = useMemo(() => {
    if (globalUnits.length === 0) return EMPTY_STRINGS;
    const byCode = new Map(unitOptions.map((u) => [u.code, formatUnitName(u.name)]));
    return globalUnits.map((code) => byCode.get(code) ?? code);
  }, [globalUnits, unitOptions]);

  function handleDrillDown(unitCode: string, targetTab: DrilldownModuleTab) {
    setDrilledUnits((codes) => (codes.includes(unitCode) ? codes : [...codes, unitCode]));
    updateView({ tambons: [], units: [unitCode], tab: targetTab }, 'push');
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
            // Automatic activation reacts to focus: it would push twice per click and undo Back.
            activationMode="manual"
            onValueChange={(tab) => updateView({ tab: tab as DashboardTab }, 'push')}
            className="bg-card border rounded-2xl"
          >
            <GlobalFilterBar
              budgetYear={activeBudgetYear}
              budgetYears={yearOptions}
              isBudgetYearsPending={isBudgetYearsPending}
              onBudgetYearChange={(year) => updateView({ year }, 'replace')}
              tambons={tambonOptions}
              selectedTambons={globalTambons}
              onTambonToggle={(tambon) =>
                updateView(({ tambons }) => ({ tambons: toggleValue(tambons, tambon) }), 'replace')
              }
              onTambonsClear={() => updateView({ tambons: [] }, 'replace')}
              unitOptions={unitOptions}
              selectedUnits={globalUnits}
              onUnitToggle={(code) =>
                updateView(({ units }) => ({ units: toggleValue(units, code) }), 'replace')
              }
              onUnitsClear={() => updateView({ units: [] }, 'replace')}
              onClearFilters={() => updateView({ tambons: [], units: [] }, 'replace')}
              canSelectMultipleUnits={canSelectMultipleUnits}
              unitsError={isUnitsError}
              onRetryUnits={() => {
                void refetchUnits();
              }}
            />
            {showRejectedNotice && (
              <RejectedFiltersNotice onDismiss={() => setShowRejectedNotice(false)} />
            )}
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
                  {isModuleDataBlocked ? (
                    <DashboardSkeleton />
                  ) : (
                    <Suspense fallback={<DashboardSkeleton />}>
                      <OverviewDashboard
                        budgetYear={activeBudgetYear}
                        tambons={globalTambons}
                        units={globalUnits}
                        compareYear={view.compare}
                        onCompareYearChange={(compare) => updateView({ compare }, 'replace')}
                        onDrillDown={handleDrillDown}
                      />
                    </Suspense>
                  )}
                </ChunkErrorBoundary>
              </TabsContent>
            )}
            <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
              <ChunkErrorBoundary>
                {isModuleDataBlocked ? (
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
                {isModuleDataBlocked ? (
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
                {isModuleDataBlocked ? (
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
