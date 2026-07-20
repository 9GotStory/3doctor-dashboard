import { useQuery } from '@tanstack/react-query'
import { elderlyQueryOptions } from '@/features/elderly/queries'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'

export function ElderlyDashboard() {
  const { data, isLoading } = useQuery(elderlyQueryOptions)

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
    )
  }

  const waitTotal =
    data?.wait && 'total' in data.wait ? (data.wait as { total: number }).total : null

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">ผู้สูงอายุ</h2>
      <Card>
        <CardContent className="py-8 text-muted-foreground">
          Module นี้จะ implement ต่อ — รอคัดกรอง: {waitTotal ?? '—'} | คัดกรองแล้ว:{' '}
          {data?.screened?.total ?? '—'}
        </CardContent>
      </Card>
    </div>
  )
}
