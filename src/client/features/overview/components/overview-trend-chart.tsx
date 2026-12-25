import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ChevronDown, ChevronUp, Info, TrendingUp } from 'lucide-react';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { formatPercent } from '../format';
import { dashboardTrendsQueryOptions, type TrendDaysRange } from '../queries';
import type { TrendChartDatum } from './trend-line-chart';

const importTrendLineChart = () => import('./trend-line-chart');
// Recharts is most of this tab's JavaScript, so it loads only when the card is opened
const TrendLineChart = lazy(() =>
  importTrendLineChart().then((m) => ({ default: m.TrendLineChart })),
);

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

const RANGE_OPTIONS: ReadonlyArray<{ value: TrendDaysRange; label: string }> = [
  { value: 30, label: '30 วัน' },
  { value: 90, label: '90 วัน' },
  { value: 365, label: 'ทั้งปี' },
];

/**
 * Formats an ISO calendar date (`YYYY-MM-DD`, already in Asia/Bangkok) into Thai Buddhist Era
 * labels without constructing a timezone-sensitive `Date` object.
 */
function formatThaiSnapshotDate(isoDate: string): { shortDate: string; fullDate: string } {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return { shortDate: isoDate, fullDate: isoDate };
  }
  const yearCe = Number.parseInt(parts[0] ?? '', 10);
  const monthIdx = Number.parseInt(parts[1] ?? '', 10) - 1;
  const day = Number.parseInt(parts[2] ?? '', 10);
  const monthLabel = THAI_SHORT_MONTHS[monthIdx];
  if (!Number.isFinite(yearCe) || !Number.isFinite(day) || !monthLabel) {
    return { shortDate: isoDate, fullDate: isoDate };
  }
  const yearBe = yearCe + 543;
  const shortBe = String(yearBe).slice(-2);
  return {
    shortDate: `${day} ${monthLabel} ${shortBe}`,
    fullDate: `${day} ${monthLabel} ${yearBe}`,
  };
}

export function OverviewTrendChart({
  budgetYear,
  tambons,
  units,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
}) {
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const [days, setDays] = useState<TrendDaysRange>(30);

  const { data, isLoading, isError, error, refetch } = useQuery({
    ...dashboardTrendsQueryOptions(budgetYear, days, tambons, units),
    enabled: expanded,
  });

  const chartData = useMemo<TrendChartDatum[]>(() => {
    const pts = data?.points ?? [];
    return pts.map((pt) => {
      const { shortDate, fullDate } = formatThaiSnapshotDate(pt.date);
      return { ...pt, shortDate, fullDate };
    });
  }, [data?.points]);

  function handleToggle() {
    // Start the chunk alongside the data request; a failure surfaces in ChunkErrorBoundary
    if (!expanded) importTrendLineChart().catch(() => undefined);
    setExpanded(!expanded);
  }

  const latestPoint = chartData[chartData.length - 1];
  const chartAriaLabel = latestPoint
    ? `กราฟเส้นแนวโน้มความก้าวหน้าตามเวลา จำนวน ${chartData.length} วัน ล่าสุด ${latestPoint.fullDate}: NCDs ${formatPercent(latestPoint.ncdsAvgPercent)}, นับคาร์บ ${formatPercent(latestPoint.carbAvgPercent)}, คัดกรองผู้สูงอายุ ${formatPercent(latestPoint.elderlyCoveragePercent)}`
    : 'กราฟเส้นแนวโน้มความก้าวหน้าตามเวลา';

  return (
    <Card className="py-0 gap-0 overflow-hidden">
      <CardHeader className="p-0">
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 sm:px-6 text-left hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
            expanded ? 'rounded-t-xl' : 'rounded-xl'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-semibold text-base">
              <TrendingUp className="size-4 text-primary flex-shrink-0" aria-hidden="true" />
              <span>แนวโน้มความก้าวหน้าตามเวลา</span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              ติดตามเส้นความก้าวหน้ารายวันของ NCDs · นับคาร์บ · คัดกรองผู้สูงอายุ (โหลดข้อมูลเมื่อเปิดดู)
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary flex-shrink-0">
            <span>{expanded ? 'ซ่อนกราฟ' : 'แสดงกราฟ'}</span>
            {expanded ? (
              <ChevronUp className="size-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4" aria-hidden="true" />
            )}
          </span>
        </button>
      </CardHeader>

      {expanded && (
        <CardContent id={panelId} className="pt-2 pb-5 px-4 sm:px-6 space-y-4 border-t">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <p className="text-xs text-muted-foreground">
              แสดงค่าเฉลี่ยถ่วงน้ำหนักตามขอบเขตหน่วยบริการ/ตำบลที่เลือก (บันทึกอัตโนมัติหลังซิงค์รายวัน)
            </p>
            <div
              role="group"
              aria-label="ช่วงเวลาย้อนหลัง"
              className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 gap-0.5"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = days === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDays(opt.value)}
                    className={`min-h-10 sm:min-h-8 px-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isLoading ? (
            <div role="status">
              <span className="sr-only">กำลังโหลดข้อมูลแนวโน้มความก้าวหน้า…</span>
              <Skeleton className="h-[240px] md:h-[280px] w-full rounded-lg" />
            </div>
          ) : isError || data?.error ? (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
                <span>
                  {data?.error ??
                    (error instanceof Error ? error.message : 'ไม่สามารถโหลดข้อมูลแนวโน้มความก้าวหน้าได้')}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void refetch();
                }}
                className="self-start sm:self-auto h-10 sm:h-8"
              >
                ลองใหม่
              </Button>
            </div>
          ) : chartData.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-muted/20 px-4 py-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {days === 365
                  ? 'ยังไม่มีประวัติรายวันในช่วงทั้งปีที่เลือก'
                  : `ยังไม่มีประวัติรายวันในช่วง ${days} วันที่เลือก`}
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                ระบบจะบันทึกภาพรวมความก้าวหน้าอัตโนมัติทุกวันหลังการซิงค์ข้อมูลเสร็จสิ้น เมื่อมีการซิงค์รอบถัดไป
                เส้นแนวโน้มจะปรากฏขึ้นที่นี่โดยอัตโนมัติ
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {chartData.length === 1 && latestPoint && (
                <div className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <Info className="size-4 flex-shrink-0 mt-0.5 text-primary" aria-hidden="true" />
                  <span>
                    ขณะนี้มีจุดข้อมูลตั้งต้น 1 วัน ({latestPoint.fullDate}) —
                    เส้นแนวโน้มจะเชื่อมต่ออัตโนมัติในรอบการซิงค์วันถัดไป
                  </span>
                </div>
              )}

              <ChunkErrorBoundary>
                <Suspense
                  fallback={
                    <div role="status">
                      <span className="sr-only">กำลังโหลดกราฟ…</span>
                      <Skeleton className="h-[240px] md:h-[280px] w-full rounded-lg" />
                    </div>
                  }
                >
                  <div role="img" aria-label={chartAriaLabel} className="w-full min-w-0">
                    <TrendLineChart data={chartData} />
                  </div>
                </Suspense>
              </ChunkErrorBoundary>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
