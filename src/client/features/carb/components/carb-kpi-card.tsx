import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatPercent } from '@/lib/utils';
import type { CarbKpi } from '../types';

export function CarbKpiCard({ kpi }: { kpi: CarbKpi }) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">{kpi.short}</span>
          <span className="text-lg font-bold" style={{ color: kpi.color }}>
            {formatPercent(kpi.percent)}
          </span>
        </div>
        <Progress value={kpi.percent} className="h-2" />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            สำเร็จ {kpi.done}/{kpi.total}
          </span>
          <span>รอ {kpi.pending}</span>
        </div>
      </CardContent>
    </Card>
  );
}

export function CarbKpiGrid({ kpis }: { kpis: CarbKpi[] }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {kpis.map((kpi) => (
        <CarbKpiCard key={kpi.key} kpi={kpi} />
      ))}
    </div>
  );
}
