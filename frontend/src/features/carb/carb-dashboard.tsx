import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'

export function CarbDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['carb'],
    queryFn: () => api.getCarbJson(),
    staleTime: 5 * 60 * 1000,
  })

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">ชวนนับคาร์บ</h2>
      <Card>
        <CardContent className="py-8 text-muted-foreground">
          Module นี้จะ implement ต่อ — total: {data?.total ?? 0} รายการ
        </CardContent>
      </Card>
    </div>
  )
}
