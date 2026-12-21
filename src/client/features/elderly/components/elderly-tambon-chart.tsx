import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useIsMobile } from '@/hooks/use-media-query';
import type { TambonChartDatum } from '../types';

export function ElderlyTambonChart({ data }: { data: TambonChartDatum[] }) {
  const isMobile = useIsMobile();
  if (!data || data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">ผลคัดกรองตามตำบล</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={isMobile ? 240 : 300}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: isMobile ? -8 : -16, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: isMobile ? 10 : 11 }}
              angle={-15}
              textAnchor="end"
              height={isMobile ? 70 : 50}
            />
            <YAxis tick={{ fontSize: isMobile ? 10 : 11 }} />
            <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            <Legend verticalAlign="top" height={24} />
            <Bar dataKey="normal" stackId="a" fill="#10b981" name="ปกติ" radius={[0, 0, 0, 0]} />
            <Bar dataKey="risk" stackId="a" fill="#ef4444" name="เสี่ยง" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
