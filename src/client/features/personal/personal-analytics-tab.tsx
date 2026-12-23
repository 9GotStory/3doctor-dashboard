import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Download,
  HeartHandshake,
  Info,
  Loader2,
  Search,
  Stethoscope,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { Input } from '@/components/ui/input';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { useIsMobile } from '@/hooks/use-media-query';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { formatUnitName } from '@/lib/unit';
import type {
  PersonalAnalyticsDiseaseRow,
  PersonalAnalyticsGroupRow,
  PersonalDoctorGapFilter,
} from '@/types/api';
import { personalAnalyticsQueryOptions } from './queries';

export interface PersonalAnalyticsDrilldownPatch {
  hospcode?: string;
  tambon?: string;
  elderlyGroup?: string;
  oskStatus?: string;
  disease?: string;
  doctorGap?: '' | PersonalDoctorGapFilter;
  detailState?: 'all' | 'synced' | 'pending';
}

type GroupViewMode = 'unit' | 'tambon';

const EMPTY_GROUPS: PersonalAnalyticsGroupRow[] = [];
const DISEASE_BAR_PALETTE = [
  '#0d9488',
  '#0284c7',
  '#ea580c',
  '#7c3aed',
  '#b45309',
  '#be123c',
  '#0f766e',
  '#4f46e5',
] as const;

function percent1(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function getGroupRowMeta(
  row: PersonalAnalyticsGroupRow,
  groupMode: GroupViewMode,
): { shortLabel: string; drillScope: PersonalAnalyticsDrilldownPatch | null } {
  const shortLabel =
    groupMode === 'unit' && !row.isUnassigned ? formatUnitName(row.label) : row.label;
  if (groupMode === 'unit') {
    return {
      shortLabel,
      drillScope: { hospcode: row.key, detailState: 'synced' },
    };
  }
  if (row.isUnassigned) {
    return { shortLabel, drillScope: null };
  }
  return {
    shortLabel,
    drillScope: { tambon: row.key, detailState: 'synced' },
  };
}

function DiseaseTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: PersonalAnalyticsDiseaseRow }>;
}) {
  const first = payload?.[0];
  if (!active || !first) return null;
  const row = first.payload;
  return (
    <div className="rounded-lg border bg-popover text-popover-foreground shadow-lg p-3 text-xs space-y-1 max-w-[calc(100vw-3rem)]">
      <div className="font-semibold text-sm">{row.label}</div>
      <div className="text-muted-foreground tabular-nums">
        จำนวน {row.count.toLocaleString('th-TH')} ราย ({row.percent}%)
      </div>
    </div>
  );
}

export function PersonalAnalyticsTab({
  enabled,
  onDrillDown,
}: {
  enabled: boolean;
  onDrillDown: (patch: PersonalAnalyticsDrilldownPatch) => void;
}) {
  const isMobile = useIsMobile();
  const [groupMode, setGroupMode] = useState<GroupViewMode>('unit');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const { data, isPending, isError, error, refetch } = useQuery({
    ...personalAnalyticsQueryOptions,
    enabled,
  });

  const clinicalDiseases = useMemo(() => {
    const all = data?.diseases ?? [];
    return all
      .filter((d) => d.code !== 'dise_no')
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'th'));
  }, [data?.diseases]);

  const unknownDiseaseCount = useMemo(
    () => (data?.diseases ?? []).find((d) => d.code === 'dise_no')?.count ?? 0,
    [data?.diseases],
  );

  const activeRows = useMemo(() => {
    const raw =
      groupMode === 'unit' ? (data?.byUnit ?? EMPTY_GROUPS) : (data?.byTambon ?? EMPTY_GROUPS);
    const q = search.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((row) => {
      const formatted =
        groupMode === 'unit' && !row.isUnassigned ? formatUnitName(row.label) : row.label;
      return (
        row.label.toLowerCase().includes(q) ||
        formatted.toLowerCase().includes(q) ||
        row.key.toLowerCase().includes(q)
      );
    });
  }, [data?.byUnit, data?.byTambon, groupMode, search]);

  async function handleExport() {
    if (exporting || activeRows.length === 0) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const exportRows = activeRows.map((row, idx) => ({
        ลำดับ: idx + 1,
        ...(groupMode === 'unit'
          ? {
              รหัสหน่วยบริการ: row.hospcode || '-',
              หน่วยบริการ: row.label,
            }
          : {
              ตำบล: row.label,
            }),
        'ดึงรายละเอียดแล้ว (ราย)': row.total,
        'กลุ่มติดเตียง (ราย)': row.elderlyBedridden,
        'กลุ่มติดบ้าน (ราย)': row.elderlyHome,
        'กลุ่มติดสังคม (ราย)': row.elderlySocial,
        'สมาชิก อสค. (ราย)': row.oskMember,
        'มีโรคเรื้อรัง 7 กลุ่ม (ราย)': row.withChronicDisease,
        'ขาดหมอคนที่ 1 อสม. (ราย)': row.missingDoctor1,
        'ขาดหมอคนที่ 2 รพ.สต. (ราย)': row.missingDoctor2,
        'ขาดหมอคนที่ 3 รพ. (ราย)': row.missingDoctor3,
        'ขาดหมออย่างน้อย 1 คน (ราย)': row.missingAnyDoctor,
      }));
      const filename = `personal_analytics_${groupMode}_${formatLocalDate()}.xlsx`;
      const sheetName = groupMode === 'unit' ? 'วิเคราะห์รายหน่วยบริการ' : 'วิเคราะห์รายตำบล';
      await downloadExcel(exportRows, filename, sheetName);
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  if (isPending) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">กำลังโหลดข้อมูลวิเคราะห์กลุ่มเปราะบางและ 3 หมอ…</span>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
          <span>
            {error instanceof Error
              ? error.message
              : 'ไม่สามารถโหลดข้อมูลวิเคราะห์กลุ่มเปราะบางและ 3 หมอได้'}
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
    );
  }

  const { totals } = data;

  if (totals.detailSyncedTotal === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-muted/20 px-6 py-12 text-center space-y-2">
        <p className="text-base font-semibold text-foreground">
          ยังไม่มีข้อมูลรายละเอียดประชากรสำหรับวิเคราะห์
        </p>
        <p className="text-sm text-muted-foreground max-w-lg mx-auto">
          ข้อมูลกลุ่มผู้สูงอายุ, 7 กลุ่มโรค, อสค. และ 3 หมอ จะแสดงหลังการซิงก์รายละเอียด (Stage 2) เสร็จสิ้น
          (ขณะนี้พบรายชื่อตั้งต้น {totals.activeTotal.toLocaleString('th-TH')} ราย)
        </p>
        {totals.detailPendingTotal > 0 && (
          <div className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onDrillDown({ detailState: 'pending' })}
              className="h-10 sm:h-9"
            >
              ดูรายการที่รอดึงรายละเอียด ({totals.detailPendingTotal.toLocaleString('th-TH')} ราย)
            </Button>
          </div>
        )}
      </div>
    );
  }

  const bedriddenAndHome = totals.elderlyBedridden + totals.elderlyHome;

  return (
    <div className="space-y-6">
      {/* Coverage Banner when Stage 2 backfill is still partial */}
      {totals.detailPendingTotal > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <Info className="size-4 flex-shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
            <span>
              วิเคราะห์จากประชากรที่ดึงรายละเอียดแล้ว{' '}
              <strong className="tabular-nums">
                {totals.detailSyncedTotal.toLocaleString('th-TH')} /{' '}
                {totals.activeTotal.toLocaleString('th-TH')} ราย ({totals.detailCoveragePercent}%)
              </strong>{' '}
              · รอดึงรายละเอียดอีก{' '}
              <strong className="tabular-nums">
                {totals.detailPendingTotal.toLocaleString('th-TH')} ราย
              </strong>{' '}
              (ไม่ถูกนับรวมในช่องว่าง 3 หมอ)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onDrillDown({ detailState: 'pending' })}
            className="min-h-10 sm:min-h-0 px-2 sm:px-0 inline-flex items-center gap-1 font-semibold underline text-amber-900 hover:text-amber-950 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            ดูรายที่รอดึง <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Row 1: Vulnerable Groups & 3-Doctor Overview KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="min-w-0 p-4 gap-2">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>ผู้สูงอายุติดเตียง / ติดบ้าน</span>
            <HeartHandshake className="size-4 text-violet-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold tabular-nums text-violet-700">
            {bedriddenAndHome.toLocaleString('th-TH')}{' '}
            <span className="text-xs font-medium text-muted-foreground">ราย</span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onDrillDown({ elderlyGroup: 'กลุ่มติดเตียง', detailState: 'synced' })}
              className="min-h-10 sm:min-h-0 inline-flex items-center rounded border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-800 hover:bg-red-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              ติดเตียง {totals.elderlyBedridden.toLocaleString('th-TH')}
            </button>
            <button
              type="button"
              onClick={() => onDrillDown({ elderlyGroup: 'กลุ่มติดบ้าน', detailState: 'synced' })}
              className="min-h-10 sm:min-h-0 inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              ติดบ้าน {totals.elderlyHome.toLocaleString('th-TH')}
            </button>
            <button
              type="button"
              onClick={() => onDrillDown({ elderlyGroup: 'กลุ่มติดสังคม', detailState: 'synced' })}
              className="min-h-10 sm:min-h-0 inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-200 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              ติดสังคม {totals.elderlySocial.toLocaleString('th-TH')}
            </button>
          </div>
        </Card>

        <button
          type="button"
          onClick={() => onDrillDown({ oskStatus: 'เป็นสมาชิก', detailState: 'synced' })}
          className="min-w-0 text-left rounded-xl border bg-card p-4 shadow-xs hover:border-teal-300 hover:bg-teal-50/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>สมาชิก อสค.</span>
            <Activity className="size-4 text-teal-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums text-teal-700">
              {totals.oskMember.toLocaleString('th-TH')}
            </span>
            <span className="text-xs font-semibold tabular-nums text-teal-800">
              {percent1(totals.oskMember, totals.detailSyncedTotal)}%
            </span>
          </div>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
            คลิกดูรายชื่อสมาชิก อสค. <ArrowUpRight className="size-3" aria-hidden="true" />
          </p>
        </button>

        <Card className="min-w-0 p-4 gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>มีโรคเรื้อรัง (7 กลุ่มโรค)</span>
            <Stethoscope className="size-4 text-orange-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums text-orange-700">
              {totals.withChronicDisease.toLocaleString('th-TH')}
            </span>
            <span className="text-xs font-semibold tabular-nums text-orange-800">
              {percent1(totals.withChronicDisease, totals.detailSyncedTotal)}%
            </span>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            จากประชากรดึงรายละเอียดแล้ว {totals.detailSyncedTotal.toLocaleString('th-TH')} ราย
          </p>
        </Card>

        <button
          type="button"
          onClick={() => onDrillDown({ doctorGap: 'missing_any' })}
          className="min-w-0 text-left rounded-xl border bg-card p-4 shadow-xs hover:border-red-300 hover:bg-red-50/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>ขาดหมออย่างน้อย 1 คน</span>
            <UserX className="size-4 text-red-700 flex-shrink-0" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums text-red-700">
              {totals.missingAnyDoctor.toLocaleString('th-TH')}
            </span>
            <span className="text-xs font-semibold tabular-nums text-red-800">
              {percent1(totals.missingAnyDoctor, totals.detailSyncedTotal)}%
            </span>
          </div>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
            คลิกดูรายชื่อที่ยังไม่ครบ 3 หมอ <ArrowUpRight className="size-3" aria-hidden="true" />
          </p>
        </button>
      </div>

      {/* Row 2: 3-Doctor Gap Breakdown Strip (Clickable Drill-Down) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(
          [
            {
              gap: 'missing_doctor1' as const,
              title: 'ขาดหมอคนที่ 1 (อสม.)',
              count: totals.missingDoctor1,
              accent: 'text-teal-800 bg-teal-50 border-teal-200 hover:bg-teal-100/70',
            },
            {
              gap: 'missing_doctor2' as const,
              title: 'ขาดหมอคนที่ 2 (รพ.สต.)',
              count: totals.missingDoctor2,
              accent: 'text-orange-800 bg-orange-50 border-orange-200 hover:bg-orange-100/70',
            },
            {
              gap: 'missing_doctor3' as const,
              title: 'ขาดหมอคนที่ 3 (รพ.)',
              count: totals.missingDoctor3,
              accent: 'text-violet-800 bg-violet-50 border-violet-200 hover:bg-violet-100/70',
            },
          ] as const
        ).map((item) => (
          <button
            key={item.gap}
            type="button"
            onClick={() => onDrillDown({ doctorGap: item.gap })}
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors min-h-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${item.accent}`}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold">{item.title}</div>
              <div className="text-xs tabular-nums mt-0.5">
                {percent1(item.count, totals.detailSyncedTotal)}% ของรายที่ดึงรายละเอียด
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span className="text-xl font-extrabold tabular-nums">
                {item.count.toLocaleString('th-TH')}
              </span>
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </div>
          </button>
        ))}
      </div>

      {/* Row 3: 7 Chronic Disease Groups Chart + Keyboard Drill-Down Chips */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">การกระจายตัว 7 กลุ่มโรคเรื้อรัง</CardTitle>
          <p className="text-xs text-muted-foreground">
            ประชากร 1 รายอาจมีมากกว่า 1 โรค · คลิกปุ่มชื่อโรคด้านล่างเพื่อเจาะดูรายชื่อในแท็บทะเบียนรายชื่อ
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {clinicalDiseases.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              ไม่พบข้อมูลการระบุ 7 กลุ่มโรคเรื้อรังในชุดข้อมูลที่ดึงรายละเอียดแล้ว
            </div>
          ) : (
            <>
              <div
                role="img"
                aria-label={`แผนภูมิแท่ง 7 กลุ่มโรคเรื้อรัง: ${clinicalDiseases.map((d) => `${d.label} ${d.count} ราย`).join(', ')}`}
                className="w-full min-w-0"
              >
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(240, clinicalDiseases.length * 40)}
                  minWidth={0}
                >
                  <BarChart
                    data={clinicalDiseases}
                    layout="vertical"
                    margin={{ top: 6, right: 24, left: 0, bottom: 6 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      className="stroke-muted"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: isMobile ? 10 : 11 }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      interval={0}
                      tick={{ fontSize: isMobile ? 10 : 11 }}
                      width={isMobile ? 125 : 215}
                      tickFormatter={(v: string) =>
                        isMobile && v.length > 18 ? `${v.slice(0, 17)}…` : v
                      }
                    />
                    <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<DiseaseTooltip />} />
                    <Bar
                      dataKey="count"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                      className="cursor-pointer"
                      onClick={(barData) => {
                        const label =
                          barData && typeof barData === 'object' && 'label' in barData
                            ? String(barData.label)
                            : '';
                        if (label) {
                          onDrillDown({ disease: label, detailState: 'synced' });
                        }
                      }}
                    >
                      {clinicalDiseases.map((d, idx) => (
                        <Cell
                          key={d.code}
                          fill={DISEASE_BAR_PALETTE[idx % DISEASE_BAR_PALETTE.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {clinicalDiseases.map((d) => (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => onDrillDown({ disease: d.label, detailState: 'synced' })}
                    className="min-h-10 sm:min-h-8 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{d.label}</span>
                    <span className="font-bold text-primary">
                      {d.count.toLocaleString('th-TH')}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {unknownDiseaseCount > 0 && (
            <p className="text-xs text-muted-foreground tabular-nums">
              หมายเหตุ: ไม่ทราบ / ไม่ระบุโรคจำนวน {unknownDiseaseCount.toLocaleString('th-TH')} ราย
            </p>
          )}
        </CardContent>
      </Card>

      {/* Row 4: Toggleable Unit / Tambon Summary Matrix + Zero-PII Aggregate Excel Export */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base">ตารางสรุปกลุ่มเปราะบาง &amp; ช่องว่าง 3 หมอ</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                ส่งออกเฉพาะยอดรวมเชิงสถิติ (ไม่มีรายชื่อหรือเลขบัตรประชาชน) · คลิกเจาะดูเพื่อกรองเข้าแท็บทะเบียนรายชื่อ
              </p>
            </div>
            <div
              role="group"
              aria-label="มุมมองตารางสรุป"
              className="inline-flex items-center rounded-lg border bg-muted/40 p-0.5 gap-0.5 self-start sm:self-auto"
            >
              <button
                type="button"
                aria-pressed={groupMode === 'unit'}
                onClick={() => setGroupMode('unit')}
                className={`min-h-10 sm:min-h-8 px-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  groupMode === 'unit'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                รายหน่วยบริการ
              </button>
              <button
                type="button"
                aria-pressed={groupMode === 'tambon'}
                onClick={() => setGroupMode('tambon')}
                className={`min-h-10 sm:min-h-8 px-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  groupMode === 'tambon'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                รายตำบล
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <Input
                type="search"
                name="analyticsSearch"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={groupMode === 'unit' ? 'ค้นหาหน่วยบริการ / รหัส…' : 'ค้นหาตำบล…'}
                className="pl-8 h-10 sm:h-9 text-base sm:text-sm"
                aria-label="ค้นหาในตารางวิเคราะห์กลุ่มเปราะบาง"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting || activeRows.length === 0}
              className="gap-1.5 h-10 sm:h-9 self-start sm:self-auto"
            >
              {exporting ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              <span>{exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel สรุปยอด'}</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {activeRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              ไม่พบข้อมูลตามคำค้นหาที่เลือก
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[920px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="bg-muted">
                      <th
                        scope="col"
                        className="sticky left-0 z-20 min-w-[215px] border-b border-r bg-muted px-3 py-3 text-left text-xs font-semibold"
                      >
                        {groupMode === 'unit' ? 'หน่วยบริการ' : 'ตำบล'}
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ดึงรายละเอียด
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ติดเตียง
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ติดบ้าน
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        อสค.
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        7 กลุ่มโรค
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ขาดหมอ 1
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ขาดหมอ 2
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-right text-xs font-semibold"
                      >
                        ขาดหมอ 3
                      </th>
                      <th
                        scope="col"
                        className="border-b px-3 py-3 text-center text-xs font-semibold"
                      >
                        เจาะดูรายชื่อ
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRows.map((row) => {
                      const { shortLabel, drillScope } = getGroupRowMeta(row, groupMode);

                      return (
                        <tr
                          key={row.key || '__unassigned__'}
                          className={`group ${row.isUnassigned ? 'bg-muted/30' : ''}`}
                        >
                          <th
                            scope="row"
                            title={row.label}
                            className={`sticky left-0 z-10 border-b border-r px-3 py-2.5 text-left align-middle text-xs font-semibold group-last:border-b-0 ${
                              row.isUnassigned ? 'bg-muted' : 'bg-card'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="max-w-[185px] truncate">{shortLabel}</span>
                              {row.isUnassigned && (
                                <Badge variant="outline" className="text-[11px] py-0 px-1.5">
                                  ไม่ระบุ
                                </Badge>
                              )}
                            </div>
                            {groupMode === 'unit' && row.hospcode && (
                              <div className="mt-0.5 text-[11px] font-mono font-normal text-muted-foreground">
                                {row.hospcode}
                              </div>
                            )}
                          </th>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums font-semibold group-last:border-b-0">
                            {row.total.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums group-last:border-b-0">
                            <span
                              className={
                                row.elderlyBedridden > 0
                                  ? 'font-semibold text-red-700'
                                  : 'text-muted-foreground'
                              }
                            >
                              {row.elderlyBedridden.toLocaleString('th-TH')}
                            </span>
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums group-last:border-b-0">
                            {row.elderlyHome.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums text-teal-700 font-medium group-last:border-b-0">
                            {row.oskMember.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums text-orange-700 font-medium group-last:border-b-0">
                            {row.withChronicDisease.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums group-last:border-b-0">
                            {row.missingDoctor1.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums group-last:border-b-0">
                            {row.missingDoctor2.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-right tabular-nums group-last:border-b-0">
                            {row.missingDoctor3.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-3 py-2 text-center align-middle group-last:border-b-0">
                            {drillScope ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onDrillDown(drillScope)}
                                  aria-label={`ดูรายชื่อทั้งหมดของ ${shortLabel}`}
                                  className="px-2 py-1 rounded text-xs font-medium bg-slate-100 text-slate-800 hover:bg-slate-200 scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  ทั้งหมด
                                </button>
                                {row.missingAnyDoctor > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onDrillDown({ ...drillScope, doctorGap: 'missing_any' })
                                    }
                                    aria-label={`ดูรายชื่อที่ขาดหมอของ ${shortLabel}`}
                                    className="px-2 py-1 rounded text-xs font-medium bg-red-50 text-red-800 hover:bg-red-100 scroll-ml-[225px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    ขาดหมอ
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List (<768px) */}
              <div className="md:hidden">
                <MobileCardList
                  records={activeRows}
                  getKey={(row) => row.key || '__unassigned__'}
                  page={1}
                  totalPages={1}
                  pageSize={Math.max(1, activeRows.length)}
                  total={activeRows.length}
                  startIndex={0}
                  onPageChange={() => {}}
                  renderCard={(row) => {
                    const { shortLabel, drillScope } = getGroupRowMeta(row, groupMode);

                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">{shortLabel}</div>
                            {groupMode === 'unit' && row.hospcode && (
                              <div className="text-xs font-mono text-muted-foreground">
                                {row.hospcode}
                              </div>
                            )}
                          </div>
                          <Badge variant="secondary" className="tabular-nums flex-shrink-0">
                            {row.total.toLocaleString('th-TH')} ราย
                          </Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5">
                            <div className="text-[11px] text-muted-foreground">ติดเตียง/บ้าน</div>
                            <div className="font-bold text-xs sm:text-sm break-words tabular-nums text-violet-700">
                              {row.elderlyBedridden.toLocaleString('th-TH')}/
                              {row.elderlyHome.toLocaleString('th-TH')}
                            </div>
                          </div>
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5">
                            <div className="text-[11px] text-muted-foreground">7 โรค / อสค.</div>
                            <div className="font-bold text-xs sm:text-sm break-words tabular-nums text-teal-700">
                              {row.withChronicDisease.toLocaleString('th-TH')}/
                              {row.oskMember.toLocaleString('th-TH')}
                            </div>
                          </div>
                          <div className="min-w-0 rounded-lg bg-muted/40 p-1.5">
                            <div className="text-[11px] text-muted-foreground">ขาดหมอ 1/2/3</div>
                            <div className="font-bold text-xs sm:text-sm break-words tabular-nums text-red-700">
                              {row.missingDoctor1.toLocaleString('th-TH')}/
                              {row.missingDoctor2.toLocaleString('th-TH')}/
                              {row.missingDoctor3.toLocaleString('th-TH')}
                            </div>
                          </div>
                        </div>

                        {drillScope && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => onDrillDown(drillScope)}
                              aria-label={`ดูรายชื่อของ ${shortLabel}`}
                              className="inline-flex items-center gap-1 min-h-10 px-3 rounded-md text-xs font-medium bg-slate-100 text-slate-800 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              ดูรายชื่อ <ArrowUpRight className="size-3" aria-hidden="true" />
                            </button>
                            {row.missingAnyDoctor > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onDrillDown({ ...drillScope, doctorGap: 'missing_any' })
                                }
                                aria-label={`ขาดหมอ (${row.missingAnyDoctor.toLocaleString('th-TH')}) ของ ${shortLabel}`}
                                className="inline-flex items-center gap-1 min-h-10 px-3 rounded-md text-xs font-medium bg-red-50 text-red-800 hover:bg-red-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                ขาดหมอ ({row.missingAnyDoctor.toLocaleString('th-TH')}){' '}
                                <ArrowUpRight className="size-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
