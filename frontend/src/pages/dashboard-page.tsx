import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, Salad, HeartPulse } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Skeleton } from '@/components/ui/card-skeleton'
import { ChunkErrorBoundary } from '@/components/error-boundary'
import { TambonMultiSelect } from '@/components/tambon-multi-select'
import { api } from '@/lib/api'

// Lazy-load each feature dashboard so its chunk (charts + components) only
// downloads when the user opens that tab. Initial load gets NCDs only.
// recharts (~150KB) is split across these chunks instead of one big eager blob.
const NcdsDashboard = lazy(() =>
  import('@/features/ncds/ncds-dashboard').then((m) => ({ default: m.NcdsDashboard })),
)
const CarbDashboard = lazy(() =>
  import('@/features/carb/carb-dashboard').then((m) => ({ default: m.CarbDashboard })),
)
const ElderlyDashboard = lazy(() =>
  import('@/features/elderly/elderly-dashboard').then((m) => ({ default: m.ElderlyDashboard })),
)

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
  )
}

/**
 * GlobalTambonFilterBar — wraps TambonMultiSelect + fetches the tambon list.
 * Multi-select enables side-by-side comparison across selected subdistricts.
 */
function GlobalTambonFilterBar({
  selected,
  onChange,
}: {
  selected: string[]
  onChange: (v: string[]) => void
}) {
  const { data } = useQuery({
    queryKey: ['tambons'],
    queryFn: () => api.getTambons(),
    staleTime: 10 * 60 * 1000,
  })
  const tambons = data?.tambons ?? []

  return (
    <div className="flex items-center gap-2 px-4 py-2 border-b bg-muted/30">
      <TambonMultiSelect options={tambons} selected={selected} onChange={onChange} />
      {selected.length > 0 && (
        <button
          type="button"
          onClick={() => onChange([])}
          className="text-xs text-muted-foreground hover:text-foreground underline"
        >
          ล้างตัวกรอง
        </button>
      )}
    </div>
  )
}

export function DashboardPage() {
  // Global multi-select filter — drives all 3 dashboards.
  // Empty array = all subdistricts (no filter).
  const [globalTambons, setGlobalTambons] = useState<string[]>([])

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header />
        <Tabs defaultValue="ncds" className="bg-card border rounded-2xl overflow-hidden">
          <GlobalTambonFilterBar selected={globalTambons} onChange={setGlobalTambons} />
          <div className="overflow-x-auto">
            <TabsList className="bg-transparent border-b rounded-none p-0 h-auto flex w-max">
              <TabsTrigger value="ncds" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Activity className="size-5" />
                <span>5 บทบาท NCDs</span>
              </TabsTrigger>
              <TabsTrigger value="carb" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Salad className="size-5" />
                <span>นับคาร์บ</span>
              </TabsTrigger>
              <TabsTrigger value="elderly" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <HeartPulse className="size-5" />
                <span>คัดกรองผู้สูงอายุ</span>
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <NcdsDashboard tambons={globalTambons} />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="carb" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <CarbDashboard tambons={globalTambons} />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="elderly" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <ElderlyDashboard tambons={globalTambons} />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
