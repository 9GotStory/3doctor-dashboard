import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIsMobile } from '@/hooks/use-media-query';
import type { DashboardTrendPoint } from '@/types/api';
import { formatPercent } from '../format';

export interface TrendChartDatum extends DashboardTrendPoint {
  shortDate: string;
  fullDate: string;
}

function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: TrendChartDatum }>;
}) {
  const first = payload?.[0];
  if (!active || !first) return null;
  const point = first.payload;

  return (
    <div className="rounded-lg border bg-popover text-popover-foreground shadow-lg p-3 text-sm space-y-1.5 min-w-[190px] max-w-[calc(100vw-3rem)]">
      <div className="font-semibold text-sm border-b pb-1">{point.fullDate}</div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-kram-ink font-medium">
          NCDs เฉลี่ย
        </span>
        <span className="font-semibold">
          {formatPercent(point.ncdsAvgPercent)}{' '}
          <span className="font-normal text-muted-foreground">
            ({point.ncdsTotal.toLocaleString('th-TH')} คน)
          </span>
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-kram-ink font-medium">
          นับคาร์บ เฉลี่ย
        </span>
        <span className="font-semibold">
          {formatPercent(point.carbAvgPercent)}{' '}
          <span className="font-normal text-muted-foreground">
            ({point.carbTotal.toLocaleString('th-TH')} คน)
          </span>
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-kram-ink font-medium">
          คัดกรองผู้สูงอายุ
        </span>
        <span className="font-semibold">
          {formatPercent(point.elderlyCoveragePercent)}{' '}
          <span className="font-normal text-muted-foreground">
            ({point.elderlyScreened.toLocaleString('th-TH')} คน)
          </span>
        </span>
      </div>
      <div className="pt-1 border-t text-sm text-muted-foreground tabular-nums">
        รอคัดกรอง {point.elderlyWait.toLocaleString('th-TH')} คน พบความเสี่ยง{' '}
        {formatPercent(point.elderlyRiskPercent)}
      </div>
    </div>
  );
}

export function TrendLineChart({ data }: { data: TrendChartDatum[] }) {
  const isMobile = useIsMobile();

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 240 : 280} minWidth={0}>
      <LineChart data={data} margin={{ top: 10, right: isMobile ? 8 : 20, left: 0, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis dataKey="shortDate" tick={{ fontSize: 14 }} minTickGap={20} />
        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 14 }} width={52} />
        <Tooltip content={<TrendTooltip />} />
        <Legend
          wrapperStyle={{ fontSize: '14px', paddingTop: '8px' }}
          iconType="plainline"
          formatter={(value) => <span className="text-foreground">{value}</span>}
        />
        <Line
          type="monotone"
          dataKey="ncdsAvgPercent"
          name="5 บทบาท NCDs"
          stroke="#6d7fbf"
          strokeWidth={2.5}
          dot={data.length <= 14 ? { r: 3.5, strokeWidth: 1.5 } : false}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="carbAvgPercent"
          name="นับคาร์บ"
          stroke="#2b3f86"
          strokeDasharray="6 4"
          strokeWidth={2.5}
          dot={data.length <= 14 ? { r: 3.5, strokeWidth: 1.5 } : false}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="elderlyCoveragePercent"
          name="คัดกรองผู้สูงอายุ"
          stroke="#1e2e5c"
          strokeWidth={2.5}
          dot={data.length <= 14 ? { r: 3.5, strokeWidth: 1.5 } : false}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
