import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckSquare, Edit2, Loader2, MapPin, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api } from '@/lib/api';
import { formatUnitName } from '@/lib/unit';
import type { AdminVillageItem } from '@/types/api';
import { AdminModal } from './admin-modal';
import { adminAreasQueryOptions, invalidateAdminQueries } from './queries';

const UNSELECTED_UNIT_SENTINEL = '__UNSELECTED__' as const;
const CLEAR_UNIT_SENTINEL = '__CLEAR__' as const;

export function AdminAreasTab() {
  const qc = useQueryClient();
  const summaryGridId = useId();
  const { data, isPending, isError, refetch } = useQuery(adminAreasQueryOptions);

  const [search, setSearch] = useState('');
  const [tambonFilter, setTambonFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [showSummaries, setShowSummaries] = useState(true);

  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [bulkTargetUnit, setBulkTargetUnit] = useState<string>(UNSELECTED_UNIT_SENTINEL);
  const [confirmClearBulk, setConfirmClearBulk] = useState(false);

  const [editingVillage, setEditingVillage] = useState<AdminVillageItem | null>(null);
  const [formUnitCode, setFormUnitCode] = useState('');
  const [formPrimary, setFormPrimary] = useState(false);
  const [formHouseholds, setFormHouseholds] = useState('0');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);

  const subdistricts = data?.subdistricts ?? [];
  const activeUnits = useMemo(() => (data?.units ?? []).filter((u) => u.active), [data?.units]);
  const activeUnitSummaries = useMemo(
    () => (data?.unitSummaries ?? []).filter((s) => s.active),
    [data?.unitSummaries],
  );

  const filteredVillages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.villages ?? []).filter((v) => {
      if (tambonFilter && v.tambon !== tambonFilter) return false;
      if (unitFilter === '__UNASSIGNED__' && v.unitCode !== '') return false;
      if (unitFilter && unitFilter !== '__UNASSIGNED__' && v.unitCode !== unitFilter) return false;
      if (!q) return true;
      return (
        v.nameTh.toLowerCase().includes(q) ||
        v.tambon.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        v.villageCode8digit.toLowerCase().includes(q) ||
        String(v.villageNo) === q ||
        v.unitName.toLowerCase().includes(q)
      );
    });
  }, [data?.villages, search, tambonFilter, unitFilter]);

  const updateVillageMutation = useMutation({
    mutationFn: async () => {
      if (!editingVillage) throw new Error('ไม่พบหมู่บ้านที่ต้องการแก้ไข');
      const parsedHouseholds = Number.parseInt(formHouseholds || '0', 10);
      return api.updateAdminVillage(editingVillage.code, {
        unitCode: formUnitCode,
        isPrimaryLocation: formPrimary,
        households:
          Number.isFinite(parsedHouseholds) && parsedHouseholds >= 0 ? parsedHouseholds : 0,
        notes: formNotes,
        active: formActive,
      });
    },
    onSuccess: async () => {
      await invalidateAdminQueries(qc);
      toast.success('บันทึกข้อมูลพื้นที่หมู่บ้านเรียบร้อย');
      setEditingVillage(null);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'บันทึกข้อมูลหมู่บ้านไม่สำเร็จ');
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: (targetUnitCode: string) =>
      api.bulkAssignAdminVillages({
        villageCodes: selectedCodes,
        unitCode: targetUnitCode,
      }),
    onSuccess: async (res) => {
      await invalidateAdminQueries(qc);
      toast.success(`อัปเดตหน่วยบริการรับผิดชอบ ${res.updatedCount} หมู่บ้านเรียบร้อย`);
      setSelectedCodes([]);
      setBulkTargetUnit(UNSELECTED_UNIT_SENTINEL);
      setConfirmClearBulk(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'ย้ายหน่วยบริการไม่สำเร็จ');
    },
  });

  function handleBulkSubmit() {
    if (bulkTargetUnit === UNSELECTED_UNIT_SENTINEL) return;
    if (bulkTargetUnit === CLEAR_UNIT_SENTINEL) {
      if (!confirmClearBulk) {
        setConfirmClearBulk(true);
        return;
      }
      bulkAssignMutation.mutate('');
      return;
    }
    bulkAssignMutation.mutate(bulkTargetUnit);
  }

  function openEditModal(v: AdminVillageItem) {
    setEditingVillage(v);
    setFormUnitCode(v.unitCode);
    setFormPrimary(v.isPrimaryLocation);
    setFormHouseholds(String(v.households));
    setFormNotes(v.notes);
    setFormActive(v.active);
  }

  function toggleSelect(code: string) {
    setConfirmClearBulk(false);
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  function toggleSelectAllFiltered() {
    setConfirmClearBulk(false);
    const filteredIds = filteredVillages.map((v) => v.code);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selectedCodes.includes(id));
    if (allSelected) {
      setSelectedCodes((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedCodes((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  }

  const allFilteredSelected =
    filteredVillages.length > 0 && filteredVillages.every((v) => selectedCodes.includes(v.code));

  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
            <MapPin className="size-4 text-primary" aria-hidden="true" />
            <span>
              สรุปเขตพื้นที่รับผิดชอบรายหน่วยบริการ (
              <span className="tabular-nums">{activeUnitSummaries.length}</span> หน่วย)
            </span>
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={showSummaries}
            aria-controls={summaryGridId}
            onClick={() => setShowSummaries((s) => !s)}
            className="text-xs h-10 sm:h-8"
          >
            {showSummaries ? 'ซ่อนสรุป' : 'แสดงสรุป'}
          </Button>
        </div>

        {showSummaries && activeUnitSummaries.length > 0 && (
          <div
            id={summaryGridId}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
          >
            {activeUnitSummaries.map((s) => {
              const pressed = unitFilter === s.unitCode;
              return (
                <button
                  key={s.unitCode}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setUnitFilter((curr) => (curr === s.unitCode ? '' : s.unitCode))}
                  className={`text-left rounded-xl border p-3 transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    pressed ? 'border-primary bg-accent/40 ring-1 ring-primary' : 'bg-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold leading-snug truncate">
                      {formatUnitName(s.unitName)}
                    </p>
                    <Badge variant="secondary" className="tabular-nums flex-shrink-0">
                      {s.villageCount} หมู่
                    </Badge>
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground mt-0.5">
                    {s.hospcode9 || s.unitCode}
                  </p>
                  <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                    {s.villageSummary.length === 0 ? (
                      <span>ยังไม่ผูกหมู่บ้านรับผิดชอบ</span>
                    ) : (
                      s.villageSummary.map((item) => (
                        <p key={item.tambon} className="truncate">
                          ต.{item.tambon}: หมู่ {item.villageNos.join(', ')}
                        </p>
                      ))
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:flex gap-2 items-center">
        <div className="relative col-span-2 sm:flex-1 sm:max-w-xs">
          <Search
            className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อหมู่บ้าน, รหัส 8 หลัก, หมู่ที่…"
            aria-label="ค้นหาหมู่บ้าน"
            className="pl-9 h-10 sm:h-9"
          />
        </div>
        <select
          aria-label="กรองหมู่บ้านตามตำบล"
          value={tambonFilter}
          onChange={(e) => setTambonFilter(e.target.value)}
          className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">ทุกตำบล (8 ตำบล)</option>
          {subdistricts.map((sd) => (
            <option key={sd.code} value={sd.nameTh}>
              ต.{sd.nameTh}
            </option>
          ))}
        </select>
        <select
          aria-label="กรองหมู่บ้านตามหน่วยบริการ"
          value={unitFilter}
          onChange={(e) => setUnitFilter(e.target.value)}
          className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">ทุกหน่วยบริการ</option>
          <option value="__UNASSIGNED__">ยังไม่ระบุหน่วยบริการ</option>
          {activeUnits.map((u) => (
            <option key={u.code} value={u.code}>
              {formatUnitName(u.name)}
            </option>
          ))}
        </select>
      </div>

      {selectedCodes.length > 0 && (
        <div className="space-y-2 rounded-xl border border-primary/30 bg-accent/40 px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckSquare className="size-4 text-primary" aria-hidden="true" />
              <span>
                เลือกแล้ว <span className="tabular-nums">{selectedCodes.length}</span> หมู่บ้าน
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="เลือกหน่วยบริการปลายทางสำหรับย้ายหมู่บ้าน"
                value={bulkTargetUnit}
                onChange={(e) => {
                  setBulkTargetUnit(e.target.value);
                  setConfirmClearBulk(false);
                }}
                className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value={UNSELECTED_UNIT_SENTINEL} disabled>
                  — เลือกหน่วยบริการปลายทาง —
                </option>
                {activeUnits.map((u) => (
                  <option key={u.code} value={u.code}>
                    {formatUnitName(u.name)}
                  </option>
                ))}
                <option value={CLEAR_UNIT_SENTINEL}>ล้างหน่วยบริการ (ยกเลิกการผูก)</option>
              </select>
              <Button
                type="button"
                variant={confirmClearBulk ? 'destructive' : 'default'}
                disabled={
                  bulkAssignMutation.isPending || bulkTargetUnit === UNSELECTED_UNIT_SENTINEL
                }
                onClick={handleBulkSubmit}
                className="gap-1.5 h-10 sm:h-9"
              >
                {bulkAssignMutation.isPending && (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {confirmClearBulk
                    ? `ยืนยันล้างหน่วยบริการ (${selectedCodes.length} หมู่)`
                    : 'กำหนดหน่วยบริการพร้อมกัน'}
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSelectedCodes([]);
                  setBulkTargetUnit(UNSELECTED_UNIT_SENTINEL);
                  setConfirmClearBulk(false);
                }}
                className="h-10 sm:h-9"
              >
                ล้างการเลือก
              </Button>
            </div>
          </div>
          {confirmClearBulk && (
            <p role="alert" className="text-xs text-red-700">
              คำเตือน: การล้างหน่วยบริการจะยกเลิกการผูกทั้ง {selectedCodes.length}{' '}
              หมู่บ้านและอัปเดตสิทธิ์การมองเห็นทันที กรุณากดยืนยันอีกครั้งเพื่อดำเนินการ
            </p>
          )}
        </div>
      )}

      {isPending ? (
        <div role="status" className="py-12 text-center text-sm text-muted-foreground">
          กำลังโหลดข้อมูลพื้นที่ 85 หมู่บ้าน…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
            <span>โหลดข้อมูลพื้นที่อำเภอสองไม่สำเร็จ</span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            className="gap-1.5 h-10 sm:h-9"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>ลองใหม่</span>
          </Button>
        </div>
      ) : filteredVillages.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground border rounded-xl bg-muted/20">
          ไม่พบข้อมูลหมู่บ้านตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          <div className="hidden md:block rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="เลือกหมู่บ้านทั้งหมดที่แสดงอยู่"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      className="size-4 rounded border-input"
                    />
                  </TableHead>
                  <TableHead>ตำบล</TableHead>
                  <TableHead className="text-right">หมู่ที่</TableHead>
                  <TableHead>ชื่อหมู่บ้าน</TableHead>
                  <TableHead>รหัส 8 หลัก</TableHead>
                  <TableHead>หน่วยบริการรับผิดชอบ</TableHead>
                  <TableHead className="text-right">หลังคาเรือน</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVillages.map((v) => (
                  <TableRow key={v.code}>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`เลือกบ้าน${v.nameTh} หมู่ ${v.villageNo}`}
                        checked={selectedCodes.includes(v.code)}
                        onChange={() => toggleSelect(v.code)}
                        className="size-4 rounded border-input"
                      />
                    </TableCell>
                    <TableCell className="text-sm">{v.tambon}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{v.villageNo}</TableCell>
                    <TableCell className="font-medium text-sm">
                      <span>{v.nameTh}</span>
                      {v.isPrimaryLocation && (
                        <Badge variant="outline" className="ml-2 text-[10px]">
                          ที่ตั้งหน่วย
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {v.villageCode8digit || v.code}
                    </TableCell>
                    <TableCell className="text-sm">
                      {v.unitName ? (
                        <Badge variant="secondary" className="font-normal">
                          {formatUnitName(v.unitName)}
                        </Badge>
                      ) : (
                        <span className="text-amber-700 text-xs">ยังไม่ระบุหน่วย</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                      {v.households > 0 ? v.households.toLocaleString('th-TH') : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(v)}
                        aria-label={`แก้ไขหมู่บ้าน ${v.nameTh} หมู่ ${v.villageNo}`}
                        className="gap-1 h-9"
                      >
                        <Edit2 className="size-3.5" aria-hidden="true" />
                        <span>แก้ไข</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <MobileCardList
            records={filteredVillages}
            getKey={(v) => v.code}
            page={1}
            totalPages={1}
            pageSize={Math.max(filteredVillages.length, 1)}
            total={filteredVillages.length}
            startIndex={0}
            onPageChange={() => {}}
            renderCard={(v) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(v.code)}
                      onChange={() => toggleSelect(v.code)}
                      className="size-4 mt-0.5 rounded border-input"
                    />
                    <span className="min-w-0">
                      <span className="font-semibold text-sm block">
                        หมู่ {v.villageNo} {v.nameTh}
                        {v.isPrimaryLocation && (
                          <Badge variant="outline" className="ml-1.5 text-[10px]">
                            ที่ตั้งหน่วย
                          </Badge>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground block">
                        ต.{v.tambon} • {v.villageCode8digit || v.code}
                        {v.households > 0
                          ? ` • ${v.households.toLocaleString('th-TH')} หลังคาเรือน`
                          : ''}
                      </span>
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(v)}
                    aria-label={`แก้ไขหมู่บ้าน ${v.nameTh} หมู่ ${v.villageNo}`}
                    className="h-10 sm:h-9"
                  >
                    แก้ไข
                  </Button>
                </div>
                <div className="text-xs">
                  {v.unitName ? (
                    <Badge variant="secondary" className="font-normal max-w-full truncate">
                      {formatUnitName(v.unitName)}
                    </Badge>
                  ) : (
                    <span className="text-amber-700">ยังไม่ระบุหน่วยบริการ</span>
                  )}
                </div>
              </div>
            )}
          />
        </>
      )}

      <AdminModal
        open={editingVillage !== null}
        title={
          editingVillage
            ? `แก้ไขพื้นที่: หมู่ ${editingVillage.villageNo} ${editingVillage.nameTh} (ต.${editingVillage.tambon})`
            : 'แก้ไขข้อมูลหมู่บ้าน'
        }
        description="การเปลี่ยนหน่วยบริการรับผิดชอบจะอัปเดตสิทธิ์การมองเห็นของหน่วยบริการและ ELDERLY_WAIT ทันที"
        onClose={() => setEditingVillage(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateVillageMutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="admin-village-unit">หน่วยบริการรับผิดชอบ</Label>
            <select
              id="admin-village-unit"
              name="unitCode"
              value={formUnitCode}
              onChange={(e) => setFormUnitCode(e.target.value)}
              className="w-full h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">— ยังไม่ระบุหน่วยบริการ —</option>
              {activeUnits.map((u) => (
                <option key={u.code} value={u.code}>
                  {formatUnitName(u.name)} ({u.hospcode9 || u.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="admin-village-households">จำนวนหลังคาเรือน (ถ้ามี)</Label>
              <Input
                id="admin-village-households"
                name="households"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                value={formHouseholds}
                onChange={(e) => setFormHouseholds(e.target.value)}
                className="h-10 sm:h-9 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-village-notes">หมายเหตุพื้นที่</Label>
              <Input
                id="admin-village-notes"
                name="notes"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="เช่น เขตเทศบาล / พื้นที่สูง"
                className="h-10 sm:h-9"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer min-h-10">
              <input
                type="checkbox"
                checked={formPrimary}
                onChange={(e) => setFormPrimary(e.target.checked)}
                className="size-4 rounded border-input"
              />
              <span>เป็นที่ตั้งของหน่วยบริการ (Primary Location)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer min-h-10">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="size-4 rounded border-input"
              />
              <span>เปิดใช้งานหมู่บ้านนี้</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingVillage(null)}
              className="h-10 sm:h-9"
            >
              ยกเลิก
            </Button>
            <Button
              type="submit"
              disabled={updateVillageMutation.isPending}
              className="gap-1.5 h-10 sm:h-9"
            >
              {updateVillageMutation.isPending && (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span>{updateVillageMutation.isPending ? 'กำลังบันทึก…' : 'บันทึก'}</span>
            </Button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
