import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { CarbChartDatum } from '../types'

export function CarbStatusChart({ data }: { data: CarbChartDatum[] }) {
  if (!data || data.length === 0) return null
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">สัดส่วนการปฏิบัติงาน</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} layout="vertical" margin={{ top: 8, right: 48, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
            <YAxis type="category" dataKey="short" tick={{ fontSize: 12 }} width={100} />
            <Tooltip formatter={(value) => [`${value}%`, '% สำเร็จ']} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            <Bar dataKey="percent" radius={[0, 4, 4, 0]} maxBarSize={32}>
              {data.map((_, i) => <Cell key={i} fill={data[i].color} />)}
              <LabelList dataKey="percent" position="right" formatter={(v) => `${v}%`} style={{ fontSize: 11, fontWeight: 600 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
