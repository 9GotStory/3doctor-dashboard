import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { HeartPulse } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { elderlyQueryOptions } from './queries'
import type { ElderlyWaitRecord, ElderlyScreenedSummary } from './types'
import { computeDimChartData, computeTambonChartData, computeResultChartData } from './utils'
import { ElderlyKpiCards } from './components/elderly-kpi-cards'
import { ElderlyResultChart } from './components/elderly-result-chart'
import { ElderlyDimChart } from './components/elderly-dim-chart'
import { ElderlyTambonChart } from './components/elderly-tambon-chart'
import { ElderlyWaitTable } from './components/elderly-wait-table'
import { ElderlyScreenedTable } from './components/elderly-screened-table'
import type { ElderlyJsonResponse } from '@/types/api'

// Stable empty array refs — keeps useMemo deps stable across renders when
// data is undefined (loading), avoids lint exhaustive-deps warnings.
const EMPTY_WAIT: ElderlyWaitRecord[] = []
const EMPTY_STRINGS: string[] = []

export function ElderlyDashboard() {
  // Global tambon filter — drives the query (in queryKey → auto refetch).
  // Applies to ALL tabs (overview KPIs/charts + wait records). Control lives
  // above the Tabs so users can change/clear it from any tab.
  const [overviewTambon, setOverviewTambon] = useState('')
  const { data, isLoading, error } = useQuery(elderlyQueryOptions(overviewTambon))
  const [activeTab, setActiveTab] = useState('overview')

  // ─── Extract data safely (handle partial errors) ───
  const rawResponse = data as ElderlyJsonResponse | undefined
  const waitData = rawResponse?.wait && 'records' in rawResponse.wait ? rawResponse.wait : null
  const screenedData = rawResponse?.screened
  const summary = screenedData?.summary as ElderlyScreenedSummary | null

  const waitRecords = (waitData?.records ?? EMPTY_WAIT) as unknown as ElderlyWaitRecord[]
  // Use allTambons metadata (always unfiltered) so the screened-tab dropdown
  // stays populated even when the overview filter is active.
  const screenedTambons = rawResponse?.allTambons ?? EMPTY_STRINGS

  // ─── Chart data (useMemo — depends on summary) ───
  const dimChartData = useMemo(() => (summary ? computeDimChartData(summary) : []), [summary])
  const tambonChartData = useMemo(() => (summary ? computeTambonChartData(summary) : []), [summary])
  const resultChartData = useMemo(() => (summary ? computeResultChartData(summary) : []), [summary])

  // ─── Loading ───
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[300px] rounded-xl" />
        <Skeleton className="h-[300px] rounded-xl" />
      </div>
    )
  }

  // ─── Error ───
  if (error || (!waitData && !screenedData)) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {error instanceof Error ? error.message : 'ไม่มีข้อมูลผู้สูงอายุ หรือยังไม่ได้ sync'}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <HeartPulse className="size-5 text-violet-600" />
          ผู้สูงอายุ
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          {screenedData?.total ?? 0} คนคัดกรองแล้ว · {waitData?.total ?? 0} คนรอคัดกรอง · อัปเดต: {screenedData?.updatedAt ?? waitData?.updatedAt ?? '—'}
          {overviewTambon && <span className="ml-2 text-violet-600 font-medium">· กรอง: {overviewTambon}</span>}
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        {/* Tambon filter — global, visible from every tab. Drives the query
            via queryKey so all data (overview KPIs/charts + wait records)
            re-aggregates on change. */}
        <div className="flex items-center gap-2 mb-4">
          <label htmlFor="overview-tambon" className="text-sm text-muted-foreground whitespace-nowrap">
            ตำบล:
          </label>
          <select
            id="overview-tambon"
            value={overviewTambon}
            onChange={(e) => setOverviewTambon(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs max-w-[200px]"
          >
            <option value="">ทุกตำบล</option>
            {screenedTambons.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          {overviewTambon && (
            <button
              type="button"
              onClick={() => setOverviewTambon('')}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <TabsList className="flex w-max">
            <TabsTrigger value="overview">ภาพรวม</TabsTrigger>
            <TabsTrigger value="wait">
              <span className="sm:hidden">รอ ({waitData?.total ?? 0})</span>
              <span className="hidden sm:inline">รอคัดกรอง ({waitData?.total ?? 0})</span>
            </TabsTrigger>
            <TabsTrigger value="screened">
              <span className="sm:hidden">แล้ว ({screenedData?.total ?? 0})</span>
              <span className="hidden sm:inline">คัดกรองแล้ว ({screenedData?.total ?? 0})</span>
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
            <ElderlyTambonChart data={tambonChartData} />
          </div>

          <ElderlyDimChart data={dimChartData} />
        </TabsContent>

        {/* ─── Tab: รอคัดกรอง ─── */}
        <TabsContent value="wait" className="mt-4">
          {waitData ? (
            <ElderlyWaitTable records={waitRecords} />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                ไม่มีข้อมูลรอคัดกรอง
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── Tab: คัดกรองแล้ว ─── */}
        <TabsContent value="screened" className="mt-4">
          <ElderlyScreenedTable
            tambons={screenedTambons}
            active={activeTab === 'screened'}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
