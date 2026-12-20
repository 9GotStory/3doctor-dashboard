import { Card, CardContent } from '@/components/ui/card';
import { ClipboardCheck, Clock, ShieldCheck, AlertTriangle } from 'lucide-react';

interface KpiProps {
  screened: number;
  wait: number;
  normal: number;
  risk: number;
}

function KpiCard({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: typeof Clock;
  label: string;
  value: number | string;
  color: string;
}) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div
          className="size-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: color + '20' }}
        >
          <Icon className="size-5" style={{ color }} />
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-bold leading-none">{value}</div>
          <div className="text-xs text-muted-foreground mt-1 truncate">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ElderlyKpiCards({ screened, wait, normal, risk }: KpiProps) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <KpiCard icon={ClipboardCheck} label="คัดกรองแล้ว" value={screened} color="#7c3aed" />
      <KpiCard icon={Clock} label="รอคัดกรอง" value={wait} color="#ea580c" />
      <KpiCard icon={ShieldCheck} label="ผลปกติ" value={normal} color="#10b981" />
      <KpiCard icon={AlertTriangle} label="ผลเสี่ยง" value={risk} color="#ef4444" />
    </div>
  );
}
