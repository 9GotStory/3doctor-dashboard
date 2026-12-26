import {
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  PERSONAL_DISEASE_LABELS,
  PERSONAL_PAGE_SIZE,
  UNASSIGNED_HOSPCODE_FILTER,
} from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Eye, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card-skeleton';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { keepWords } from '@/features/overview/format';
import { BUTTON } from '@/features/report/list-parts';
import { ApiError } from '@/lib/api';
import { formatUnitName } from '@/lib/unit';
import type { PersonalListItem, PersonalSummaryResponse } from '@/types/api';
import { describeResult } from './filters';
import { PersonalDetailModal } from './personal-detail-modal';
import { personalListQueryOptions } from './queries';
import { hasFilters, type PersonalFilters, type PersonalUrlFilters } from './view';

const NO_UNIT_LABEL = 'ยังระบุหน่วยบริการไม่ได้';

function formatUnitLabel(unitKey: string, unitName: string): string {
  return unitKey ? `${formatUnitName(unitName)} (${unitKey})` : NO_UNIT_LABEL;
}

/** The people of the registry that the filters leave, fifty at a time. */
export function PersonalListTab({
  filters,
  summary,
  onChange,
  onPageChange,
  onClear,
}: {
  filters: PersonalFilters;
  summary: PersonalSummaryResponse | undefined;
  onChange: (change: Partial<PersonalUrlFilters>) => void;
  onPageChange: (page: number) => void;
  onClear: () => void;
}) {
  const [selectedPersonalId, setSelectedPersonalId] = useState<string | null>(null);
  const { data, isPending, isFetching, error, refetch } = useQuery(
    personalListQueryOptions(filters),
  );
  const unitOptions = summary?.hospcodes ?? [];
  // A link can hold a code that no service unit has. The list follows it, so the control names it
  const isUnknownCode =
    summary !== undefined &&
    filters.hospcode !== '' &&
    filters.hospcode !== UNASSIGNED_HOSPCODE_FILTER &&
    !unitOptions.some((u) => u.hospcode === filters.hospcode);
  const records = data?.records ?? [];
  const total = data?.total ?? 0;
  const page = data?.page ?? 1;
  const totalPages = data?.pages ?? 0;
  const pageSize = data?.pageSize ?? PERSONAL_PAGE_SIZE;
  const startIndex = (page - 1) * pageSize;
  function updateFilter<K extends keyof PersonalUrlFilters>(key: K, value: PersonalUrlFilters[K]) {
    onChange({ [key]: value });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-kram-rule bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-kram-rule px-4 py-3 sm:px-6">
        <p aria-live="polite" className="max-w-[90ch] text-base font-semibold">
          {data && keepWords(describeResult(total, filters, unitOptions))}
          {isPending && 'กำลังโหลดรายชื่อ…'}
          {isFetching && !isPending && (
            <span className="font-normal text-kram-soft"> กำลังโหลดข้อมูล…</span>
          )}
        </p>
        {(hasFilters(filters) || filters.search !== '') && (
          <button type="button" onClick={onClear} className={BUTTON}>
            <RotateCcw className="size-4" aria-hidden="true" />
            ล้างตัวกรอง
          </button>
        )}
      </div>
      <div className="space-y-3 border-b border-kram-rule bg-kram-ground/60 p-4 sm:px-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <select
            name="hospcode"
            aria-label="กรองตามสังกัดหน่วยบริการ"
            value={filters.hospcode}
            onChange={(e) => updateFilter('hospcode', e.target.value)}
            className="h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">ทุกสังกัดหน่วยบริการ</option>
            {isUnknownCode && <option value={filters.hospcode}>รหัส {filters.hospcode}</option>}
            {unitOptions.map((h) => (
              <option key={h.hospcode} value={h.hospcode}>
                {formatUnitLabel(h.hospcode, h.unitName)} ({h.count.toLocaleString('th-TH')})
              </option>
            ))}
            <option value={UNASSIGNED_HOSPCODE_FILTER}>
              {NO_UNIT_LABEL} ({(summary?.unassignedHospcodeCount ?? 0).toLocaleString('th-TH')})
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
            <option value={HOMEBOUND_OR_BEDRIDDEN_FILTER}>ติดบ้านหรือติดเตียง</option>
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
            onChange={(e) =>
              updateFilter('doctorGap', e.target.value as PersonalUrlFilters['doctorGap'])
            }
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
        <p className="text-sm text-kram-soft">
          {keepWords(
            'เลขประจำตัวประชาชนในตารางปิดบังไว้บางส่วน กด “ดูรายละเอียด” เพื่อดูเลขเต็ม ซึ่งระบบจะบันทึกการเปิดดูทุกครั้ง',
          )}
        </p>
      </div>

      <div className="p-4 sm:p-6">
        {error && !data ? (
          <div role="alert" className="py-6 text-center">
            {error instanceof ApiError && error.status === 400 ? (
              <p>{keepWords('ลิงก์นี้มีตัวกรองที่ระบบไม่รู้จัก กรุณากด “ล้างตัวกรอง” แล้วเลือกใหม่')}</p>
            ) : (
              <p>{error.message || 'โหลดรายชื่อไม่สำเร็จ'}</p>
            )}
            <button type="button" onClick={() => void refetch()} className={`mt-3 ${BUTTON}`}>
              ลองใหม่
            </button>
          </div>
        ) : isPending ? (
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
              onPageChange={onPageChange}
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
                      <TableCell colSpan={9} className="text-center py-10 text-muted-foreground">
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
                      onClick={() => onPageChange(page - 1)}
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
                      onClick={() => onPageChange(page + 1)}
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
      <PersonalDetailModal
        personalId={selectedPersonalId}
        onClose={() => setSelectedPersonalId(null)}
      />
    </div>
  );
}
