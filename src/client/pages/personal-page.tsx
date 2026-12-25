import {
  PERSONAL_DISEASE_LABELS,
  PERSONAL_DOCTOR_GAP_FILTERS,
  PERSONAL_PAGE_SIZE,
  UNASSIGNED_HOSPCODE_FILTER,
  type PersonalDoctorGapFilter,
} from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Eye,
  List,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChunkErrorBoundary } from '@/components/error-boundary';
import { Header } from '@/components/layout/header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/card-skeleton';
import { Input } from '@/components/ui/input';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { PersonalAnalyticsDrilldownPatch } from '@/features/personal/personal-analytics-tab';
import { PersonalDetailModal } from '@/features/personal/personal-detail-modal';
import {
  personalListQueryOptions,
  personalSummaryQueryOptions,
  type PersonalListQueryParams,
} from '@/features/personal/queries';
import { useLatestSearchParams } from '@/hooks/use-latest-search-params';
import { formatUnitName } from '@/lib/unit';
import type { PersonalListItem } from '@/types/api';

const PersonalAnalyticsTab = lazy(() =>
  import('@/features/personal/personal-analytics-tab').then((m) => ({
    default: m.PersonalAnalyticsTab,
  })),
);

const DOCTOR_GAP_SET = new Set<string>(PERSONAL_DOCTOR_GAP_FILTERS);

function parseDoctorGap(raw: string | null): '' | PersonalDoctorGapFilter {
  return raw && DOCTOR_GAP_SET.has(raw) ? (raw as PersonalDoctorGapFilter) : '';
}

/** Search text can hold a name or national ID, so it never comes from or enters the URL (ADR-0014). */
type PersonalUrlFilters = Omit<PersonalListQueryParams, 'search'>;

function parsePersonalFilters(searchParams: URLSearchParams): PersonalUrlFilters {
  const rawPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const rawDetail = searchParams.get('detailState');
  const rawActive = searchParams.get('activeState');
  return {
    page: Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1,
    hospcode: searchParams.get('hospcode') ?? '',
    tambon: searchParams.get('tambon') ?? '',
    status: searchParams.get('status') ?? '',
    elderlyGroup: searchParams.get('elderlyGroup') ?? '',
    oskStatus: searchParams.get('oskStatus') ?? '',
    disease: searchParams.get('disease') ?? '',
    doctorGap: parseDoctorGap(searchParams.get('doctorGap')),
    detailState: rawDetail === 'synced' || rawDetail === 'pending' ? rawDetail : 'all',
    activeState: rawActive === 'inactive' || rawActive === 'all' ? rawActive : 'active',
  };
}

const NO_UNIT_LABEL = 'ยังระบุหน่วยบริการไม่ได้';

function formatUnitLabel(unitKey: string, unitName: string): string {
  return unitKey ? `${formatUnitName(unitName)} (${unitKey})` : NO_UNIT_LABEL;
}

export function PersonalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const getLatestSearchParams = useLatestSearchParams();
  const [search, setSearch] = useState('');
  const filters = useMemo(
    () => ({ ...parsePersonalFilters(searchParams), search }),
    [searchParams, search],
  );
  const activeTab: 'list' | 'analytics' =
    searchParams.get('tab') === 'analytics' ? 'analytics' : 'list';
  const [searchInput, setSearchInput] = useState('');
  const [selectedPersonalId, setSelectedPersonalId] = useState<string | null>(null);

  // Links made before ADR-0014 may still carry search text: drop it without applying it.
  useEffect(() => {
    if (!searchParams.has('search')) return;
    const next = getLatestSearchParams();
    next.delete('search');
    setSearchParams(next, { replace: true });
  }, [searchParams, getLatestSearchParams, setSearchParams]);

  function handleTabChange(nextTab: string) {
    const next = getLatestSearchParams();
    if (nextTab === 'analytics') {
      next.set('tab', 'analytics');
    } else {
      next.delete('tab');
    }
    setSearchParams(next);
  }

  const { data: summary, isPending: isSummaryPending } = useQuery(personalSummaryQueryOptions);
  const {
    data: listData,
    isPending: isListPending,
    isFetching,
  } = useQuery(personalListQueryOptions(filters));

  function updateFilter<K extends keyof PersonalUrlFilters>(key: K, value: PersonalUrlFilters[K]) {
    const next = getLatestSearchParams();
    const strVal = String(value);
    const isDefault =
      (key === 'page' && strVal === '1') ||
      (key === 'detailState' && strVal === 'all') ||
      (key === 'activeState' && strVal === 'active') ||
      strVal === '';

    if (isDefault) {
      next.delete(key);
    } else {
      next.set(key, strVal);
    }

    if (key !== 'page') {
      next.delete('page');
    }

    setSearchParams(next, { replace: true });
  }

  function handlePageChange(nextPage: number) {
    // The page number belongs to the list on screen, which a newer URL is about to replace.
    if (getLatestSearchParams().toString() !== searchParams.toString()) return;
    updateFilter('page', nextPage);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSearch(searchInput.trim());
    updateFilter('page', 1);
  }

  function handleResetFilters() {
    setSearchInput('');
    setSearch('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  function handleDrillDownFromAnalytics(patch: PersonalAnalyticsDrilldownPatch) {
    const next = new URLSearchParams();
    if (patch.hospcode) next.set('hospcode', patch.hospcode);
    if (patch.tambon) next.set('tambon', patch.tambon);
    if (patch.elderlyGroup) next.set('elderlyGroup', patch.elderlyGroup);
    if (patch.oskStatus) next.set('oskStatus', patch.oskStatus);
    if (patch.disease) next.set('disease', patch.disease);
    if (patch.doctorGap) next.set('doctorGap', patch.doctorGap);
    if (patch.detailState && patch.detailState !== 'all') {
      next.set('detailState', patch.detailState);
    }
    setSearchInput('');
    setSearch('');
    setSearchParams(next);
  }

  const hasActiveFilters =
    Boolean(filters.hospcode) ||
    Boolean(filters.tambon) ||
    Boolean(filters.status) ||
    Boolean(filters.elderlyGroup) ||
    Boolean(filters.oskStatus) ||
    Boolean(filters.disease) ||
    Boolean(filters.doctorGap) ||
    filters.detailState !== 'all' ||
    filters.activeState !== 'active' ||
    Boolean(filters.search);

  const syncMeta = summary?.syncMeta;
  const unitOptions = summary?.hospcodes ?? [];
  // A link can hold a code that no service unit has. The list follows it, so the control names it
  const isUnknownCode =
    summary !== undefined &&
    filters.hospcode !== '' &&
    filters.hospcode !== UNASSIGNED_HOSPCODE_FILTER &&
    !unitOptions.some((u) => u.hospcode === filters.hospcode);
  const activeCount = syncMeta?.activeCount ?? 0;
  const detailSyncedCount = syncMeta?.detailSyncedCount ?? 0;
  const detailPercent = activeCount > 0 ? Math.round((detailSyncedCount / activeCount) * 100) : 0;
  const completedStatusCount =
    summary?.statuses.find((s) => s.value.includes('ดำเนินการแล้ว'))?.count ?? 0;
  const completedPercent =
    activeCount > 0 ? Math.round((completedStatusCount / activeCount) * 100) : 0;

  const records = listData?.records ?? [];
  const total = listData?.total ?? 0;
  const page = listData?.page ?? 1;
  const totalPages = listData?.pages ?? 0;
  const pageSize = listData?.pageSize ?? PERSONAL_PAGE_SIZE;
  const startIndex = (page - 1) * pageSize;

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-screen-xl mx-auto px-3 py-4 sm:px-4 sm:py-6 space-y-5">
        <Header />

        {/* KPI Summary Strip */}
        {isSummaryPending ? (
          <div role="status" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <span className="sr-only">กำลังโหลดสรุปข้อมูลประชากร…</span>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="py-4">
              <CardContent className="px-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>ประชากรในทะเบียน</span>
                  <Users className="size-4 text-primary" aria-hidden="true" />
                </div>
                <div className="text-2xl font-extrabold tabular-nums">
                  {activeCount.toLocaleString('th-TH')}
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  ซิงก์รายชื่อ: {syncMeta?.lastListSyncAt ?? '—'}
                </p>
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="px-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>ดึงรายละเอียดแล้ว</span>
                  <Database className="size-4 text-primary" aria-hidden="true" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tabular-nums">
                    {detailSyncedCount.toLocaleString('th-TH')}
                  </span>
                  <span className="text-xs font-mono text-primary font-semibold">
                    {detailPercent}%
                  </span>
                </div>
                <Progress
                  value={detailPercent}
                  className="h-1.5"
                  aria-label="ความคืบหน้าการดึงรายละเอียดประชากร"
                />
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="px-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>สังกัดหน่วยบริการ</span>
                  <Building2 className="size-4 text-primary" aria-hidden="true" />
                </div>
                <div className="text-2xl font-extrabold tabular-nums">
                  {unitOptions.length.toLocaleString('th-TH')}
                </div>
                <p className="text-xs text-muted-foreground">
                  {NO_UNIT_LABEL} {(summary?.unassignedHospcodeCount ?? 0).toLocaleString('th-TH')}{' '}
                  ราย
                </p>
              </CardContent>
            </Card>

            <Card className="py-4">
              <CardContent className="px-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>ดำเนินการแล้ว</span>
                  <CheckCircle2 className="size-4 text-emerald-700" aria-hidden="true" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold tabular-nums">
                    {completedStatusCount.toLocaleString('th-TH')}
                  </span>
                  <span className="text-xs font-mono text-emerald-700 font-semibold">
                    {completedPercent}%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  อ่านอย่างเดียว · ไม่แสดงใน Dashboard หลัก
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Main Read-Only 2-Tab Registry Shell */}
        <Tabs
          value={activeTab}
          // Automatic activation reacts to focus: it would push twice per click and undo Back.
          activationMode="manual"
          onValueChange={handleTabChange}
          className="bg-card border rounded-2xl gap-0 overflow-hidden"
        >
          <div className="overflow-x-auto border-b">
            <TabsList className="bg-transparent rounded-none p-0 h-auto flex w-max">
              <TabsTrigger
                value="list"
                className="gap-2 px-4 py-3 sm:px-5 sm:py-3.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <List className="size-4" aria-hidden="true" />
                <span>ทะเบียนรายชื่อ</span>
              </TabsTrigger>
              <TabsTrigger
                value="analytics"
                className="gap-2 px-4 py-3 sm:px-5 sm:py-3.5 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <BarChart3 className="size-4" aria-hidden="true" />
                <span>วิเคราะห์กลุ่มเปราะบาง &amp; 3 หมอ</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="list" className="mt-0">
            {/* Filter Bar */}
            <div className="border-b bg-muted/30 p-4 space-y-3">
              <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search
                    className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    name="search"
                    autoComplete="off"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="ค้นหาชื่อ-สกุล, เลขบัตรฯ 13 หลัก, รหัสหน่วยบริการ, หมู่, หรือชื่อ 3 หมอ…"
                    className="pl-9 h-10 sm:h-9 bg-background"
                    aria-label="ค้นหาข้อมูลประชากร"
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" className="h-10 sm:h-9 px-4">
                    ค้นหา
                  </Button>
                  {hasActiveFilters && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleResetFilters}
                      className="h-10 sm:h-9 gap-1.5"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      <span>ล้างตัวกรอง</span>
                    </Button>
                  )}
                </div>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <select
                  name="hospcode"
                  aria-label="กรองตามสังกัดหน่วยบริการ"
                  value={filters.hospcode}
                  onChange={(e) => updateFilter('hospcode', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกสังกัดหน่วยบริการ</option>
                  {isUnknownCode && (
                    <option value={filters.hospcode}>รหัส {filters.hospcode}</option>
                  )}
                  {unitOptions.map((h) => (
                    <option key={h.hospcode} value={h.hospcode}>
                      {formatUnitLabel(h.hospcode, h.unitName)} ({h.count.toLocaleString('th-TH')})
                    </option>
                  ))}
                  <option value={UNASSIGNED_HOSPCODE_FILTER}>
                    {NO_UNIT_LABEL} (
                    {(summary?.unassignedHospcodeCount ?? 0).toLocaleString('th-TH')})
                  </option>
                </select>

                <select
                  name="tambon"
                  aria-label="กรองตามตำบล"
                  value={filters.tambon}
                  onChange={(e) => updateFilter('tambon', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกตำบล</option>
                  {(summary?.tambons ?? []).map((t) => (
                    <option key={t.value} value={t.value}>
                      ต.{t.value} ({t.count.toLocaleString('th-TH')})
                    </option>
                  ))}
                </select>

                <select
                  name="status"
                  aria-label="กรองตามสถานะใน 3หมอ"
                  value={filters.status}
                  onChange={(e) => updateFilter('status', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกสถานะ</option>
                  {(summary?.statuses ?? []).map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.value} ({s.count.toLocaleString('th-TH')})
                    </option>
                  ))}
                </select>

                <select
                  name="elderlyGroup"
                  aria-label="กรองตามกลุ่มผู้สูงอายุ"
                  value={filters.elderlyGroup}
                  onChange={(e) => updateFilter('elderlyGroup', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกกลุ่มผู้สูงอายุ</option>
                  {(summary?.elderlyGroups ?? []).map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.value} ({g.count.toLocaleString('th-TH')})
                    </option>
                  ))}
                </select>

                <select
                  name="oskStatus"
                  aria-label="กรองตามสถานะ อสค."
                  value={filters.oskStatus}
                  onChange={(e) => updateFilter('oskStatus', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกสถานะ อสค.</option>
                  {(summary?.oskStatuses ?? []).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value} ({o.count.toLocaleString('th-TH')})
                    </option>
                  ))}
                </select>

                <select
                  name="disease"
                  aria-label="กรองตาม 7 กลุ่มโรค"
                  value={filters.disease}
                  onChange={(e) => updateFilter('disease', e.target.value)}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ทุกกลุ่มโรค</option>
                  {PERSONAL_DISEASE_LABELS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  name="doctorGap"
                  aria-label="กรองตามช่องว่าง 3 หมอ"
                  value={filters.doctorGap}
                  onChange={(e) => updateFilter('doctorGap', parseDoctorGap(e.target.value))}
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">ช่องว่าง 3 หมอ: ทั้งหมด</option>
                  <option value="missing_any">ขาดหมออย่างน้อย 1 คน</option>
                  <option value="missing_doctor1">ขาดหมอคนที่ 1 (อสม.)</option>
                  <option value="missing_doctor2">ขาดหมอคนที่ 2 (รพ.สต.)</option>
                  <option value="missing_doctor3">ขาดหมอคนที่ 3 (รพ.)</option>
                </select>

                <select
                  name="detailState"
                  aria-label="กรองตามสถานะการดึงรายละเอียด"
                  value={filters.detailState}
                  onChange={(e) =>
                    updateFilter('detailState', e.target.value as 'all' | 'synced' | 'pending')
                  }
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">รายละเอียด: ทั้งหมด</option>
                  <option value="synced">ดึงรายละเอียดแล้ว</option>
                  <option value="pending">รอดึงรายละเอียด</option>
                </select>

                <select
                  name="activeState"
                  aria-label="กรองตามสถานะการใช้งานในทะเบียน"
                  value={filters.activeState}
                  onChange={(e) =>
                    updateFilter('activeState', e.target.value as 'active' | 'inactive' | 'all')
                  }
                  className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="active">แสดงรายชื่อปัจจุบัน (Active)</option>
                  <option value="inactive">ไม่พบใน 3หมอแล้ว (Inactive)</option>
                  <option value="all">แสดงทั้งหมด (Active + Inactive)</option>
                </select>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
                aria-live="polite"
              >
                <span>
                  พบ {total.toLocaleString('th-TH')} รายการ
                  {isFetching && !isListPending ? ' · กำลังอัปเดต…' : ''}
                </span>
                <span>เลขบัตรฯ ในตารางถูกปกปิดบางส่วน — กด “ดูรายละเอียด” เพื่อดูข้อมูลเต็ม</span>
              </div>
            </div>

            {/* Results Area */}
            <div className="p-4 sm:p-6">
              {isListPending ? (
                <div role="status" className="space-y-2">
                  <span className="sr-only">กำลังโหลดรายชื่อประชากร…</span>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 rounded-lg" />
                  ))}
                </div>
              ) : (
                <>
                  {/* Mobile Card List (<768px) */}
                  <MobileCardList<PersonalListItem>
                    records={records}
                    getKey={(r) => r.personalId}
                    page={page}
                    totalPages={totalPages}
                    pageSize={pageSize}
                    total={total}
                    startIndex={startIndex}
                    onPageChange={handlePageChange}
                    renderCard={(r, idx) => (
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">
                              {[r.prefix, r.firstName, r.lastName].filter(Boolean).join(' ')}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {r.cidMasked || '—'} · #{idx + 1}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedPersonalId(r.personalId)}
                            className="gap-1 flex-shrink-0 h-10 sm:h-8"
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            <span>ดูรายละเอียด</span>
                          </Button>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">สังกัด:</span>{' '}
                          {formatUnitLabel(r.unitKey, r.unitName)}
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {r.tambon && (
                            <Badge variant="secondary">
                              {r.moo ? `หมู่ ${r.moo} ` : ''}ต.{r.tambon}
                            </Badge>
                          )}
                          {r.listStatus && (
                            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                              {r.listStatus}
                            </Badge>
                          )}
                          {!r.detailSynced && (
                            <Badge className="bg-amber-50 text-amber-700 hover:bg-amber-50">
                              รอดึงรายละเอียด
                            </Badge>
                          )}
                        </div>
                      </div>
                    )}
                  />

                  {/* Desktop Table (>=768px) */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">#</TableHead>
                          <TableHead>สังกัดหน่วยบริการ</TableHead>
                          <TableHead>เลขบัตรฯ</TableHead>
                          <TableHead>ชื่อ-นามสกุล</TableHead>
                          <TableHead>เพศ / ปีเกิด</TableHead>
                          <TableHead>หมู่ / ตำบล</TableHead>
                          <TableHead>ผู้สูงอายุ / อสค.</TableHead>
                          <TableHead>สถานะ</TableHead>
                          <TableHead className="text-right">รายละเอียด</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {records.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={9}
                              className="text-center py-10 text-muted-foreground"
                            >
                              ไม่พบข้อมูลประชากรตามเงื่อนไขที่เลือก
                            </TableCell>
                          </TableRow>
                        ) : (
                          records.map((r, i) => (
                            <TableRow key={r.personalId}>
                              <TableCell className="text-xs text-muted-foreground tabular-nums">
                                {startIndex + i + 1}
                              </TableCell>
                              <TableCell className="max-w-[220px]">
                                <div
                                  className="font-medium text-xs truncate"
                                  title={formatUnitLabel(r.unitKey, r.unitName)}
                                >
                                  {r.unitKey ? formatUnitName(r.unitName) : NO_UNIT_LABEL}
                                </div>
                                {r.unitKey && (
                                  <div className="text-[11px] font-mono text-muted-foreground">
                                    {r.unitKey}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {r.cidMasked || '—'}
                              </TableCell>
                              <TableCell className="font-medium">
                                {[r.prefix, r.firstName, r.lastName].filter(Boolean).join(' ')}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {r.sex || '—'}
                                {r.birthYearBe ? ` · ${r.birthYearBe}` : ''}
                              </TableCell>
                              <TableCell className="text-xs">
                                {r.moo ? `หมู่ ${r.moo} ` : ''}
                                {r.tambon || '—'}
                              </TableCell>
                              <TableCell className="text-xs">
                                <div className="flex flex-wrap gap-1">
                                  {r.elderlyGroup && (
                                    <Badge variant="secondary" className="text-[11px]">
                                      {r.elderlyGroup}
                                    </Badge>
                                  )}
                                  {r.oskStatus === 'เป็นสมาชิก' && (
                                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[11px]">
                                      อสค.
                                    </Badge>
                                  )}
                                  {r.diseaseCount > 0 && (
                                    <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[11px]">
                                      โรค {r.diseaseCount}
                                    </Badge>
                                  )}
                                  {!r.detailSynced && (
                                    <Badge className="bg-amber-50 text-amber-700 hover:bg-amber-50 text-[11px]">
                                      รอรายละเอียด
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                {r.listStatus ? (
                                  <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 text-[11px]">
                                    {r.listStatus}
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground/30">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSelectedPersonalId(r.personalId)}
                                  className="gap-1.5"
                                >
                                  <Eye className="size-3.5" aria-hidden="true" />
                                  <span>ดูรายละเอียด</span>
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>

                    {total > pageSize && (
                      <div className="flex items-center justify-between pt-4 border-t mt-4 text-xs text-muted-foreground">
                        <span>
                          แสดง {(startIndex + 1).toLocaleString('th-TH')}–
                          {Math.min(startIndex + pageSize, total).toLocaleString('th-TH')} จาก{' '}
                          {total.toLocaleString('th-TH')} ราย
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={page <= 1}
                            onClick={() => handlePageChange(page - 1)}
                            aria-label="หน้าก่อนหน้า"
                          >
                            <ChevronLeft className="size-4" aria-hidden="true" />
                          </Button>
                          <span className="font-mono font-medium text-foreground tabular-nums">
                            {page} / {totalPages}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={page >= totalPages}
                            onClick={() => handlePageChange(page + 1)}
                            aria-label="หน้าถัดไป"
                          >
                            <ChevronRight className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </TabsContent>

          <TabsContent value="analytics" className="p-4 sm:p-6 mt-0">
            <ChunkErrorBoundary>
              <Suspense
                fallback={
                  <div role="status" className="space-y-4">
                    <span className="sr-only">กำลังโหลดหน้าวิเคราะห์กลุ่มเปราะบาง…</span>
                    <Skeleton className="h-24 rounded-xl" />
                    <Skeleton className="h-64 rounded-xl" />
                  </div>
                }
              >
                <PersonalAnalyticsTab
                  enabled={activeTab === 'analytics'}
                  onDrillDown={handleDrillDownFromAnalytics}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </TabsContent>
        </Tabs>
      </div>

      <PersonalDetailModal
        personalId={selectedPersonalId}
        onClose={() => setSelectedPersonalId(null)}
      />
    </div>
  );
}
