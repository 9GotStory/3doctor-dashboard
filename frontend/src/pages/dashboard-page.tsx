import { lazy, Suspense } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, Salad, HeartPulse } from 'lucide-react'
import { Header } from '@/components/layout/header'
import { Skeleton } from '@/components/ui/card-skeleton'
import { ChunkErrorBoundary } from '@/components/error-boundary'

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

export function DashboardPage() {
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6">
        <Header />
        <Tabs defaultValue="ncds" className="bg-card border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <TabsList className="bg-transparent border-b rounded-none p-0 h-auto flex w-max">
              <TabsTrigger value="ncds" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Activity className="size-5" />
                <span>NCDs</span>
              </TabsTrigger>
              <TabsTrigger value="carb" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <Salad className="size-5" />
                <span>คาร์บ</span>
              </TabsTrigger>
              <TabsTrigger value="elderly" className="gap-2 px-4 py-3 sm:px-5 sm:py-4 rounded-none">
                <HeartPulse className="size-5" />
                <span>ผู้สูงอายุ</span>
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="ncds" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <NcdsDashboard />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="carb" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <CarbDashboard />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
          <TabsContent value="elderly" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense fallback={<DashboardSkeleton />}>
                <ElderlyDashboard />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
