import { useState } from 'react';
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-media-query';
import type { DimChartDatum } from '../types';

export function ElderlyDimChart({ data }: { data: DimChartDatum[] }) {
  const [mode, setMode] = useState<'percent' | 'count'>('percent');
  const isMobile = useIsMobile();

  if (!data || data.length === 0) return null;

  // Sort descending by risk (highest first) — user immediately sees priorities
  const sorted = [...data].sort((a, b) => b.risk - a.risk);
  const dataKey = mode === 'percent' ? 'percent' : 'risk';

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
        <ResponsiveContainer width="100%" height={isMobile ? 420 : 350}>
          <BarChart
            data={sorted}
            layout="vertical"
            margin={{ top: 8, right: isMobile ? 32 : 48, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis
              type="number"
              domain={mode === 'percent' ? [0, 100] : [0, 'auto']}
              tick={{ fontSize: isMobile ? 10 : 11 }}
              unit={mode === 'percent' ? '%' : ''}
            />
            <YAxis
              type="category"
              dataKey="dim"
              tick={{ fontSize: isMobile ? 11 : 12 }}
              width={isMobile ? 60 : 70}
            />
            <Tooltip
              formatter={(value) => [
                mode === 'percent' ? `${value}%` : `${value} คน`,
                mode === 'percent' ? '% เสี่ยง' : 'จำนวนเสี่ยง',
              ]}
              cursor={{ fill: 'rgba(0,0,0,0.04)' }}
            />
            <Bar dataKey={dataKey} radius={[0, 4, 4, 0]} maxBarSize={28}>
              {sorted.map((_, i) => (
                <Cell key={i} fill="#7c3aed" />
              ))}
              <LabelList
                dataKey={dataKey}
                position="right"
                formatter={(value) =>
                  mode === 'percent' ? `${value}%` : Number(value).toLocaleString()
                }
                style={{ fontSize: isMobile ? 10 : 11, fill: '#7c3aed', fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
