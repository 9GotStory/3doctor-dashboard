import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, AlertTriangle, Edit2, Loader2, Plus, RefreshCw, Search } from 'lucide-react';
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
import type { AdminUnitItem } from '@/types/api';
import { AdminModal } from './admin-modal';
import { adminUnitsQueryOptions, invalidateAdminQueries } from './queries';

export function AdminUnitsTab() {
  const qc = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery(adminUnitsQueryOptions);

  const [search, setSearch] = useState('');
  const [tambonFilter, setTambonFilter] = useState('');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingUnit, setEditingUnit] = useState<AdminUnitItem | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSubdistrictCode, setFormSubdistrictCode] = useState('');
  const [formHospcode9, setFormHospcode9] = useState('');
  const [formLegacy5, setFormLegacy5] = useState('');
  const [formServiceType, setFormServiceType] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);

  const subdistricts = data?.subdistricts ?? [];
  const unmappedHospcodes = data?.unmappedHospcodes ?? [];

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.units ?? []).filter((u) => {
      if (tambonFilter && u.tambon !== tambonFilter) return false;
      if (!q) return true;
      return (
        u.code.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.hospcode9.toLowerCase().includes(q) ||
        u.tambon.toLowerCase().includes(q) ||
        u.serviceType.toLowerCase().includes(q)
      );
    });
  }, [data?.units, search, tambonFilter]);

  const saveMutation = useMutation({
    mutationFn: async (mode: 'create' | 'edit') => {
      if (mode === 'create') {
        await api.createAdminUnit({
          code: formCode,
          name: formName,
          subdistrictCode: formSubdistrictCode,
          hospcode9: formHospcode9,
          legacy5digitCode: formLegacy5,
          serviceType: formServiceType,
          notes: formNotes,
          active: formActive,
        });
        return { mode };
      }
      if (!editingUnit) throw new Error('ไม่พบหน่วยบริการที่ต้องการแก้ไข');
      await api.updateAdminUnit(editingUnit.code, {
        name: formName,
        subdistrictCode: formSubdistrictCode || undefined,
        hospcode9: formHospcode9,
        legacy5digitCode: formLegacy5,
        serviceType: formServiceType,
        notes: formNotes,
        active: formActive,
      });
      return { mode };
    },
    onSuccess: async ({ mode }) => {
      await invalidateAdminQueries(qc);
      toast.success(mode === 'create' ? 'เพิ่มหน่วยบริการเรียบร้อย' : 'บันทึกข้อมูลหน่วยบริการเรียบร้อย');
      setModalMode(null);
      setEditingUnit(null);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'บันทึกข้อมูลหน่วยบริการไม่สำเร็จ');
    },
  });

  function openCreateModal(prefillHospcode9 = '') {
    setEditingUnit(null);
    setFormCode('');
    setFormName('');
    setFormSubdistrictCode(subdistricts[0]?.code ?? '');
    setFormHospcode9(prefillHospcode9);
    setFormLegacy5('');
    setFormServiceType('ศูนย์บริการสาธารณสุข อปท.');
    setFormNotes('');
    setFormActive(true);
    setModalMode('create');
  }

  function openEditModal(u: AdminUnitItem) {
    setEditingUnit(u);
    setFormCode(u.code);
    setFormName(u.name);
    const matchedSd =
      u.subdistrictCode || subdistricts.find((s) => s.nameTh === u.tambon)?.code || '';
    setFormSubdistrictCode(matchedSd);
    setFormHospcode9(u.hospcode9);
    setFormLegacy5(u.legacy5digitCode);
    setFormServiceType(u.serviceType);
    setFormNotes(u.notes);
    setFormActive(u.active);
    setModalMode('edit');
  }

  return (
    <div className="space-y-4">
      {unmappedHospcodes.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="size-4 text-amber-700 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-2 min-w-0">
              <p className="font-semibold">
                พบรหัส 9 หลัก (hospcode) ในทะเบียนประชากรที่ยังไม่ถูกจับคู่กับหน่วยบริการ (
                <span className="tabular-nums">{unmappedHospcodes.length}</span> รหัส)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {unmappedHospcodes.map((item) => (
                  <button
                    key={item.hospcode}
                    type="button"
                    onClick={() => openCreateModal(item.hospcode)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-2 sm:py-1 text-xs font-mono text-amber-900 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title="คลิกเพื่อเพิ่มหน่วยบริการใหม่ด้วยรหัส 9 หลักนี้"
                  >
                    <span>{item.hospcode}</span>
                    <span className="text-amber-800 tabular-nums">
                      ({item.citizenCount.toLocaleString('th-TH')} คน)
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 sm:flex sm:flex-1 gap-2">
          <div className="relative col-span-2 sm:flex-1 sm:max-w-xs">
            <Search
              className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อหน่วย, รหัส 5/9 หลัก…"
              aria-label="ค้นหาหน่วยบริการ"
              className="pl-9 h-10 sm:h-9"
            />
          </div>
          <select
            aria-label="กรองตามตำบล"
            value={tambonFilter}
            onChange={(e) => setTambonFilter(e.target.value)}
            className="col-span-2 sm:col-span-1 h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">ทุกตำบล</option>
            {subdistricts.map((sd) => (
              <option key={sd.code} value={sd.nameTh}>
                ต.{sd.nameTh}
              </option>
            ))}
          </select>
        </div>

        <Button type="button" onClick={() => openCreateModal()} className="gap-1.5 h-10 sm:h-9">
          <Plus className="size-4" aria-hidden="true" />
          <span>เพิ่มหน่วยบริการ</span>
        </Button>
      </div>

      {isPending ? (
        <div role="status" className="py-12 text-center text-sm text-muted-foreground">
          กำลังโหลดหน่วยบริการ…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
            <span>โหลดรายชื่อหน่วยบริการไม่สำเร็จ</span>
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
      ) : filteredUnits.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground border rounded-xl bg-muted/20">
          ไม่พบหน่วยบริการตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          <div className="hidden md:block rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>รหัส</TableHead>
                  <TableHead>รหัส 9 หลัก (3หมอ)</TableHead>
                  <TableHead>ชื่อหน่วยบริการ</TableHead>
                  <TableHead>ประเภท</TableHead>
                  <TableHead>ตำบลที่ตั้ง</TableHead>
                  <TableHead className="text-right">หมู่รับผิดชอบ</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUnits.map((u) => (
                  <TableRow key={u.code}>
                    <TableCell className="font-mono text-xs">{u.code}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {u.hospcode9 || <span className="text-amber-700">ยังไม่ระบุ</span>}
                    </TableCell>
                    <TableCell className="font-medium text-sm">{formatUnitName(u.name)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {u.serviceType || '—'}
                    </TableCell>
                    <TableCell className="text-sm">{u.tambon}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">
                      {u.villageCount.toLocaleString('th-TH')}
                    </TableCell>
                    <TableCell>
                      {u.active ? (
                        <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                          เปิดใช้งาน
                        </Badge>
                      ) : (
                        <Badge variant="secondary">ปิดใช้งาน</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(u)}
                        aria-label={`แก้ไขหน่วยบริการ ${formatUnitName(u.name)}`}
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
            records={filteredUnits}
            getKey={(u) => u.code}
            page={1}
            totalPages={1}
            pageSize={Math.max(filteredUnits.length, 1)}
            total={filteredUnits.length}
            startIndex={0}
            onPageChange={() => {}}
            renderCard={(u) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm">{formatUnitName(u.name)}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      รหัส {u.code} • 9 หลัก: {u.hospcode9 || 'ยังไม่ระบุ'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(u)}
                    aria-label={`แก้ไขหน่วยบริการ ${formatUnitName(u.name)}`}
                    className="h-10 sm:h-9"
                  >
                    แก้ไข
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {u.active ? (
                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                      เปิดใช้งาน
                    </Badge>
                  ) : (
                    <Badge variant="secondary">ปิดใช้งาน</Badge>
                  )}
                  <span>ต.{u.tambon}</span>
                  <span>•</span>
                  <span className="tabular-nums">{u.villageCount} หมู่บ้าน</span>
                  {u.serviceType && (
                    <>
                      <span>•</span>
                      <span>{u.serviceType}</span>
                    </>
                  )}
                </div>
              </div>
            )}
          />
        </>
      )}

      <AdminModal
        open={modalMode !== null}
        title={modalMode === 'create' ? 'เพิ่มหน่วยบริการใหม่' : `แก้ไขหน่วยบริการ (${formCode})`}
        description="รหัส 9 หลัก (hospcode9) ใช้ระบุหน่วยบริการในทะเบียนประชากร 3หมอ เมื่อหมู่บ้านของบุคคลยังไม่มีหน่วยบริการ"
        onClose={() => setModalMode(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (modalMode) saveMutation.mutate(modalMode);
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-code">รหัสหน่วยบริการ (PK)</Label>
              <Input
                id="admin-unit-code"
                name="code"
                required
                autoComplete="off"
                spellCheck={false}
                disabled={modalMode === 'edit'}
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="เช่น 6415"
                className="h-10 sm:h-9 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-hosp9">รหัส 9 หลักใหม่ (hospcode9)</Label>
              <Input
                id="admin-unit-hosp9"
                name="hospcode9"
                maxLength={9}
                autoComplete="off"
                spellCheck={false}
                value={formHospcode9}
                onChange={(e) => setFormHospcode9(e.target.value.toUpperCase())}
                placeholder="เช่น GA0006415"
                className="h-10 sm:h-9 font-mono uppercase"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-unit-name">ชื่อหน่วยบริการ (ภาษาไทยเต็ม)</Label>
            <Input
              id="admin-unit-name"
              name="name"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="เช่น โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน"
              className="h-10 sm:h-9"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-subdistrict">ตำบลที่ตั้ง (8 ตำบลมาตรฐาน)</Label>
              <select
                id="admin-unit-subdistrict"
                name="subdistrictCode"
                required
                value={formSubdistrictCode}
                onChange={(e) => setFormSubdistrictCode(e.target.value)}
                className="w-full h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">— เลือกตำบล —</option>
                {subdistricts.map((sd) => (
                  <option key={sd.code} value={sd.code}>
                    {sd.nameTh} ({sd.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-type">ประเภทหน่วยบริการ</Label>
              <Input
                id="admin-unit-type"
                name="serviceType"
                value={formServiceType}
                onChange={(e) => setFormServiceType(e.target.value)}
                placeholder="เช่น ศูนย์บริการสาธารณสุข อปท."
                className="h-10 sm:h-9"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-legacy5">รหัส 5 หลักเดิม (พร้อมเลข 0 นำหน้า)</Label>
              <Input
                id="admin-unit-legacy5"
                name="legacy5digitCode"
                maxLength={10}
                autoComplete="off"
                spellCheck={false}
                value={formLegacy5}
                onChange={(e) => setFormLegacy5(e.target.value)}
                placeholder="เช่น 06415"
                className="h-10 sm:h-9 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-unit-notes">หมายเหตุ</Label>
              <Input
                id="admin-unit-notes"
                name="notes"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="เช่น ถ่ายโอน อบจ.แพร่"
                className="h-10 sm:h-9"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer min-h-10">
            <input
              type="checkbox"
              checked={formActive}
              onChange={(e) => setFormActive(e.target.checked)}
              className="size-4 rounded border-input"
            />
            <span>เปิดใช้งานหน่วยบริการนี้</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalMode(null)}
              className="h-10 sm:h-9"
            >
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saveMutation.isPending} className="gap-1.5 h-10 sm:h-9">
              {saveMutation.isPending && (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span>{saveMutation.isPending ? 'กำลังบันทึก…' : 'บันทึก'}</span>
            </Button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
