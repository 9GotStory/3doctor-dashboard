import { useMemo, useState } from 'react';
import { isDistrictRole, parseUnitCodes, ROLES, type Role } from '@shared/index';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Edit2, Loader2, Plus, RefreshCw, Search, ShieldAlert } from 'lucide-react';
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
import { useAuth } from '@/hooks/use-auth';
import { api } from '@/lib/api';
import { formatUnitName } from '@/lib/unit';
import type { AdminUserItem } from '@/types/api';
import { AdminModal } from './admin-modal';
import { adminAreasQueryOptions, adminUsersQueryOptions, invalidateAdminQueries } from './queries';

const ROLE_META: Record<Role, { label: string; className: string }> = {
  SUPER_ADMIN: {
    label: 'Super Admin',
    className: 'bg-violet-100 text-violet-700 hover:bg-violet-100',
  },
  ADMIN: {
    label: 'Admin',
    className: 'bg-indigo-100 text-indigo-700 hover:bg-indigo-100',
  },
  UNIT_ADMIN: {
    label: 'หัวหน้า',
    className: 'bg-blue-100 text-blue-700 hover:bg-blue-100',
  },
  STAFF: {
    label: 'เจ้าหน้าที่',
    className: 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100',
  },
};

export function AdminUsersTab() {
  const qc = useQueryClient();
  const { data: currentUser } = useAuth();
  const { data: usersData, isPending, isError, refetch } = useQuery(adminUsersQueryOptions);
  const { data: areasData } = useQuery(adminAreasQueryOptions);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState<Role>(ROLES.STAFF);
  const [formUnitCodes, setFormUnitCodes] = useState<string[]>([]);
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);

  const allUnits = useMemo(() => areasData?.units ?? [], [areasData?.units]);
  const selectableUnits = useMemo(() => {
    const selectedSet = new Set(formUnitCodes);
    return allUnits.filter((u) => u.active || selectedSet.has(u.code));
  }, [allUnits, formUnitCodes]);

  const activeUnitCodeSet = useMemo(
    () => new Set(allUnits.filter((u) => u.active).map((u) => u.code)),
    [allUnits],
  );

  const summaryByUnit = useMemo(() => {
    const map = new Map<string, { villageCount: number; tambons: string[] }>();
    for (const s of areasData?.unitSummaries ?? []) {
      map.set(s.unitCode, { villageCount: s.villageCount, tambons: s.tambons });
    }
    return map;
  }, [areasData?.unitSummaries]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (usersData?.users ?? []).filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.notes.toLowerCase().includes(q) ||
        u.tambon.toLowerCase().includes(q) ||
        u.unitNames.some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [usersData?.users, search, roleFilter, statusFilter]);

  const saveMutation = useMutation({
    mutationFn: async (mode: 'create' | 'edit') => {
      const unitCodes = isDistrictRole({ role: formRole }) ? [] : formUnitCodes;
      if (mode === 'create') {
        await api.createAdminUser({
          email: formEmail,
          role: formRole,
          unitCodes,
          notes: formNotes,
          active: formActive,
        });
        return { mode };
      }
      if (!editingUser) throw new Error('ไม่พบผู้ใช้งานที่ต้องการแก้ไข');
      // When deactivating a user whose assigned unit was disabled, omit unitCodes so deactivation is never blocked
      const hasInactiveSelection = unitCodes.some((c) => !activeUnitCodeSet.has(c));
      await api.updateAdminUser(editingUser.email, {
        role: formRole,
        ...(!formActive && hasInactiveSelection ? {} : { unitCodes }),
        notes: formNotes,
        active: formActive,
      });
      return { mode };
    },
    onSuccess: async ({ mode }) => {
      await invalidateAdminQueries(qc);
      toast.success(mode === 'create' ? 'เพิ่มผู้ใช้งานเรียบร้อย' : 'บันทึกข้อมูลผู้ใช้งานเรียบร้อย');
      setModalMode(null);
      setEditingUser(null);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'บันทึกข้อมูลผู้ใช้งานไม่สำเร็จ');
    },
  });

  function openCreateModal() {
    setEditingUser(null);
    setFormEmail('');
    setFormRole(ROLES.STAFF);
    setFormUnitCodes([]);
    setFormNotes('');
    setFormActive(true);
    setModalMode('create');
  }

  function openEditModal(u: AdminUserItem) {
    setEditingUser(u);
    setFormEmail(u.email);
    setFormRole(u.role);
    setFormUnitCodes(parseUnitCodes(u.unitCode));
    setFormNotes(u.notes);
    setFormActive(u.active);
    setModalMode('edit');
  }

  function toggleUnitCode(code: string) {
    setFormUnitCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  const isEditingSelf =
    modalMode === 'edit' &&
    editingUser !== null &&
    currentUser?.email !== undefined &&
    editingUser.email.toLowerCase() === currentUser.email.toLowerCase();

  const selectedCoveragePreview = useMemo(() => {
    const tambons = new Set<string>();
    let villages = 0;
    for (const code of formUnitCodes) {
      if (!activeUnitCodeSet.has(code)) continue;
      const summary = summaryByUnit.get(code);
      if (summary) {
        villages += summary.villageCount;
        for (const t of summary.tambons) tambons.add(t);
      }
    }
    return { tambons: Array.from(tambons).sort(), villages };
  }, [formUnitCodes, activeUnitCodeSet, summaryByUnit]);

  const roleNeedsUnits = !isDistrictRole({ role: formRole });
  const hasSelectedInactiveUnit =
    roleNeedsUnits && formActive && formUnitCodes.some((c) => !activeUnitCodeSet.has(c));
  const missingActiveUnitWhenActive = roleNeedsUnits && formActive && formUnitCodes.length === 0;

  return (
    <div className="space-y-4">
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
              placeholder="ค้นหาอีเมล, หน่วยบริการ, หมายเหตุ…"
              aria-label="ค้นหาผู้ใช้งาน"
              className="pl-9 h-10 sm:h-9"
            />
          </div>
          <select
            aria-label="กรองตามบทบาท"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">ทุกบทบาท</option>
            <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
            <option value={ROLES.ADMIN}>Admin (สสอ.)</option>
            <option value={ROLES.UNIT_ADMIN}>หัวหน้า รพ.สต.</option>
            <option value={ROLES.STAFF}>เจ้าหน้าที่ รพ.สต.</option>
          </select>
          <select
            aria-label="กรองตามสถานะบัญชี"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">ทุกสถานะ</option>
            <option value="active">เปิดใช้งาน</option>
            <option value="inactive">ปิดใช้งาน</option>
          </select>
        </div>

        <Button type="button" onClick={openCreateModal} className="gap-1.5 h-10 sm:h-9">
          <Plus className="size-4" aria-hidden="true" />
          <span>เพิ่มผู้ใช้งาน</span>
        </Button>
      </div>

      {isPending ? (
        <div role="status" className="py-12 text-center text-sm text-muted-foreground">
          กำลังโหลดรายชื่อผู้ใช้งาน…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
            <span>โหลดรายชื่อผู้ใช้งานไม่สำเร็จ</span>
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
      ) : filteredUsers.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground border rounded-xl bg-muted/20">
          ไม่พบบัญชีผู้ใช้งานตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          <div className="hidden md:block rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>อีเมล (Google Account)</TableHead>
                  <TableHead>บทบาท</TableHead>
                  <TableHead>ขอบเขตพื้นที่ / หน่วยบริการ</TableHead>
                  <TableHead>หมายเหตุ</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => {
                  const roleInfo = ROLE_META[u.role];
                  const isDist = isDistrictRole({ role: u.role });
                  const isSelf = currentUser?.email?.toLowerCase() === u.email.toLowerCase();
                  return (
                    <TableRow key={u.email}>
                      <TableCell className="font-mono text-xs sm:text-sm">
                        <span>{u.email}</span>
                        {isSelf && (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            คุณ
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={roleInfo.className}>{roleInfo.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {isDist ? (
                          <span className="text-muted-foreground">ทั้งอำเภอสอง (8 ตำบล)</span>
                        ) : u.unitNames.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {u.unitNames.map((n) => (
                              <Badge key={n} variant="secondary" className="font-normal">
                                {formatUnitName(n)}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-red-700 text-xs">ยังไม่ระบุหน่วยบริการ (0 แถว)</span>
                        )}
                      </TableCell>
                      <TableCell
                        className="text-xs text-muted-foreground max-w-[200px] truncate"
                        title={u.notes || undefined}
                      >
                        {u.notes || '—'}
                      </TableCell>
                      <TableCell>
                        {u.active ? (
                          <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                            เปิดใช้งาน
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-muted-foreground">
                            ปิดใช้งาน
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(u)}
                          aria-label={`แก้ไขผู้ใช้งาน ${u.email}`}
                          className="gap-1 h-9"
                        >
                          <Edit2 className="size-3.5" aria-hidden="true" />
                          <span>แก้ไข</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <MobileCardList
            records={filteredUsers}
            getKey={(u) => u.email}
            page={1}
            totalPages={1}
            pageSize={Math.max(filteredUsers.length, 1)}
            total={filteredUsers.length}
            startIndex={0}
            onPageChange={() => {}}
            renderCard={(u) => {
              const roleInfo = ROLE_META[u.role];
              const isDist = isDistrictRole({ role: u.role });
              const isSelf = currentUser?.email?.toLowerCase() === u.email.toLowerCase();
              return (
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-medium truncate">
                        {u.email}
                        {isSelf && (
                          <Badge variant="outline" className="ml-1.5 text-[10px]">
                            คุณ
                          </Badge>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <Badge className={roleInfo.className}>{roleInfo.label}</Badge>
                        {u.active ? (
                          <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                            เปิดใช้งาน
                          </Badge>
                        ) : (
                          <Badge variant="secondary">ปิดใช้งาน</Badge>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditModal(u)}
                      aria-label={`แก้ไขผู้ใช้งาน ${u.email}`}
                      className="h-10 sm:h-9"
                    >
                      แก้ไข
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isDist
                      ? 'ทั้งอำเภอสอง (8 ตำบล)'
                      : u.unitNames.length > 0
                        ? u.unitNames.map((n) => formatUnitName(n)).join(', ')
                        : 'ยังไม่ระบุหน่วยบริการ (0 แถว)'}
                  </p>
                  {u.notes && <p className="text-xs text-muted-foreground">{u.notes}</p>}
                </div>
              );
            }}
          />
        </>
      )}

      <AdminModal
        open={modalMode !== null}
        title={modalMode === 'create' ? 'เพิ่มผู้ใช้งานใหม่' : 'แก้ไขข้อมูลผู้ใช้งาน'}
        description={
          modalMode === 'create'
            ? 'อีเมล Google จะถูกปรับเป็นตัวพิมพ์เล็กและตัด Gmail +tag อัตโนมัติ'
            : 'การปิดใช้งานบัญชีจะมีผลยกเลิก Session ใน D1 ทันที'
        }
        onClose={() => setModalMode(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (modalMode) saveMutation.mutate(modalMode);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="admin-user-email">อีเมล Google Account</Label>
            <Input
              id="admin-user-email"
              name="email"
              type="email"
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={modalMode === 'edit'}
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="h-10 sm:h-9 font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-user-role">บทบาท (RBAC Role)</Label>
            <select
              id="admin-user-role"
              name="role"
              value={formRole}
              disabled={isEditingSelf}
              onChange={(e) => setFormRole(e.target.value as Role)}
              className="w-full h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <option value={ROLES.SUPER_ADMIN}>
                Super Admin — สสอ.สอง (Dashboard + ประชากร + Sync + จัดการระบบ)
              </option>
              <option value={ROLES.ADMIN}>
                Admin — เจ้าหน้าที่ สสอ.สอง (Dashboard ทั้งอำเภอ + ประชากร)
              </option>
              <option value={ROLES.UNIT_ADMIN}>
                หัวหน้า (UNIT_ADMIN) — Dashboard เฉพาะหน่วยบริการของตนเอง เห็นชื่อเต็ม
              </option>
              <option value={ROLES.STAFF}>
                เจ้าหน้าที่ (STAFF) — Dashboard เฉพาะหน่วยบริการของตนเอง เห็นชื่อเต็ม
              </option>
            </select>
          </div>

          {isEditingSelf && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <ShieldAlert className="size-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span>ระบบป้องกันไม่ให้เปลี่ยนบทบาทหรือปิดการใช้งานบัญชีของตัวเองที่กำลังล็อกอินอยู่</span>
            </div>
          )}

          {roleNeedsUnits ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium leading-none">
                หน่วยบริการที่รับผิดชอบ (เลือกได้มากกว่า 1 แห่ง)
              </legend>
              <div className="max-h-48 overflow-y-auto rounded-lg border p-2 space-y-1 bg-muted/20">
                {selectableUnits.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-2">ยังไม่มีหน่วยบริการที่เปิดใช้งาน</p>
                ) : (
                  selectableUnits.map((unit) => {
                    const checked = formUnitCodes.includes(unit.code);
                    const summary = summaryByUnit.get(unit.code);
                    return (
                      <label
                        key={unit.code}
                        className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 hover:bg-accent cursor-pointer text-sm min-h-10"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleUnitCode(unit.code)}
                            className="size-4 rounded border-input"
                          />
                          <span className="truncate">{formatUnitName(unit.name)}</span>
                          {!unit.active && (
                            <Badge variant="secondary" className="text-[10px]">
                              ปิดใช้งาน
                            </Badge>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums flex-shrink-0">
                          {summary ? `${summary.villageCount} หมู่` : unit.tambon}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              <div
                aria-live="polite"
                className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
              >
                {hasSelectedInactiveUnit ? (
                  <span className="text-red-700">
                    กรุณานำหน่วยบริการที่ปิดใช้งานออกก่อนบันทึก (หรือปิดใช้งานบัญชีนี้แทน)
                  </span>
                ) : formUnitCodes.length > 0 ? (
                  <>
                    ขอบเขตที่เข้าถึงได้:{' '}
                    <strong className="text-foreground tabular-nums">
                      {selectedCoveragePreview.villages.toLocaleString('th-TH')} หมู่บ้าน
                    </strong>{' '}
                    ({selectedCoveragePreview.tambons.join(', ') || 'รอผูกหมู่บ้าน'})
                  </>
                ) : (
                  <span className="text-red-700">กรุณาเลือกอย่างน้อย 1 หน่วยบริการ</span>
                )}
              </div>
            </fieldset>
          ) : (
            <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              บทบาทระดับอำเภอ ({ROLE_META[formRole].label}) เห็นข้อมูลทั้งอำเภอสองโดยไม่จำกัดหน่วยบริการ
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="admin-user-notes">หมายเหตุ (เช่น ตำแหน่ง/หน่วยงาน)</Label>
            <Input
              id="admin-user-notes"
              name="notes"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="เช่น เจ้าหน้าที่ รพ.สต.บ้านวังดิน"
              className="h-10 sm:h-9"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer min-h-10">
            <input
              type="checkbox"
              checked={formActive}
              disabled={isEditingSelf}
              onChange={(e) => setFormActive(e.target.checked)}
              className="size-4 rounded border-input"
            />
            <span>เปิดใช้งานบัญชีนี้</span>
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
            <Button
              type="submit"
              disabled={
                saveMutation.isPending || missingActiveUnitWhenActive || hasSelectedInactiveUnit
              }
              className="gap-1.5 h-10 sm:h-9"
            >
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
