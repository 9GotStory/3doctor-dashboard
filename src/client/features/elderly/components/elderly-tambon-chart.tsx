import { useMemo, useState } from 'react';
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
import { formatUnitName } from '@/lib/unit';
import type { ElderlyScreenedUnitStat } from '@/types/api';
import type { TambonChartDatum } from '../types';

export function ElderlyTambonChart({
  data,
  unitData,
}: {
  data: TambonChartDatum[];
  unitData?: ElderlyScreenedUnitStat[];
}) {
  const isMobile = useIsMobile();
  const [view, setView] = useState<'tambon' | 'unit'>('tambon');

  const canToggleUnit = Boolean(unitData && unitData.length >= 2);
  const activeView = canToggleUnit ? view : 'tambon';

  const chartRows = useMemo(() => {
    if (activeView === 'unit' && unitData) {
      return unitData.map((u) => ({
        name: u.isUnmapped ? u.unitName : formatUnitName(u.unitName),
        normal: u.normal,
        risk: u.risk,
      }));
    }
    return data;
  }, [activeView, data, unitData]);

  if (!chartRows || chartRows.length === 0) return null;

  const chartTitle = activeView === 'unit' ? 'ผลคัดกรองตามหน่วยบริการ' : 'ผลคัดกรองตามตำบล';

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{chartTitle}</CardTitle>
        {canToggleUnit && (
          <div
            role="group"
            aria-label="สลับมุมมองกราฟผลคัดกรอง"
            className="inline-flex self-start sm:self-auto rounded-md border bg-muted/40 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setView('tambon')}
              aria-pressed={activeView === 'tambon'}
              className={`min-h-10 sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                activeView === 'tambon'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              ตามตำบล
            </button>
            <button
              type="button"
              onClick={() => setView('unit')}
              aria-pressed={activeView === 'unit'}
              className={`min-h-10 sm:min-h-0 px-3 sm:px-2.5 py-1 rounded-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                activeView === 'unit'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              ตามหน่วยบริการ
            </button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div
          role="img"
          aria-label={`${chartTitle}: ${chartRows.map((r) => `${r.name} ปกติ ${r.normal} เสี่ยง ${r.risk}`).join(', ')}`}
        >
          <ResponsiveContainer width="100%" height={isMobile ? 250 : 300}>
            <BarChart
              data={chartRows}
              margin={{ top: 8, right: 8, left: isMobile ? -8 : -16, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: isMobile ? 10 : 11 }}
                angle={activeView === 'unit' ? -25 : -15}
                textAnchor="end"
                height={activeView === 'unit' ? 84 : isMobile ? 70 : 50}
              />
              <YAxis tick={{ fontSize: isMobile ? 10 : 11 }} />
              <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Legend verticalAlign="top" height={24} />
              <Bar dataKey="normal" stackId="a" fill="#10b981" name="ปกติ" radius={[0, 0, 0, 0]} />
              <Bar dataKey="risk" stackId="a" fill="#ef4444" name="เสี่ยง" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
