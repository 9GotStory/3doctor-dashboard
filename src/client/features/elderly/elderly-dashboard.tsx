import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HeartPulse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { elderlyQueryOptions } from './queries';
import type { ElderlyScreenedSummary } from './types';
import { computeDimChartData, computeTambonChartData, computeResultChartData } from './utils';
import { ElderlyKpiCards } from './components/elderly-kpi-cards';
import { ElderlyResultChart } from './components/elderly-result-chart';
import { ElderlyDimChart } from './components/elderly-dim-chart';
import { ElderlyTambonChart } from './components/elderly-tambon-chart';
import { ElderlyUnitPerformanceChart } from './components/elderly-unit-performance-chart';
import { ElderlyActionPlanTab } from './components/elderly-action-plan-tab';
import { ElderlyWaitTable } from './components/elderly-wait-table';
import { ElderlyScreenedTable } from './components/elderly-screened-table';
import type { ElderlyJsonResponse, ElderlyScreenedUnitStat } from '@/types/api';

const EMPTY_UNITS: string[] = [];
const EMPTY_UNIT_STATS: ElderlyScreenedUnitStat[] = [];

export function ElderlyDashboard({
  tambons,
  units = EMPTY_UNITS,
  unitLabels = EMPTY_UNITS,
  budgetYear,
  startView = 'overview',
}: {
  tambons: string[];
  units?: string[];
  unitLabels?: string[];
  budgetYear?: string;
  /** View shown first; the Overview roster links straight to the waiting list. */
  startView?: 'overview' | 'wait';
}) {
  const { data, isLoading, error, refetch } = useQuery(
    elderlyQueryOptions(tambons, budgetYear, units),
  );
  const [activeTab, setActiveTab] = useState<string>(startView);
  const waitSearchRef = useRef<HTMLInputElement>(null);

  // Scope-keyed village filter resets automatically whenever global filters or fiscal year change
  const scopeKey = `${budgetYear ?? ''}|${tambons.join(',')}|${units.join(',')}`;
  const [waitVillageState, setWaitVillageState] = useState<{ key: string; village: string }>({
    key: scopeKey,
    village: '',
  });
  const selectedWaitVillage = waitVillageState.key === scopeKey ? waitVillageState.village : '';
  const setSelectedWaitVillage = (village: string) =>
    setWaitVillageState({ key: scopeKey, village });

  const rawResponse = data as ElderlyJsonResponse | undefined;
  const waitData = rawResponse?.wait && 'records' in rawResponse.wait ? rawResponse.wait : null;
  const screenedData = rawResponse?.screened;
  const summary = screenedData?.summary as ElderlyScreenedSummary | null;

  const unitStats = summary?.units ?? EMPTY_UNIT_STATS;

  const dimChartData = useMemo(() => (summary ? computeDimChartData(summary) : []), [summary]);
  const tambonChartData = useMemo(
    () => (summary ? computeTambonChartData(summary) : []),
    [summary],
  );
  const resultChartData = useMemo(
    () => (summary ? computeResultChartData(summary) : []),
    [summary],
  );

  function handleInspectVillage(villageKey: string) {
    setSelectedWaitVillage(villageKey);
    setActiveTab('wait');
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        waitSearchRef.current?.focus();
      });
    }
  }

  if (isLoading) {
    return (
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">กำลังโหลดข้อมูลผู้สูงอายุ…</span>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[300px] rounded-xl" />
        <Skeleton className="h-[300px] rounded-xl" />
      </div>
    );
  }

  if (error || rawResponse?.error) {
    return (
      <Card role="alert">
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-destructive">
            {rawResponse?.error ??
              (error instanceof Error ? error.message : 'ไม่สามารถโหลดข้อมูลผู้สูงอายุได้')}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-10 sm:h-9"
            onClick={() => {
              void refetch();
            }}
          >
            ลองใหม่
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!waitData && !screenedData) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          ไม่มีข้อมูลผู้สูงอายุ หรือยังไม่ได้ sync
        </CardContent>
      </Card>
    );
  }

  const filterLabelParts: string[] = [];
  if (tambons.length > 0) filterLabelParts.push(`ตำบล: ${tambons.join(', ')}`);
  if (unitLabels.length > 0) filterLabelParts.push(`หน่วย: ${unitLabels.join(', ')}`);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <HeartPulse className="size-5 text-violet-700" aria-hidden="true" />
          ผู้สูงอายุ
        </h2>
        <p className="text-sm text-muted-foreground mt-1 tabular-nums">
          {(screenedData?.total ?? 0).toLocaleString('th-TH')} คนคัดกรองแล้ว ·{' '}
          {(waitData?.total ?? 0).toLocaleString('th-TH')} คนรอคัดกรอง · อัปเดต:{' '}
          {screenedData?.updatedAt ?? waitData?.updatedAt ?? '—'}
          {filterLabelParts.length > 0 && (
            <span className="ml-2 text-violet-700 font-medium">
              · กรอง: {filterLabelParts.join(' | ')}
            </span>
          )}
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="overflow-x-auto py-1 -my-1 px-0.5 -mx-0.5">
          <TabsList aria-label="มุมมองข้อมูลผู้สูงอายุ" className="flex w-max h-auto min-h-11 sm:min-h-9">
            <TabsTrigger value="overview" className="min-h-10 sm:min-h-8">
              ภาพรวม
            </TabsTrigger>
            <TabsTrigger value="action-plan" className="min-h-10 sm:min-h-8">
              <span className="sm:hidden">ใบงานหมู่บ้าน</span>
              <span className="hidden sm:inline">ใบงานรายหมู่บ้าน / อสม.</span>
            </TabsTrigger>
            <TabsTrigger value="wait" className="min-h-10 sm:min-h-8">
              <span className="sm:hidden tabular-nums">
                รอ ({(waitData?.total ?? 0).toLocaleString('th-TH')})
              </span>
              <span className="hidden sm:inline tabular-nums">
                รอคัดกรอง ({(waitData?.total ?? 0).toLocaleString('th-TH')})
              </span>
            </TabsTrigger>
            <TabsTrigger value="screened" className="min-h-10 sm:min-h-8">
              <span className="sm:hidden tabular-nums">
                แล้ว ({(screenedData?.total ?? 0).toLocaleString('th-TH')})
              </span>
              <span className="hidden sm:inline tabular-nums">
                คัดกรองแล้ว ({(screenedData?.total ?? 0).toLocaleString('th-TH')})
              </span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ─── Tab: ภาพรวม ─── */}
        <TabsContent value="overview" className="space-y-6 mt-4">
          <ElderlyKpiCards
            screened={screenedData?.total ?? 0}
            wait={waitData?.total ?? 0}
            normal={summary?.normal ?? 0}
            risk={summary?.risk ?? 0}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ElderlyResultChart data={resultChartData} />
            <ElderlyTambonChart data={tambonChartData} unitData={unitStats} />
          </div>

          {unitStats.length >= 2 && (
            <ElderlyUnitPerformanceChart data={unitStats} budgetYear={budgetYear} />
          )}

          <ElderlyDimChart data={dimChartData} />
        </TabsContent>

        {/* ─── Tab: ใบงานรายหมู่บ้าน / อสม. (Lazy) ─── */}
        <TabsContent value="action-plan" className="mt-4">
          <ElderlyActionPlanTab
            active={activeTab === 'action-plan'}
            tambons={tambons}
            units={units}
            budgetYear={budgetYear}
            onInspectVillage={handleInspectVillage}
          />
        </TabsContent>

        {/* ─── Tab: รอคัดกรอง (Lazy Server-Paginated) ─── */}
        <TabsContent value="wait" className="mt-4">
          <ElderlyWaitTable
            active={activeTab === 'wait'}
            tambons={tambons}
            units={units}
            budgetYear={budgetYear}
            villageFilter={selectedWaitVillage}
            onVillageFilterChange={setSelectedWaitVillage}
            searchInputRef={waitSearchRef}
          />
        </TabsContent>

        {/* ─── Tab: คัดกรองแล้ว (Lazy Server-Paginated) ─── */}
        <TabsContent value="screened" className="mt-4">
          <ElderlyScreenedTable
            active={activeTab === 'screened'}
            tambons={tambons}
            units={units}
            budgetYear={budgetYear}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
