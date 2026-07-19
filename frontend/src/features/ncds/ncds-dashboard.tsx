import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/card-skeleton'

export function NcdsDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['ncds'],
    queryFn: () => api.getNcdsJson(),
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

  if (error || data?.error) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {data?.error ?? (error instanceof Error ? error.message : 'เกิดข้อผิดพลาด')}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">ต่อสู้โรค NCDs</h2>
          <p className="text-sm text-muted-foreground">
            ข้อมูลทั้งหมด {data?.total ?? 0} รายการ
          </p>
        </div>
        <div className="text-sm text-muted-foreground">
          อัปเดต: {data?.updatedAt ?? '—'}
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Dashboard Module</CardTitle>
          <CardDescription>
            ส่วนนี้จะ implement ต่อในขั้นถัดไป — ประกอบด้วย KPI cards + charts + table
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="bg-muted/50 p-4 rounded-lg text-xs overflow-x-auto">
            {JSON.stringify({ total: data?.total, updatedAt: data?.updatedAt }, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </div>
  )
}
