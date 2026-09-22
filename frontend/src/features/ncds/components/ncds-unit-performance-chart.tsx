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
import type { NcdsUnitPerformanceDatum } from '../utils'

type ChartRow = NcdsUnitPerformanceDatum & {
  unitLabel: string
  role0: number
  role1: number
  role2: number
  role3: number
  role4: number
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{ payload: ChartRow }>
}) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload

  return (
    <div className="bg-background border rounded-lg shadow-lg p-3 text-sm space-y-2 max-w-[320px]">
      <div>
        <div className="font-semibold">{d.unit}</div>
        <div className="text-muted-foreground">
          อสม. ในหน่วยบริการ: {d.total} ราย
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
      <div className="border-t pt-2 text-xs text-muted-foreground">
        ค่าเฉลี่ย 5 บทบาท {d.averagePercent}% ใช้เพื่อเรียงลำดับหน่วยบริการเท่านั้น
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

  const chartData: ChartRow[] = data.map((d) => ({
    ...d,
    unitLabel: formatUnitName(d.unit),
    role0: d.roles[0]?.percent ?? 0,
    role1: d.roles[1]?.percent ?? 0,
    role2: d.roles[2]?.percent ?? 0,
    role3: d.roles[3]?.percent ?? 0,
    role4: d.roles[4]?.percent ?? 0,
  }))

  const roles = data[0]?.roles ?? []

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="text-base">ผลการดำเนินงาน 5 บทบาทรายหน่วยบริการ</CardTitle>
        <p className="text-xs text-muted-foreground">
          แสดงร้อยละการดำเนินงานของแต่ละบทบาทแยกกัน · เรียงตามค่าเฉลี่ย 5 บทบาทจากน้อยไปมาก
        </p>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer
          width="100%"
          height={Math.max(isMobile ? 360 : 320, chartData.length * (isMobile ? 82 : 76))}
          role="img"
          aria-label={`ผลการดำเนินงาน 5 บทบาทรายหน่วยบริการ: ${chartData.map((d) => d.unitLabel).join(', ')}`}
        >
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
            barCategoryGap={isMobile ? 10 : 12}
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
            <Legend wrapperStyle={{ fontSize: isMobile ? 10 : 11 }} />
            {roles.map((role, index) => (
              <Bar
                key={role.short}
                dataKey={`role${index}`}
                name={role.short}
                fill={role.color}
                radius={[0, 3, 3, 0]}
                maxBarSize={12}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
