import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'

export function ElderlyDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['elderly'],
    queryFn: () => api.getElderlyJson(),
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
      <h2 className="text-xl font-bold">ผู้สูงอายุ</h2>
      <Card>
        <CardContent className="py-8 text-muted-foreground">
          Module นี้จะ implement ต่อ — รอคัดกรอง: {data?.wait && 'total' in data.wait ? data.wait.total : '—'} | คัดกรองแล้ว: {data?.screened?.total ?? '—'}
        </CardContent>
      </Card>
    </div>
  )
}
