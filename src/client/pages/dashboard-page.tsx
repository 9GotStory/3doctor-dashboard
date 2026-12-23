import { lazy, Suspense, useMemo, useState } from 'react';
import { isDistrictRole } from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Activity, Building2, Calendar, Salad, HeartPulse } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Header } from '@/components/layout/header';
import { Skeleton } from '@/components/ui/card-skeleton';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { TambonMultiSelect } from '@/components/tambon-multi-select';
import { useAuth } from '@/hooks/use-auth';
import { api } from '@/lib/api';
import { formatUnitName } from '@/lib/unit';
import {
  buildDashboardBudgetYears,
  getCurrentBudgetYear,
  normalizeBudgetYear,
} from '@/lib/budget-year';
import { budgetYearsQueryOptions } from '@/features/sync/queries';

// Lazy-load each feature dashboard so its chunk (charts + components) only
// downloads when the user opens that tab. Initial load gets NCDs only.
// recharts (~150KB) is split across these chunks instead of one big eager blob.
const NcdsDashboard = lazy(() =>
  import('@/features/ncds/ncds-dashboard').then((m) => ({ default: m.NcdsDashboard })),
);
const CarbDashboard = lazy(() =>
  import('@/features/carb/carb-dashboard').then((m) => ({ default: m.CarbDashboard })),
);
const ElderlyDashboard = lazy(() =>
  import('@/features/elderly/elderly-dashboard').then((m) => ({ default: m.ElderlyDashboard })),
);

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
 * GlobalFilterBar — fiscal year selector + multi-tambon selector.
 * Drives all 3 dashboards (NCDs, CARB, Elderly) with independent per-year caches.
 */
function GlobalFilterBar({
  budgetYear,
  budgetYears,
  isBudgetYearsPending,
  onBudgetYearChange,
  selectedTambons,
  onTambonsChange,
}: {
  budgetYear: string;
  budgetYears: string[];
  isBudgetYearsPending: boolean;
  onBudgetYearChange: (year: string) => void;
  selectedTambons: string[];
  onTambonsChange: (v: string[]) => void;
}) {
  const { data: user } = useAuth();
  const { data } = useQuery({
    queryKey: ['tambons', budgetYear] as const,
    queryFn: () => api.getTambons(budgetYear),
    staleTime: 10 * 60 * 1000,
    enabled: !isBudgetYearsPending,
  });
  const tambons = data?.tambons ?? [];
  const scopedUnitLabels =
    user && !isDistrictRole(user) && user.unitNames && user.unitNames.length > 0
      ? user.unitNames.map((name) => formatUnitName(name))
      : [];

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b bg-muted/30">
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
      <TambonMultiSelect options={tambons} selected={selectedTambons} onChange={onTambonsChange} />
      {scopedUnitLabels.length > 0 && (
        <Badge
          variant="secondary"
          className="gap-1 font-normal text-xs py-1 max-w-full min-w-0"
          title={`ขอบเขตหน่วยบริการที่ได้รับสิทธิ์: ${scopedUnitLabels.join(', ')}`}
        >
          <Building2 className="size-3 text-primary flex-shrink-0" aria-hidden="true" />
          <span className="truncate">หน่วยบริการ: {scopedUnitLabels.join(', ')}</span>
        </Badge>
      )}
      {selectedTambons.length > 0 && (
        <button
          type="button"
          onClick={() => onTambonsChange([])}
          className="min-h-10 sm:min-h-0 px-1.5 text-xs text-muted-foreground hover:text-foreground underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ล้างตัวกรอง
        </button>
      )}
    </div>
  );
}

export function DashboardPage() {
  // Global multi-select filter — drives all 3 dashboards.
  // Empty array = all subdistricts (no filter).
  const [globalTambons, setGlobalTambons] = useState<string[]>([]);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);

  const fallbackCurrentYear = useMemo(() => getCurrentBudgetYear(), []);
  const { data: budgetYearsData, isPending: isBudgetYearsPending } =
    useQuery(budgetYearsQueryOptions);

  // Graceful fallback if backend is not yet deployed or returns an error payload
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

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header budgetYear={activeBudgetYear} />
        <main>
          <Tabs defaultValue="ncds" className="bg-card border rounded-2xl overflow-hidden">
            <GlobalFilterBar
              budgetYear={activeBudgetYear}
              budgetYears={budgetYears}
              isBudgetYearsPending={isBudgetYearsPending}
              onBudgetYearChange={setSelectedYear}
              selectedTambons={globalTambons}
              onTambonsChange={setGlobalTambons}
            />
            <div className="overflow-x-auto">
              <TabsList className="bg-transparent border-b rounded-none p-0 h-auto flex w-max">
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
            <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
              <ChunkErrorBoundary>
                {isBudgetYearsPending ? (
                  <DashboardSkeleton />
                ) : (
                  <Suspense fallback={<DashboardSkeleton />}>
                    <NcdsDashboard tambons={globalTambons} budgetYear={activeBudgetYear} />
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
                    <CarbDashboard tambons={globalTambons} budgetYear={activeBudgetYear} />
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
                    <ElderlyDashboard tambons={globalTambons} budgetYear={activeBudgetYear} />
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
