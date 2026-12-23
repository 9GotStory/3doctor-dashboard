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
import { useIsMobile } from '@/hooks/use-media-query';
import { formatUnitName } from '@/lib/unit';
import type { DashboardUnitOption } from '@/types/api';
import { NCDS_STATUSES, type NcdsRecord } from '../types';
import { isStatusDone } from '../utils';

interface Props {
  records: NcdsRecord[];
  tambons: string[];
  units?: DashboardUnitOption[];
}

interface ComparisonDatum {
  label: string;
  fullLabel: string;
  percent: number;
  done: number;
  total: number;
}

function computeTambonComparison(records: NcdsRecord[], tambons: string[]): ComparisonDatum[] {
  return tambons
    .map((tambon) => {
      const tambonRecords = records.filter((r) => String(r['ตำบล'] ?? '').trim() === tambon);
      const total = tambonRecords.length;
      const done = tambonRecords.filter((r) =>
        NCDS_STATUSES.every((s) => isStatusDone(r[s.key])),
      ).length;
      return {
        label: tambon,
        fullLabel: tambon,
        percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
        done,
        total,
      };
    })
    .sort((a, b) => b.percent - a.percent);
}

function computeUnitComparison(
  records: NcdsRecord[],
  units: DashboardUnitOption[],
): ComparisonDatum[] {
  return units
    .map((unit) => {
      const unitRecords = records.filter(
        (r) =>
          String(r.unit_code ?? '').trim() === unit.code ||
          String(r['สังกัดหน่วยบริการ'] ?? '').trim() === unit.name,
      );
      const total = unitRecords.length;
      const done = unitRecords.filter((r) =>
        NCDS_STATUSES.every((s) => isStatusDone(r[s.key])),
      ).length;
      return {
        label: formatUnitName(unit.name),
        fullLabel: unit.name,
        percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
        done,
        total,
      };
    })
    .sort((a, b) => b.percent - a.percent);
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
      <div className="font-semibold">{d.fullLabel}</div>
      <div className="text-muted-foreground">
        ครบทุกบทบาท: {d.done} / {d.total} คน ({d.percent}%)
      </div>
    </div>
  );
}

export function NcdsComparisonChart({ records, tambons, units = [] }: Props) {
  const isMobile = useIsMobile();
  const compareByUnit = units.length >= 2;
  const data = useMemo(
    () =>
      compareByUnit
        ? computeUnitComparison(records, units)
        : computeTambonComparison(records, tambons),
    [compareByUnit, records, units, tambons],
  );

  if (data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {compareByUnit ? 'เปรียบเทียบการครบทุกบทบาท ตามหน่วยบริการ' : 'เปรียบเทียบการครบทุกบทบาท ตามตำบล'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div
          role="img"
          aria-label={`แผนภูมิเปรียบเทียบ: ${data.map((d) => `${d.label} ${d.percent}%`).join(', ')}`}
        >
          <ResponsiveContainer width="100%" height={Math.max(150, data.length * 50)}>
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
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
                dataKey="label"
                tick={{ fontSize: isMobile ? 10 : 11 }}
                width={compareByUnit ? (isMobile ? 105 : 140) : 90}
              />
              <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<ChartTooltip />} />
              <Bar dataKey="percent" radius={[0, 4, 4, 0]} maxBarSize={40}>
                {data.map((d) => (
                  <Cell
                    key={d.fullLabel}
                    fill={d.percent >= 80 ? '#10b981' : d.percent >= 50 ? '#f59e0b' : '#ef4444'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          % คนที่ครบทุกบทบาท NCDs (เขียว ≥80% · เหลือง 50-79% · แดง &lt;50%)
        </p>
      </CardContent>
    </Card>
  );
}
