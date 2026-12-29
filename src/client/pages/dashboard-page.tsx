import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { isDistrictRole } from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertCircle, Building2, Info, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Header } from '@/components/layout/header';
import { Skeleton } from '@/components/ui/card-skeleton';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { TambonMultiSelect } from '@/components/tambon-multi-select';
import { UnitMultiSelect } from '@/components/unit-multi-select';
import { useAuth } from '@/hooks/use-auth';
import { KeptChoices } from '@/hooks/use-kept-state';
import { useLatestSearchParams } from '@/hooks/use-latest-search-params';
import {
  DEFAULT_TAB,
  NO_ELDERLY_VIEW,
  parseDashboardView,
  resolveDashboardView,
  resolveLinkedYear,
  serializeDashboardView,
  type DashboardTab,
  type DashboardView,
} from '@/lib/dashboard-view';
import { formatUnitName, narrowUnits } from '@/lib/unit';
import {
  buildDashboardBudgetYears,
  getCurrentBudgetYear,
  normalizeBudgetYear,
} from '@/lib/budget-year';
import { budgetYearsQueryOptions } from '@/features/sync/queries';
import { dashboardUnitsQueryOptions } from '@/features/overview/queries';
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
const SHELL = 'mx-auto w-full max-w-[1240px] px-3.5 sm:px-6';
const TAB_TRIGGER =
  'h-auto min-h-10 flex-none rounded-lg px-3 py-1.5 text-base font-normal text-kram-pale hover:text-white data-[state=active]:bg-kram-line data-[state=active]:font-semibold data-[state=active]:text-white data-[state=active]:shadow-none focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';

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

  const visibleUnitOptions = useMemo(
    () => narrowUnits(unitOptions, selectedTambons, selectedUnits),
    [unitOptions, selectedTambons, selectedUnits],
  );

  const hasActiveFilters = selectedTambons.length > 0 || selectedUnits.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="เลือกปีงบประมาณ"
        value={budgetYear}
        onChange={(e) => onBudgetYearChange(e.target.value)}
        disabled={isBudgetYearsPending}
        className="min-h-10 rounded-lg border border-kram-edge bg-kram-line px-3 text-base text-white hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 lg:text-[15px]"
      >
        {budgetYears.map((y) => (
          <option key={y} value={y}>
            ปีงบประมาณ {y}
          </option>
        ))}
      </select>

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
          className="gap-1 bg-kram-line font-normal text-sm text-white py-1 max-w-full min-w-0"
          title={`ขอบเขตหน่วยบริการที่ได้รับสิทธิ์: ${scopedUnitLabels.join(', ')}`}
        >
          <Building2 className="size-3 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">หน่วยบริการ: {scopedUnitLabels.join(', ')}</span>
        </Badge>
      )}

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="min-h-10 px-1.5 text-sm text-white underline underline-offset-4 rounded-sm focus-visible:outline-2 focus-visible:outline-white"
        >
          ล้างตัวกรอง
        </button>
      )}

      {unitsError && (
        <div role="alert" className="inline-flex items-center gap-1.5 text-sm">
          <AlertCircle className="size-3.5 flex-shrink-0" aria-hidden="true" />
          <span>โหลดรายการหน่วยบริการไม่สำเร็จ</span>
          {onRetryUnits && (
            <button
              type="button"
              onClick={onRetryUnits}
              className="underline underline-offset-4 font-medium focus-visible:outline-2 focus-visible:outline-white rounded-sm"
            >
              ลองใหม่
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function NoUnitNotice() {
  return (
    <div className={`${SHELL} py-8 font-looped text-kram-ink`}>
      <p className="rounded-xl border border-kram-rule bg-white px-4 py-6 text-[15px] sm:px-[22px]">
        บัญชีนี้ไม่มีหน่วยบริการที่ใช้ได้ จึงไม่มีข้อมูลให้แสดง โปรดติดต่อผู้ดูแลระบบของ สสอ.สอง
      </p>
    </div>
  );
}

/** Same wording for "no access" and "does not exist", and never names the rejected value. */
function RejectedFiltersNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div role="status" className="border-b border-kram-rule bg-kram-wash text-sm text-kram-ink">
      <div className={`${SHELL} flex items-center justify-between gap-2 py-1.5`}>
        <span className="inline-flex items-center gap-1.5">
          <Info className="size-4 flex-shrink-0" aria-hidden="true" />
          ตัวกรองบางรายการในลิงก์ใช้ไม่ได้ จึงแสดงข้อมูลตามสิทธิ์ของคุณ
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="ปิดข้อความแจ้งเตือน"
          className="inline-flex size-10 sm:size-8 flex-shrink-0 items-center justify-center rounded-md hover:bg-white focus-visible:outline-2 focus-visible:outline-kram-fill"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { data: user } = useAuth();
  const tabsRef = useRef<HTMLDivElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const getLatestSearchParams = useLatestSearchParams();
  const [showRejectedNotice, setShowRejectedNotice] = useState(false);
  const [noticedSearch, setNoticedSearch] = useState<string | null>(null);
  // Deactivated units keep an overview row while they have data, but are not selectable options.
  const [drilledUnits, setDrilledUnits] = useState(EMPTY_STRINGS);
  const [keptChoices] = useState(() => new Map<string, unknown>());
  /** The overview that the people of an อสม. were opened from. */
  const [openedFrom, setOpenedFrom] = useState<{ screenerHash: string; search: string }>();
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

  // `user.unitNames` stands in while `/api/dashboard/units` loads, so the filter bar does not change
  const canSelectMultipleUnits =
    isDistrictRole(user) ||
    (unitsData ? unitOptions.length >= 2 : (user?.unitNames?.length ?? 0) >= 2);
  // An account of a service unit without an active one: the API answers it with no rows
  const seesNoUnit =
    !isDistrictRole(user) && (unitsData ? unitsData.units : user?.unitNames)?.length === 0;

  const { view, hasRejectedFilters } = useMemo(
    () =>
      resolveDashboardView(linkedView, {
        years: knownYears,
        // The marker shows how an earlier year ended, so later years cannot be compared
        compareYears: validBudgetYears?.syncedYears.filter((y) => y < activeBudgetYear) ?? null,
        defaultYear: defaultBudgetYear,
        tambons: unitsData?.tambons ?? null,
        unitCodes: unitsData ? [...unitsData.units.map((u) => u.code), ...drilledUnits] : null,
      }),
    [
      linkedView,
      knownYears,
      validBudgetYears,
      activeBudgetYear,
      defaultBudgetYear,
      unitsData,
      drilledUnits,
    ],
  );
  const activeTab = view.tab ?? DEFAULT_TAB;
  const { tambons: globalTambons, units: globalUnits } = view;

  const isViewSettled = Boolean(user) && !isBudgetYearsPending && !isUnitsPending;
  // Linked filters must be checked before any module query can carry them.
  const isModuleDataBlocked =
    isBudgetYearsPending ||
    (isUnitsPending && (globalTambons.length > 0 || globalUnits.length > 0));

  // Once per link: a notice closed before the cleaned URL renders must not come back
  const linkedSearch = searchParams.toString();
  if (isViewSettled && hasRejectedFilters && noticedSearch !== linkedSearch) {
    setNoticedSearch(linkedSearch);
    setShowRejectedNotice(true);
  }

  useEffect(() => {
    if (!isViewSettled) return;
    // A newer URL is about to render; cleaning this one would overwrite it.
    if (getLatestSearchParams().toString() !== searchParams.toString()) return;
    const cleaned = serializeDashboardView(view);
    if (cleaned.toString() !== searchParams.toString()) {
      setSearchParams(cleaned, { replace: true });
    }
  }, [isViewSettled, view, searchParams, getLatestSearchParams, setSearchParams]);

  function updateView(
    change: Partial<DashboardView> | ((latest: DashboardView) => Partial<DashboardView>),
    history: 'push' | 'replace',
  ) {
    const { view: latest } = parseDashboardView(getLatestSearchParams());
    const patch = typeof change === 'function' ? change(latest) : change;
    // The view inside the elderly tab goes with the tab
    const next = { ...latest, ...(patch.tab && NO_ELDERLY_VIEW), ...patch };
    if (next.tab === DEFAULT_TAB) next.tab = null;
    // A comparison belongs to one fiscal year on the overview tab.
    if (patch.tab || patch.year) next.compare = null;
    // An อสม. belongs to their service unit
    if (patch.units && !patch.screenerHash) next.screenerHash = null;
    setSearchParams(serializeDashboardView(next), { replace: history === 'replace' });
  }

  /** Lets a link carry this unit, also one that is not an option because it was deactivated. */
  const allowUnit = (code: string) =>
    setDrilledUnits((codes) => (codes.includes(code) ? codes : [...codes, code]));

  function openUnit(unitCode: string, change: Partial<DashboardView>) {
    allowUnit(unitCode);
    updateView({ tambons: [], units: [unitCode], ...change }, 'push');
    scrollToTabs();
  }

  function openPeople(unitCode: string, screenerHash: string) {
    setOpenedFrom({ screenerHash, search: getLatestSearchParams().toString() });
    openUnit(unitCode, {
      // The number on the row counts the chosen tambons only
      tambons: globalTambons,
      tab: 'elderly',
      section: 'list',
      group: 'waiting',
      screenerHash,
    });
  }

  function returnToOverview() {
    // A link that someone sent was opened from nowhere
    if (openedFrom && openedFrom.screenerHash === view.screenerHash) {
      setSearchParams(new URLSearchParams(openedFrom.search));
    } else updateView({ tab: DEFAULT_TAB }, 'push');
    // The pressed button leaves the page
    tabsRef.current?.querySelector<HTMLElement>('[role="tab"]')?.focus({ preventScroll: true });
    scrollToTabs();
  }

  function scrollToTabs() {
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
    <div className="min-h-screen bg-kram-ground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-kram focus:shadow-lg"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>
      <Tabs
        value={activeTab}
        // Automatic activation reacts to focus: it would push twice per click and undo Back.
        activationMode="manual"
        onValueChange={(tab) => {
          updateView({ tab: tab as DashboardTab }, 'push');
        }}
        className="gap-0"
      >
        <div className="bg-kram font-looped text-white">
          <div className={SHELL}>
            <Header />
            <div
              ref={tabsRef}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-kram-line pb-3"
            >
              <TabsList className="-mx-1 h-auto w-auto max-w-full justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-1">
                <TabsTrigger value="overview" className={TAB_TRIGGER}>
                  ภาพรวม
                </TabsTrigger>
                <TabsTrigger value="ncds" className={TAB_TRIGGER}>
                  5 บทบาท NCDs
                </TabsTrigger>
                <TabsTrigger value="carb" className={TAB_TRIGGER}>
                  นับคาร์บ
                </TabsTrigger>
                <TabsTrigger value="elderly" className={TAB_TRIGGER}>
                  คัดกรองผู้สูงอายุ
                </TabsTrigger>
              </TabsList>
              <GlobalFilterBar
                budgetYear={activeBudgetYear}
                budgetYears={yearOptions}
                isBudgetYearsPending={isBudgetYearsPending}
                onBudgetYearChange={(year) => updateView({ year }, 'replace')}
                tambons={tambonOptions}
                selectedTambons={globalTambons}
                onTambonToggle={(tambon) =>
                  updateView(
                    ({ tambons }) => ({ tambons: toggleValue(tambons, tambon) }),
                    'replace',
                  )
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
            </div>
          </div>
        </div>
        {showRejectedNotice && (
          <RejectedFiltersNotice onDismiss={() => setShowRejectedNotice(false)} />
        )}
        <main id="main-content">
          <TabsContent value="overview" className="mt-0">
            <ChunkErrorBoundary>
              {isModuleDataBlocked ? (
                <DashboardSkeleton />
              ) : seesNoUnit ? (
                <NoUnitNotice />
              ) : (
                <Suspense fallback={<DashboardSkeleton />}>
                  <KeptChoices value={keptChoices}>
                    <OverviewDashboard
                      budgetYear={activeBudgetYear}
                      tambons={globalTambons}
                      units={globalUnits}
                      unitOptions={unitOptions}
                      compareYear={view.compare}
                      onCompareYearChange={(compare) => updateView({ compare }, 'replace')}
                      onDrillDown={(unitCode, tab) =>
                        openUnit(unitCode, {
                          tab,
                          ...(tab === 'elderly' && { section: 'list', group: 'waiting' }),
                        })
                      }
                      onOpenVolunteers={(unitCode) =>
                        openUnit(unitCode, {
                          tab: 'elderly',
                          section: 'list',
                          sheets: 'volunteers',
                          state: 'notStarted',
                        })
                      }
                      onOpenPeople={openPeople}
                    />
                  </KeptChoices>
                </Suspense>
              )}
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="ncds" className="mt-0">
            <ChunkErrorBoundary>
              {isModuleDataBlocked ? (
                <DashboardSkeleton />
              ) : (
                <Suspense fallback={<DashboardSkeleton />}>
                  <NcdsDashboard
                    tambons={globalTambons}
                    units={globalUnits}
                    unitOptions={unitOptions}
                    budgetYear={activeBudgetYear}
                  />
                </Suspense>
              )}
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="carb" className="mt-0">
            <ChunkErrorBoundary>
              {isModuleDataBlocked ? (
                <DashboardSkeleton />
              ) : (
                <Suspense fallback={<DashboardSkeleton />}>
                  <CarbDashboard
                    tambons={globalTambons}
                    units={globalUnits}
                    unitOptions={unitOptions}
                    budgetYear={activeBudgetYear}
                  />
                </Suspense>
              )}
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="elderly" className="mt-0">
            <ChunkErrorBoundary>
              {isModuleDataBlocked ? (
                <DashboardSkeleton />
              ) : (
                <Suspense fallback={<DashboardSkeleton />}>
                  <ElderlyDashboard
                    tambons={globalTambons}
                    units={globalUnits}
                    unitOptions={unitOptions}
                    budgetYear={activeBudgetYear}
                    view={view}
                    onViewChange={(change, history) => {
                      change.units?.forEach(allowUnit);
                      updateView(change, history);
                    }}
                    onOpenOverview={returnToOverview}
                    onPickUnit={(focus) => {
                      allowUnit(focus);
                      updateView({ focus }, 'replace');
                    }}
                  />
                </Suspense>
              )}
            </ChunkErrorBoundary>
          </TabsContent>
        </main>
      </Tabs>
    </div>
  );
}
