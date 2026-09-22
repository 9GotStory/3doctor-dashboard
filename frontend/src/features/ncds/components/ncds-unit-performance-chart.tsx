import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useIsMobile } from '@/hooks/use-media-query'
import { formatUnitName } from '@/lib/unit'
import type { NcdsUnitPerformanceDatum } from '../utils'

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{ payload: NcdsUnitPerformanceDatum }>
}) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload

  return (
    <div className="bg-background border rounded-lg shadow-lg p-3 text-sm space-y-2 max-w-[300px]">
      <div>
        <div className="font-semibold">{d.unit}</div>
        <div className="text-muted-foreground">
          ผ่านเกณฑ์ 5 บทบาท: {d.qualified}/{d.total} ราย ({d.percent}%)
        </div>
      </div>
      <div className="space-y-1 border-t pt-2">
        {d.roles.map((role) => (
          <div key={role.short} className="flex justify-between gap-4 text-xs">
            <span className="text-muted-foreground">{role.short}</span>
            <span className="font-medium whitespace-nowrap">
              {role.done}/{d.total} ({role.percent}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function NcdsUnitPerformanceChart({
  data,
}: {
  data: NcdsUnitPerformanceDatum[]
}) {
  const isMobile = useIsMobile()
  if (data.length === 0) return null

  const chartData = data.map((d) => ({ ...d, unitLabel: formatUnitName(d.unit) }))

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base">ผลการดำเนินงาน 5 บทบาทรายหน่วยบริการ</CardTitle>
        <p className="text-xs text-muted-foreground">
          เกณฑ์: ครบ 2 บทบาทพื้นฐาน และอย่างน้อย 1 จาก 3 บทบาทเพิ่มเติม · เรียงจากน้อยไปมาก
        </p>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer
          width="100%"
          height={Math.max(isMobile ? 260 : 240, chartData.length * (isMobile ? 44 : 46))}
          role="img"
          aria-label={`ผลการดำเนินงาน 5 บทบาทรายหน่วยบริการ: ${chartData.map((d) => `${d.unitLabel} ${d.percent}%`).join(', ')}`}
        >
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 8, right: isMobile ? 42 : 56, left: 8, bottom: 8 }}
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
            <Bar dataKey="percent" radius={[0, 4, 4, 0]} maxBarSize={30}>
              {chartData.map((d) => (
                <Cell key={d.unit} fill="#0d9488" />
              ))}
              <LabelList
                dataKey="percent"
                position="right"
                formatter={(value) => `${value}%`}
                style={{ fontSize: isMobile ? 10 : 11, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
