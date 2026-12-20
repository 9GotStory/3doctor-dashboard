import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatPercent } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-media-query';
import type { ResultChartDatum } from '../types';

export function ElderlyResultChart({ data }: { data: ResultChartDatum[] }) {
  const isMobile = useIsMobile();
  if (!data || data.length === 0) return null;
  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">สรุปผลการคัดกรอง</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={isMobile ? 220 : 250}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={isMobile ? 48 : 60}
              outerRadius={isMobile ? 76 : 90}
              paddingAngle={2}
            >
              {data.map((entry, i) => (
                <Cell key={i} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => [
                `${value} คน (${total > 0 ? formatPercent(Math.round((Number(value) / total) * 1000) / 10) : '0%'})`,
                '',
              ]}
            />
            <Legend verticalAlign="bottom" height={24} />
          </PieChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
