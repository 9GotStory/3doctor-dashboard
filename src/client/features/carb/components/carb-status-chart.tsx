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
import { useIsMobile } from '@/hooks/use-media-query';
import type { CarbChartDatum } from '../types';

export function CarbStatusChart({ data }: { data: CarbChartDatum[] }) {
  const isMobile = useIsMobile();
  if (!data || data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">สัดส่วนการปฏิบัติงาน</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={isMobile ? 180 : 200}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 8, right: isMobile ? 32 : 48, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis
              type="number"
              domain={[0, 100]}
              tick={{ fontSize: isMobile ? 10 : 11 }}
              unit="%"
            />
            <YAxis
              type="category"
              dataKey="short"
              tick={{ fontSize: isMobile ? 11 : 12 }}
              width={isMobile ? 80 : 100}
            />
            <Tooltip
              formatter={(value) => [`${value}%`, '% สำเร็จ']}
              cursor={{ fill: 'rgba(0,0,0,0.04)' }}
            />
            <Bar dataKey="percent" radius={[0, 4, 4, 0]} maxBarSize={32}>
              {data.map((entry, i) => (
                <Cell key={i} fill={entry.color} />
              ))}
              <LabelList
                dataKey="percent"
                position="right"
                formatter={(v) => `${v}%`}
                style={{ fontSize: isMobile ? 10 : 11, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
