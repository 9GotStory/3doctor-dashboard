import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useIsMobile } from '@/hooks/use-media-query'
import { formatUnitName } from '@/lib/unit'
import type { CarbUnitPerformanceDatum } from '../utils'

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{ payload: CarbUnitPerformanceDatum }>
}) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload

  return (
    <div className="bg-background border rounded-lg shadow-lg p-3 text-sm space-y-1">
      <div className="font-semibold">{d.unit}</div>
      <div className="text-muted-foreground">
        ครบทั้ง 2 รายการ: {d.complete}/{d.total} ราย ({d.overallPercent}%)
      </div>
      <div className="pt-1 text-xs">
        นับคาร์บตนเอง: {d.selfDone}/{d.total} ({d.selfPercent}%)
      </div>
      <div className="text-xs">
        นับคาร์บประชาชน: {d.peopleDone}/{d.total} ({d.peoplePercent}%)
      </div>
    </div>
  )
}

export function CarbUnitPerformanceChart({
  data,
}: {
  data: CarbUnitPerformanceDatum[]
}) {
  const isMobile = useIsMobile()
  if (data.length === 0) return null

  const chartData = data.map((d) => ({ ...d, unitLabel: formatUnitName(d.unit) }))

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base">ผลการดำเนินงานนับคาร์บรายหน่วยบริการ</CardTitle>
        <p className="text-xs text-muted-foreground">
          แสดงผลแยกนับคาร์บตนเอง/ประชาชน · เรียงตาม % อสม.ที่สำเร็จทั้ง 2 รายการจากน้อยไปมาก
        </p>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer
          width="100%"
          height={Math.max(isMobile ? 300 : 260, chartData.length * (isMobile ? 54 : 56))}
          role="img"
          aria-label={`ผลการดำเนินงานนับคาร์บรายหน่วยบริการ: ${chartData.map((d) => `${d.unitLabel} ครบทั้งสอง ${d.overallPercent}%`).join(', ')}`}
        >
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
            barGap={2}
          >
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tick={{ fontSize: isMobile ? 10 : 11 }} unit="%" />
            <YAxis
              type="category"
              dataKey="unitLabel"
              tick={{ fontSize: isMobile ? 10 : 11 }}
              width={isMobile ? 112 : 150}
            />
            <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<ChartTooltip />} />
            <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: isMobile ? 11 : 12 }} />
            <Bar dataKey="selfPercent" fill="#ea580c" name="นับคาร์บตนเอง" radius={[0, 4, 4, 0]} maxBarSize={18} />
            <Bar dataKey="peoplePercent" fill="#f59e0b" name="นับคาร์บประชาชน" radius={[0, 4, 4, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
