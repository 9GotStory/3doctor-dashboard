import { useState } from 'react'
import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type { DimChartDatum } from '../types'

export function ElderlyDimChart({ data }: { data: DimChartDatum[] }) {
  const [mode, setMode] = useState<'percent' | 'count'>('percent')

  if (!data || data.length === 0) return null

  const dataKey = mode === 'percent' ? 'percent' : 'risk'

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">ความเสี่ยงตาม 9 ด้าน</CardTitle>
          <div className="inline-flex rounded-md border">
            <Button
              size="sm"
              variant={mode === 'percent' ? 'default' : 'ghost'}
              onClick={() => setMode('percent')}
              className="h-7 px-2 text-xs"
            >
              %
            </Button>
            <Button
              size="sm"
              variant={mode === 'count' ? 'default' : 'ghost'}
              onClick={() => setMode('count')}
              className="h-7 px-2 text-xs"
            >
              จำนวน
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="dim"
              tick={{ fontSize: 10 }}
              interval={0}
              angle={-25}
              textAnchor="end"
              height={60}
            />
            <YAxis
              domain={mode === 'percent' ? [0, 100] : [0, 'auto']}
              tick={{ fontSize: 11 }}
              unit={mode === 'percent' ? '%' : ''}
            />
            <Tooltip
              formatter={(value) => [
                mode === 'percent' ? `${value}%` : `${value} คน`,
                mode === 'percent' ? '% เสี่ยง' : 'จำนวนเสี่ยง',
              ]}
              cursor={{ fill: 'rgba(0,0,0,0.04)' }}
            />
            <Bar dataKey={dataKey} radius={[4, 4, 0, 0]} maxBarSize={50}>
              {data.map((_, i) => (
                <Cell key={i} fill="#7c3aed" />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
