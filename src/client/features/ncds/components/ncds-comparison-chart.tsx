import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NCDS_STATUSES, type NcdsRecord } from '../types';
import { isStatusDone } from '../utils';

interface Props {
  records: NcdsRecord[];
  tambons: string[];
}

interface ComparisonDatum {
  tambon: string;
  percent: number;
  done: number;
  total: number;
}

/**
 * Compute per-tambon overall completion %.
 * "Overall completion" = average across the 6 NCDs roles per person, averaged per tambon.
 * Simplified: for each tambon, count how many people completed ALL 6 roles / total people.
 *
 * This gives a single comparable metric per tambon for the comparison chart.
 */
function computeComparison(records: NcdsRecord[], tambons: string[]): ComparisonDatum[] {
  return tambons
    .map((tambon) => {
      const tambonRecords = records.filter((r) => String(r['ตำบล'] ?? '').trim() === tambon);
      if (tambonRecords.length === 0) {
        return { tambon, percent: 0, done: 0, total: 0 };
      }
      const done = tambonRecords.filter((r) =>
        NCDS_STATUSES.every((s) => isStatusDone(r[s.key])),
      ).length;
      const total = tambonRecords.length;
      return {
        tambon,
        percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
        done,
        total,
      };
    })
    .sort((a, b) => b.percent - a.percent); // highest % first
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ComparisonDatum }>;
}) {
  const first = payload?.[0];
  if (!active || !first) return null;
  const d = first.payload;
  return (
    <div className="bg-background border rounded-lg shadow-lg p-3 text-sm space-y-1">
      <div className="font-semibold">{d.tambon}</div>
      <div className="text-muted-foreground">
        ครบทุกบทบาท: {d.done} / {d.total} คน ({d.percent}%)
      </div>
    </div>
  );
}

export function NcdsComparisonChart({ records, tambons }: Props) {
  const data = useMemo(() => computeComparison(records, tambons), [records, tambons]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">เปรียบเทียบการครบทุกบทบาท ตามตำบล</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer
          width="100%"
          height={Math.max(150, data.length * 50)}
          aria-label={`แผนภูมิเปรียบเทียบ: ${data.map((d) => `${d.tambon} ${d.percent}%`).join(', ')}`}
          role="img"
        >
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
            <YAxis type="category" dataKey="tambon" tick={{ fontSize: 11 }} width={90} />
            <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<ChartTooltip />} />
            <Bar dataKey="percent" radius={[0, 4, 4, 0]} maxBarSize={40}>
              {data.map((d) => (
                <Cell
                  key={d.tambon}
                  fill={d.percent >= 80 ? '#10b981' : d.percent >= 50 ? '#f59e0b' : '#ef4444'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <p className="text-xs text-muted-foreground mt-2">
          % คนที่ครบทุกบทบาท NCDs (เขียว ≥80% · เหลือง 50-79% · แดง &lt;50%)
        </p>
      </CardContent>
    </Card>
  );
}
