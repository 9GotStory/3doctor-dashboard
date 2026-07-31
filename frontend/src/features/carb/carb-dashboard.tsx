import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Salad } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'
import { useAuth } from '@/hooks/use-auth'
import { carbQueryOptions } from './queries'
import { CARB_PAGE_SIZE, type CarbRecord, type CarbFilters, type CarbSort } from './types'
import { computeKpis, computeChartData, filterRecords, sortRecords, getUniqueTambons } from './utils'
import { CarbKpiGrid } from './components/carb-kpi-card'
import { CarbStatusChart } from './components/carb-status-chart'
import { CarbFiltersBar } from './components/carb-filters'
import { CarbTable } from './components/carb-table'
import { CarbExcelExport } from './components/carb-excel-export'
import type { CarbResponse } from '@/types/api'

const selectKpis = (data: CarbResponse) => computeKpis(data.records as CarbRecord[])
const selectChartData = (data: CarbResponse) => computeChartData(data.records as CarbRecord[])
const selectTambons = (data: CarbResponse) => getUniqueTambons(data.records as CarbRecord[])

// Stable empty array ref — see ncds-dashboard.tsx for rationale.
const EMPTY_RECORDS: CarbRecord[] = []

export function CarbDashboard() {
  const { data: user } = useAuth()
  const { data, isLoading, error } = useQuery(carbQueryOptions)
  const { data: kpis } = useQuery({ ...carbQueryOptions, select: selectKpis })
  const { data: chartData } = useQuery({ ...carbQueryOptions, select: selectChartData })
  const { data: tambons } = useQuery({ ...carbQueryOptions, select: selectTambons })

  const [filters, setFilters] = useState<CarbFilters>({ search: '', tambon: '', statusFilter: 'all' })
  const [sort, setSort] = useState<CarbSort | null>(null)
  const [page, setPage] = useState(1)

  useEffect(() => { setPage(1) }, [filters.search, filters.tambon, filters.statusFilter])

  const records = (data?.records ?? EMPTY_RECORDS) as CarbRecord[]
  const filtered = useMemo(() => filterRecords(records, filters), [records, filters])
  const sorted = useMemo(() => { if (!sort) return filtered; return sortRecords(filtered, sort) }, [filtered, sort])
  const totalPages = Math.max(1, Math.ceil(sorted.length / CARB_PAGE_SIZE))
  const effectivePage = Math.min(page, totalPages)
  const paginated = useMemo(() => sorted.slice((effectivePage - 1) * CARB_PAGE_SIZE, effectivePage * CARB_PAGE_SIZE), [sorted, effectivePage])

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <Skeleton className="h-[200px] rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }

  if (error || data?.error) {
    return <Card><CardContent className="py-8 text-center text-muted-foreground">{data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}</CardContent></Card>
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2"><Salad className="size-5 text-[#ea580c]" />ชวนนับคาร์บ</h2>
        <p className="text-sm text-muted-foreground mt-1">อสม. ทั้งหมด {data?.total ?? 0} ราย · อัปเดต: {data?.updatedAt ?? '—'}</p>
      </div>
      {kpis && <CarbKpiGrid kpis={kpis} />}
      {chartData && <CarbStatusChart data={chartData} />}
      <CarbFiltersBar
        filters={filters}
        onChange={setFilters}
        tambons={tambons ?? []}
        resultCount={filtered.length}
        isSuperAdmin={user?.role === 'SUPER_ADMIN'}
      />
      <div className="flex justify-end"><CarbExcelExport records={filtered} /></div>
      <CarbTable records={paginated} sort={sort} onSortChange={setSort} page={effectivePage} totalPages={totalPages} onPageChange={setPage} total={sorted.length} />
    </div>
  )
}
