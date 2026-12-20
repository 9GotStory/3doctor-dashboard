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
import { formatPercent } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-media-query';
import type { NcdsChartDatum } from '../types';

interface CustomTooltipPayload {
  payload: NcdsChartDatum;
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: CustomTooltipPayload[] }) {
  const first = payload?.[0];
  if (!active || !first) return null;
  const d = first.payload;
  return (
    <div className="bg-white border rounded-lg shadow-lg p-3 text-sm">
      <div className="font-semibold mb-1">{d.short}</div>
      <div className="text-muted-foreground">
        ผ่าน {d.done}/{d.done + d.pending} ({formatPercent(d.percent)})
      </div>
    </div>
  );
}

export function NcdsStatusChart({ data }: { data: NcdsChartDatum[] }) {
  const isMobile = useIsMobile();
  if (data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">สัดส่วนการปฏิบัติงานตามบทบาท</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={isMobile ? 240 : 300}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: isMobile ? -8 : -16, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="short"
              tick={{ fontSize: isMobile ? 10 : 11 }}
              interval={0}
              angle={-20}
              textAnchor="end"
              height={isMobile ? 70 : 60}
            />
            <YAxis domain={[0, 100]} tick={{ fontSize: isMobile ? 10 : 11 }} unit="%" />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            <Bar dataKey="percent" radius={[4, 4, 0, 0]} maxBarSize={60}>
              {data.map((entry, i) => (
                <Cell key={i} fill={entry.color} />
              ))}
              <LabelList
                dataKey="percent"
                position="insideTop"
                formatter={(value) => `${value}%`}
                fill="#ffffff"
                style={{ fontSize: isMobile ? 10 : 11, fontWeight: 700 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
