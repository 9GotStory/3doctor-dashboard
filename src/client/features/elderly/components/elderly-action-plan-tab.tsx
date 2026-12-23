import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { Skeleton } from '@/components/ui/card-skeleton';
import { api } from '@/lib/api';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { getAccessibleHeatmapCellStyle } from '@/lib/heatmap';
import { formatUnitName } from '@/lib/unit';
import type { ElderlyActionPlanScreenerRow, ElderlyActionPlanVillageRow } from '@/types/api';
import { elderlyActionPlanQueryOptions } from '../queries';

const EMPTY_STRINGS: string[] = [];
const EMPTY_VILLAGES: ElderlyActionPlanVillageRow[] = [];
const EMPTY_SCREENERS: ElderlyActionPlanScreenerRow[] = [];
const VIOLET_RGB = [124, 58, 237] as const;
const ACTION_PLAN_PAGE_SIZE = 50;

interface Props {
  active: boolean;
  tambons: string[];
  units?: string[];
  budgetYear?: string;
  onInspectVillage: (villageKey: string) => void;
}

export function ElderlyActionPlanTab({
  active,
  tambons,
  units = EMPTY_STRINGS,
  budgetYear,
  onInspectVillage,
}: Props) {
  const [view, setView] = useState<'village' | 'screener'>('village');
  const [search, setSearch] = useState('');
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const pageScopeKey = `${view}|${search}|${budgetYear ?? ''}|${tambons.join(',')}|${units.join(',')}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: pageScopeKey,
    page: 1,
  });
  const page = pageState.key === pageScopeKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: pageScopeKey, page: nextPage });

  const { data, error, isLoading, refetch } = useQuery({
    ...elderlyActionPlanQueryOptions(tambons, budgetYear, units),
    enabled: active,
  });

  const villages = data?.villages ?? EMPTY_VILLAGES;
  const screeners = data?.screeners ?? EMPTY_SCREENERS;

  const filteredVillages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return villages;
    return villages.filter(
      (v) =>
        v.villageName.toLowerCase().includes(q) ||
        v.tambon.toLowerCase().includes(q) ||
        String(v.villageNo) === q ||
        `หมู่ ${v.villageNo}`.includes(q) ||
        v.unitName.toLowerCase().includes(q) ||
        formatUnitName(v.unitName).toLowerCase().includes(q),
    );
  }, [villages, search]);

  const filteredScreeners = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return screeners;
    return screeners.filter(
      (s) =>
        s.screenerName.toLowerCase().includes(q) ||
        s.unitName.toLowerCase().includes(q) ||
        formatUnitName(s.unitName).toLowerCase().includes(q) ||
        s.tambons.some((t) => t.toLowerCase().includes(q)) ||
        s.villages.some((v) => v.toLowerCase().includes(q)),
    );
  }, [screeners, search]);

  const activeListLength = view === 'village' ? filteredVillages.length : filteredScreeners.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / ACTION_PLAN_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const startIndex = (effectivePage - 1) * ACTION_PLAN_PAGE_SIZE;

  const pagedVillages = useMemo(
    () => filteredVillages.slice(startIndex, startIndex + ACTION_PLAN_PAGE_SIZE),
    [filteredVillages, startIndex],
  );
  const pagedScreeners = useMemo(
    () => filteredScreeners.slice(startIndex, startIndex + ACTION_PLAN_PAGE_SIZE),
    [filteredScreeners, startIndex],
  );

  if (!active) return null;

  async function handleExportVillageWorksheet(row: ElderlyActionPlanVillageRow) {
    if (!row.villageKey || exportingKey) return;
    const key = `v:${row.villageKey}:${row.unitCode}`;
    setExportingKey(key);
    try {
      const allRecords: Record<string, unknown>[] = [];
      let p = 1;
      let tp = 1;
      while (p <= tp) {
        const res = await api.getElderlyWait({
          page: p,
          tambons: tambons.length > 0 ? tambons : undefined,
          units: row.unitCode ? [row.unitCode] : units.length > 0 ? units : undefined,
          village: row.villageKey,
          budgetYear,
        });
        if (res.error) throw new Error(res.error);
        allRecords.push(...(Array.isArray(res.records) ? res.records : []));
        tp = res.pages;
        p++;
      }
      if (allRecords.length === 0) {
        toast.info('ไม่พบข้อมูลสำหรับส่งออก');
        return;
      }
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_wait_village_m${row.villageNo}_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(allRecords, filename, `หมู่${row.villageNo}`);
    } catch (err) {
      toast.error(`ส่งออกใบงานล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExportingKey(null);
    }
  }

  async function handleExportScreenerWorksheet(row: ElderlyActionPlanScreenerRow) {
    if (!row.screenerHash || exportingKey) return;
    const key = `s:${row.screenerHash}`;
    setExportingKey(key);
    try {
      const allRecords: Record<string, unknown>[] = [];
      let p = 1;
      let tp = 1;
      while (p <= tp) {
        const res = await api.getElderlyWait({
          page: p,
          tambons: tambons.length > 0 ? tambons : undefined,
          units: row.unitCode ? [row.unitCode] : units.length > 0 ? units : undefined,
          screenerHash: row.screenerHash,
          budgetYear,
        });
        if (res.error) throw new Error(res.error);
        allRecords.push(...(Array.isArray(res.records) ? res.records : []));
        tp = res.pages;
        p++;
      }
      if (allRecords.length === 0) {
        toast.info('ไม่พบข้อมูลสำหรับส่งออก');
        return;
      }
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_wait_osm_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(allRecords, filename, 'ใบงาน อสม');
    } catch (err) {
      toast.error(`ส่งออกใบงานล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExportingKey(null);
    }
  }

  if (isLoading) {
    return (
      <div role="status" aria-busy="true" className="space-y-4">
        <span className="sr-only">กำลังโหลดใบงานรายหมู่บ้านและ อสม.…</span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (error || data?.error) {
    return (
      <Card role="alert">
        <CardContent className="py-8 text-center space-y-3">
          <p className="text-sm text-destructive">
            {data?.error ??
              (error instanceof Error ? error.message : 'ไม่สามารถโหลดใบงานรายหมู่บ้านและ อสม. ได้')}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="h-10 sm:h-9"
            onClick={() => {
              void refetch();
            }}
          >
            ลองใหม่
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          ยังไม่มีข้อมูลผู้สูงอายุรอคัดกรอง
        </CardContent>
      </Card>
    );
  }

  const hasSearch = search.trim().length > 0;

  return (
    <div className="space-y-4">
      {/* 3 compact action-plan KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 gap-1">
          <div className="text-xs text-muted-foreground">ผู้สูงอายุรอคัดกรองในขอบเขต</div>
          <div className="text-2xl font-extrabold tabular-nums text-orange-700">
            {data.totals.waitTotal.toLocaleString('th-TH')}{' '}
            <span className="text-sm font-medium text-muted-foreground">คน</span>
          </div>
        </Card>
        <Card className="p-4 gap-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>หมู่บ้านที่มีงานค้าง</span>
            <MapPin className="size-4 text-violet-700" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold tabular-nums">
            {data.totals.villageCount.toLocaleString('th-TH')}{' '}
            <span className="text-sm font-medium text-muted-foreground">หมู่บ้าน</span>
          </div>
        </Card>
        <Card className="p-4 gap-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>อสม.รับผิดชอบที่มีงานค้าง</span>
            <Users className="size-4 text-primary" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold tabular-nums">
            {data.totals.screenerCount.toLocaleString('th-TH')}{' '}
            <span className="text-sm font-medium text-muted-foreground">คน</span>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                {view === 'village'
                  ? 'สรุปผู้สูงอายุรอคัดกรองรายหมู่บ้าน'
                  : 'สรุปผู้สูงอายุรอคัดกรองราย อสม.รับผิดชอบ'}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                เรียงจากจำนวนรอคัดกรองมากไปน้อย เพื่อจัดลำดับลงพื้นที่ติดตามได้ทันที
              </p>
            </div>
            <div
              role="group"
              aria-label="สลับมุมมองใบงาน"
              className="inline-flex self-start sm:self-auto rounded-md border bg-muted/40 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setView('village')}
                aria-pressed={view === 'village'}
                className={`min-h-10 sm:min-h-0 px-3 py-1.5 rounded-sm font-medium tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  view === 'village'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                รายหมู่บ้าน ({villages.length.toLocaleString('th-TH')})
              </button>
              <button
                type="button"
                onClick={() => setView('screener')}
                aria-pressed={view === 'screener'}
                className={`min-h-10 sm:min-h-0 px-3 py-1.5 rounded-sm font-medium tabular-nums transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  view === 'screener'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                ราย อสม.รับผิดชอบ ({screeners.length.toLocaleString('th-TH')})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                name="action-plan-search"
                type="search"
                autoComplete="off"
                aria-label={
                  view === 'village' ? 'ค้นหาหมู่บ้านหรือหน่วยบริการ' : 'ค้นหา อสม. หมู่บ้าน หรือหน่วยบริการ'
                }
                placeholder={
                  view === 'village'
                    ? 'ค้นหาหมู่บ้าน, ตำบล, หน่วยบริการ…'
                    : 'ค้นหาชื่อ อสม., หมู่บ้าน, หน่วยบริการ…'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-10 sm:h-9 text-base sm:text-sm"
              />
            </div>
            <span aria-live="polite" className="text-xs text-muted-foreground tabular-nums">
              แสดง {activeListLength.toLocaleString('th-TH')} รายการ
            </span>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {view === 'village' ? (
            filteredVillages.length === 0 ? (
              <div className="py-10 text-center space-y-2 text-sm text-muted-foreground">
                <p>
                  {hasSearch ? 'ไม่พบหมู่บ้านที่ตรงกับคำค้นหา' : 'ไม่พบหมู่บ้านที่มีผู้สูงอายุรอคัดกรองในขอบเขตที่เลือก'}
                </p>
                {hasSearch && (
                  <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                    ล้างคำค้นหา
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto scroll-pl-[208px] rounded-lg border">
                  <table className="w-full min-w-[740px] border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr className="bg-muted">
                        <th
                          scope="col"
                          className="sticky left-0 z-20 min-w-[200px] border-b border-r bg-muted px-3 py-3 text-left text-xs font-semibold"
                        >
                          หมู่ที่ / ชื่อหมู่บ้าน
                        </th>
                        <th
                          scope="col"
                          className="border-b px-3 py-3 text-left text-xs font-semibold"
                        >
                          ตำบล
                        </th>
                        <th
                          scope="col"
                          className="border-b px-3 py-3 text-left text-xs font-semibold"
                        >
                          หน่วยบริการ
                        </th>
                        <th
                          scope="col"
                          className="border-b px-3 py-3 text-center text-xs font-semibold"
                        >
                          รอคัดกรอง (คน)
                        </th>
                        <th
                          scope="col"
                          className="border-b px-3 py-3 text-center text-xs font-semibold"
                        >
                          อสม. มีงานค้าง
                        </th>
                        <th
                          scope="col"
                          className="border-b px-3 py-3 text-right text-xs font-semibold"
                        >
                          จัดการใบงาน
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedVillages.map((row) => {
                        const label =
                          row.villageNo > 0
                            ? row.villageName
                              ? `หมู่ ${row.villageNo} ${row.villageName}`
                              : `หมู่ ${row.villageNo}`
                            : 'ไม่ระบุหมู่ที่';
                        const isExporting = exportingKey === `v:${row.villageKey}:${row.unitCode}`;
                        return (
                          <tr
                            key={`${row.tambon}-${row.villageNo}-${row.unitCode}`}
                            className="group hover:bg-muted/50 transition-colors motion-reduce:transition-none"
                          >
                            <th
                              scope="row"
                              className="sticky left-0 z-10 border-b border-r bg-card group-hover:bg-muted px-3 py-2.5 text-left text-xs font-semibold group-last:border-b-0"
                            >
                              {label}
                            </th>
                            <td className="border-b px-3 py-2.5 text-xs group-last:border-b-0">
                              {row.tambon || '—'}
                            </td>
                            <td
                              className="border-b px-3 py-2.5 text-xs max-w-[190px] truncate group-last:border-b-0"
                              title={row.unitName}
                            >
                              {formatUnitName(row.unitName)}
                            </td>
                            <td className="border-b px-3 py-2.5 text-center font-bold tabular-nums text-orange-700 group-last:border-b-0">
                              {row.waitCount.toLocaleString('th-TH')}
                            </td>
                            <td className="border-b px-3 py-2.5 text-center tabular-nums group-last:border-b-0">
                              {row.screenerCount.toLocaleString('th-TH')}
                            </td>
                            <td className="border-b px-3 py-2.5 text-right group-last:border-b-0">
                              <div className="inline-flex items-center gap-1.5">
                                {row.villageKey && (
                                  <>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-8 gap-1 text-xs"
                                      onClick={() => onInspectVillage(row.villageKey)}
                                      aria-label={`ดูรายชื่อรอคัดกรอง ${label}`}
                                    >
                                      <span>ดูรายชื่อ</span>
                                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      aria-busy={isExporting}
                                      className="h-8 gap-1 text-xs"
                                      disabled={Boolean(exportingKey)}
                                      onClick={() => handleExportVillageWorksheet(row)}
                                      aria-label={`ส่งออกใบงาน Excel ${label}`}
                                    >
                                      {isExporting ? (
                                        <Loader2
                                          className="size-3.5 animate-spin motion-reduce:animate-none"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Download className="size-3.5" aria-hidden="true" />
                                      )}
                                      <span>{isExporting ? 'กำลังส่งออก…' : 'ใบงาน Excel'}</span>
                                    </Button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <MobileCardList
                  records={pagedVillages}
                  getKey={(r) => `${r.tambon}-${r.villageNo}-${r.unitCode}`}
                  page={effectivePage}
                  totalPages={totalPages}
                  pageSize={ACTION_PLAN_PAGE_SIZE}
                  total={filteredVillages.length}
                  startIndex={startIndex}
                  onPageChange={setPage}
                  renderCard={(row) => {
                    const label =
                      row.villageNo > 0
                        ? row.villageName
                          ? `หมู่ ${row.villageNo} ${row.villageName}`
                          : `หมู่ ${row.villageNo}`
                        : 'ไม่ระบุหมู่ที่';
                    const isExporting = exportingKey === `v:${row.villageKey}:${row.unitCode}`;
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm">{label}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              ต.{row.tambon || '—'} · {formatUnitName(row.unitName)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-base font-bold tabular-nums text-orange-700">
                              {row.waitCount.toLocaleString('th-TH')} คน
                            </div>
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              อสม. {row.screenerCount.toLocaleString('th-TH')} คน
                            </div>
                          </div>
                        </div>
                        {row.villageKey && (
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1 h-10 gap-1 text-xs"
                              onClick={() => onInspectVillage(row.villageKey)}
                              aria-label={`ดูรายชื่อรอคัดกรอง ${label}`}
                            >
                              ดูรายชื่อ <ArrowUpRight className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-busy={isExporting}
                              className="flex-1 h-10 gap-1 text-xs"
                              disabled={Boolean(exportingKey)}
                              onClick={() => handleExportVillageWorksheet(row)}
                              aria-label={`ส่งออกใบงาน Excel ${label}`}
                            >
                              {isExporting ? (
                                <Loader2
                                  className="size-3.5 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Download className="size-3.5" aria-hidden="true" />
                              )}
                              {isExporting ? 'กำลังส่งออก…' : 'ใบงาน Excel'}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              </>
            )
          ) : filteredScreeners.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-sm text-muted-foreground">
              <p>
                {hasSearch
                  ? 'ไม่พบ อสม. ที่ตรงกับคำค้นหา'
                  : 'ไม่พบ อสม.รับผิดชอบที่มีผู้สูงอายุรอคัดกรองในขอบเขตที่เลือก'}
              </p>
              {hasSearch && (
                <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                  ล้างคำค้นหา
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto scroll-pl-[224px] rounded-lg border">
                <table className="w-full min-w-[780px] border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="bg-muted">
                      <th
                        scope="col"
                        className="sticky left-0 z-20 min-w-[215px] border-b border-r bg-muted px-3 py-3 text-left text-xs font-semibold"
                      >
                        อสม.รับผิดชอบ
                      </th>
                      <th
                        scope="col"
                        className="border-b px-3 py-3 text-left text-xs font-semibold"
                      >
                        หมู่บ้านที่รับผิดชอบ
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        รอคัดกรอง
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        คัดกรองแล้ว
                      </th>
                      <th
                        scope="col"
                        className="border-b px-2 py-3 text-center text-xs font-semibold"
                      >
                        ความก้าวหน้า
                      </th>
                      <th
                        scope="col"
                        className="border-b px-3 py-3 text-right text-xs font-semibold"
                      >
                        ใบงาน
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedScreeners.map((row) => {
                      const isExporting = exportingKey === `s:${row.screenerHash}`;
                      const villagesText = row.villages.length > 0 ? row.villages.join(', ') : '—';
                      return (
                        <tr
                          key={row.screenerHash}
                          className="group hover:bg-muted/50 transition-colors motion-reduce:transition-none"
                        >
                          <th
                            scope="row"
                            className="sticky left-0 z-10 border-b border-r bg-card group-hover:bg-muted px-3 py-2.5 text-left text-xs font-medium group-last:border-b-0"
                          >
                            <div
                              className="font-semibold truncate max-w-[200px]"
                              title={row.screenerName}
                            >
                              {row.screenerName}
                            </div>
                            <div
                              className="mt-0.5 text-[11px] font-normal text-muted-foreground truncate max-w-[200px]"
                              title={row.unitName}
                            >
                              {formatUnitName(row.unitName)}
                            </div>
                          </th>
                          <td
                            className="border-b px-3 py-2.5 text-xs max-w-[210px] truncate group-last:border-b-0"
                            title={villagesText}
                          >
                            {villagesText}
                          </td>
                          <td className="border-b px-2 py-2.5 text-center font-bold tabular-nums text-orange-700 group-last:border-b-0">
                            {row.waitCount.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b px-2 py-2.5 text-center tabular-nums text-emerald-700 group-last:border-b-0">
                            {row.screenedCount.toLocaleString('th-TH')}
                          </td>
                          <td className="border-b p-1.5 text-center align-middle group-last:border-b-0">
                            <div
                              role="img"
                              tabIndex={0}
                              className="inline-flex min-h-12 min-w-[76px] items-center justify-center rounded-md px-2 py-1.5 font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              style={getAccessibleHeatmapCellStyle(VIOLET_RGB, row.coveragePercent)}
                              title={`${row.screenerName} · คัดกรองแล้ว ${row.screenedCount} รอคัดกรอง ${row.waitCount} คน (${row.coveragePercent}%)`}
                              aria-label={`${row.screenerName} คัดกรองแล้ว ${row.screenedCount} รอคัดกรอง ${row.waitCount} คิดเป็น ${row.coveragePercent} เปอร์เซ็นต์`}
                            >
                              {row.coveragePercent}%
                            </div>
                          </td>
                          <td className="border-b px-3 py-2.5 text-right group-last:border-b-0">
                            <Button
                              variant="outline"
                              size="sm"
                              aria-busy={isExporting}
                              className="h-8 gap-1 text-xs"
                              disabled={Boolean(exportingKey)}
                              onClick={() => handleExportScreenerWorksheet(row)}
                              aria-label={`ส่งออกใบงาน Excel ของ ${row.screenerName}`}
                            >
                              {isExporting ? (
                                <Loader2
                                  className="size-3.5 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Download className="size-3.5" aria-hidden="true" />
                              )}
                              <span>{isExporting ? 'กำลังส่งออก…' : 'ใบงาน Excel'}</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="hidden md:flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>น้อย</span>
                <div
                  className="h-2.5 w-28 rounded-full"
                  style={{
                    background:
                      'linear-gradient(to right, rgba(124,58,237,0.10), rgba(124,58,237,0.88))',
                  }}
                  aria-hidden="true"
                />
                <span>มาก</span>
                <span className="ml-1">· วางเมาส์หรือโฟกัสที่ช่องเพื่อดูรายละเอียดจำนวน</span>
              </div>

              <MobileCardList
                records={pagedScreeners}
                getKey={(r) => r.screenerHash}
                page={effectivePage}
                totalPages={totalPages}
                pageSize={ACTION_PLAN_PAGE_SIZE}
                total={filteredScreeners.length}
                startIndex={startIndex}
                onPageChange={setPage}
                renderCard={(row) => {
                  const isExporting = exportingKey === `s:${row.screenerHash}`;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{row.screenerName}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {formatUnitName(row.unitName)}
                            {row.villages.length > 0 ? ` · ${row.villages.join(', ')}` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold tabular-nums text-violet-700">
                            {row.coveragePercent}%
                          </div>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            รอ {row.waitCount.toLocaleString('th-TH')} · แล้ว{' '}
                            {row.screenedCount.toLocaleString('th-TH')}
                          </div>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-busy={isExporting}
                        className="w-full h-10 gap-1.5 text-xs"
                        disabled={Boolean(exportingKey)}
                        onClick={() => handleExportScreenerWorksheet(row)}
                        aria-label={`ส่งออกใบงาน Excel ของ ${row.screenerName}`}
                      >
                        {isExporting ? (
                          <Loader2
                            className="size-3.5 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <Download className="size-3.5" aria-hidden="true" />
                        )}
                        {isExporting ? 'กำลังส่งออก…' : 'ส่งออกใบงาน Excel'}
                      </Button>
                    </div>
                  );
                }}
              />
            </>
          )}

          {/* Desktop pagination footer when list exceeds 50 rows */}
          {totalPages > 1 && (
            <div className="hidden md:flex items-center justify-between pt-2 border-t">
              <span className="text-xs text-muted-foreground tabular-nums">
                {(startIndex + 1).toLocaleString('th-TH')}–
                {Math.min(startIndex + ACTION_PLAN_PAGE_SIZE, activeListLength).toLocaleString(
                  'th-TH',
                )}{' '}
                จาก {activeListLength.toLocaleString('th-TH')} รายการ
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 min-w-8"
                  aria-label="หน้าก่อนหน้า"
                  onClick={() => setPage(Math.max(1, effectivePage - 1))}
                  disabled={effectivePage <= 1}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <span className="text-xs font-medium tabular-nums">
                  {effectivePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 min-w-8"
                  aria-label="หน้าถัดไป"
                  onClick={() => setPage(Math.min(totalPages, effectivePage + 1))}
                  disabled={effectivePage >= totalPages}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
