import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatPercent } from '@/lib/utils';
import type { NcdsKpi } from '../types';

export function NcdsKpiCard({ kpi }: { kpi: NcdsKpi }) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-foreground">{kpi.short}</span>
          <span className="text-lg font-bold" style={{ color: kpi.color }}>
            {formatPercent(kpi.percent)}
          </span>
        </div>
        <Progress value={kpi.percent} className="h-2" />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            ผ่าน {kpi.done}/{kpi.total}
          </span>
          <span>รอ {kpi.pending}</span>
        </div>
      </CardContent>
    </Card>
  );
}

export function KpiGrid({ kpis }: { kpis: NcdsKpi[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {kpis.map((kpi) => (
        <NcdsKpiCard key={kpi.key} kpi={kpi} />
      ))}
    </div>
  );
}
