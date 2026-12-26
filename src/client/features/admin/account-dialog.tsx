import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { isDistrictRole, ROLES, type Role } from '@shared/index';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { BUTTON, FIELD, PRIMARY_BUTTON } from '@/features/report/list-parts';
import { api } from '@/lib/api';
import { formatUnitName } from '@/lib/unit';
import { ROLE_TEXTS, type Account } from './accounts';
import { RetryNote } from './list-states';
import { adminAreasQueryOptions, invalidateAdminQueries } from './queries';
import { getUnitAreas } from './unit-areas';

const FOCUSABLE = 'button:enabled, input:enabled';
const OPTION =
  'flex min-h-10 cursor-pointer items-start gap-3 rounded-lg px-3 py-2 hover:bg-kram-wash has-checked:bg-kram-wash has-disabled:cursor-default has-focus-visible:outline-2 has-focus-visible:outline-kram-fill';
const BOX = 'mt-1 size-4 flex-none accent-kram-fill outline-none';

/** Keeps the keyboard inside, closes with Escape, and gives the focus back to what opened it. */
function Dialog({
  title,
  describedBy,
  onClose,
  children,
}: {
  title: string;
  /** Ids of what to read out with the title. */
  describedBy: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    // The button may be gone by then: a saved account can leave the filtered list
    const list = opener?.closest('section');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = ref.current?.querySelector<HTMLElement>(
      'input[type="email"], input:checked:enabled',
    );
    (first ?? ref.current)?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      else list?.focus();
    };
  }, []);

  // A control that has the focus can go away, and the keys below only work from inside
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
  });

  return (
    <div
      // A click beside the form must not take the focus out of it
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 font-looped tabular-nums sm:p-4"
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key !== 'Tab') return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
          const isAtEdge = e.shiftKey
            ? e.target === items[0] || e.target === e.currentTarget
            : e.target === items.at(-1);
          if (!isAtEdge) return;
          e.preventDefault();
          items.at(e.shiftKey ? -1 : 0)?.focus();
        }}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-base text-kram-ink outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-kram-rule px-5 py-3">
          <h2 id={titleId} className="text-xl font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="grid size-10 flex-none place-items-center rounded-lg hover:bg-kram-wash focus-visible:outline-2 focus-visible:outline-kram-fill"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function RoleChoice({
  value,
  disabled,
  onChange,
}: {
  value: Role;
  disabled: boolean;
  onChange: (role: Role) => void;
}) {
  const id = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 font-semibold">บทบาท</legend>
      {ROLE_TEXTS.map(({ role, name, description }) => (
        <label key={role} className={OPTION}>
          <input
            type="radio"
            name="role"
            value={role}
            checked={value === role}
            onChange={() => onChange(role)}
            aria-labelledby={`${id}-${role}-name`}
            aria-describedby={`${id}-${role}-text`}
            className={BOX}
          />
          <span className="min-w-0">
            <span id={`${id}-${role}-name`} className="block">
              {name}
            </span>
            <span id={`${id}-${role}-text`} className="block text-sm text-kram-soft">
              {description}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

interface UnitOption {
  code: string;
  name: string;
  note: string;
}

function UnitChoice({
  options,
  chosen,
  summary,
  onToggle,
}: {
  options: readonly UnitOption[];
  chosen: readonly string[];
  /** What the chosen units look after. */
  summary: string;
  onToggle: (code: string) => void;
}) {
  return (
    <fieldset>
      <legend className="font-semibold">หน่วยบริการที่บัญชีนี้เห็นข้อมูล</legend>
      <p className="mb-1 text-sm text-kram-soft">เลือกได้มากกว่า 1 แห่ง</p>
      <div className="grid sm:grid-cols-2">
        {options.map(({ code, name, note }) => (
          <label key={code} className={OPTION}>
            <input
              type="checkbox"
              checked={chosen.includes(code)}
              onChange={() => onToggle(code)}
              className={BOX}
            />
            <span className="min-w-0">
              <span className="block">{name}</span>{' '}
              <span className="block text-sm text-kram-soft">{note}</span>
            </span>
          </label>
        ))}
      </div>
      <p aria-live="polite" className="mt-1 text-[15px]">
        {summary}
      </p>
    </fieldset>
  );
}

/** Adds an account, or changes the given one. Mount it to open it. */
export function AccountDialog({
  account,
  isSelf,
  isOnlyAdmin,
  onClose,
}: {
  account: Account | null;
  /** The account that is signed in: its role and state cannot change here. */
  isSelf: boolean;
  /** No other account could take over. */
  isOnlyAdmin: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const id = useId();
  const areas = useQuery(adminAreasQueryOptions);
  const user = account?.user;
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? ROLES.STAFF);
  const [codes, setCodes] = useState(() => account?.units.map((u) => u.code) ?? []);
  const [notes, setNotes] = useState(user?.notes ?? '');
  const [isActive, setIsActive] = useState(user?.active ?? true);
  const [problem, setProblem] = useState('');

  const needsUnits = !isDistrictRole({ role });
  const unitAreas = areas.data ? getUnitAreas(areas.data).units : [];
  const usable = new Set(unitAreas.map(({ unit }) => unit.code));
  // Only an account that already has one of these still shows it, so that it can be taken away
  const unusable = areas.data ? (account?.units.filter((u) => !usable.has(u.code)) ?? []) : [];
  const chosenUnusable = unusable.filter((u) => codes.includes(u.code));
  const options: UnitOption[] = [
    ...unusable.map(({ code, name }) => ({ code, name, note: 'ใช้ไม่ได้แล้ว' })),
    ...unitAreas.map(({ unit, count }) => ({
      code: unit.code,
      name: formatUnitName(unit.name),
      note: `${formatCount(count)} หมู่บ้าน`,
    })),
  ];
  const chosenAreas = unitAreas.filter(({ unit }) => codes.includes(unit.code));
  const tambons = [...new Set(chosenAreas.flatMap((a) => a.tambons.map((t) => t.tambon)))];
  const villageCount = chosenAreas.reduce((sum, a) => sum + a.count, 0);
  const summary =
    chosenAreas.length === 0
      ? 'ยังไม่ได้เลือกหน่วยบริการที่ใช้ได้'
      : `เลือกแล้ว ${formatCount(chosenAreas.length)} แห่ง ${
          villageCount === 0
            ? 'ซึ่งไม่มีหมู่บ้านที่รับผิดชอบ'
            : `ดูแล ${formatCount(villageCount)} หมู่บ้านใน ${joinThaiList(tambons.map((t) => `ต.${t}`))}`
        }`;
  const hasNewUnits = codes.join() !== (account?.units.map((u) => u.code) ?? []).join();

  const save = useMutation({
    mutationFn: async () => {
      const unitCodes = needsUnits ? codes : [];
      if (!user) return api.createAdminUser({ email, role, unitCodes, notes, active: isActive });
      // The Worker checks the units it is given, and an old one must not stop switching off
      const keepsUnits = !isActive && !hasNewUnits;
      return api.updateAdminUser(user.email, {
        role,
        ...(keepsUnits ? {} : { unitCodes }),
        notes,
        active: isActive,
      });
    },
    onSuccess: async () => {
      await invalidateAdminQueries(qc);
      toast.success(user ? 'บันทึกบัญชีแล้ว' : 'เพิ่มบัญชีแล้ว');
      onClose();
    },
    onError: (error) => {
      setProblem(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ โปรดลองใหม่อีกครั้ง');
    },
  });

  // While it saves, the form stays to show the answer
  function close() {
    if (!save.isPending) onClose();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    if (needsUnits && chosenUnusable.length > 0 && (isActive || hasNewUnits)) {
      setProblem(
        `${joinThaiList(chosenUnusable.map((u) => u.name))} ใช้ไม่ได้แล้ว โปรดนำออกก่อนบันทึก${isActive ? ' หรือปิดใช้งานบัญชีนี้' : ''}`,
      );
      return;
    }
    if (needsUnits && codes.length === 0 && (isActive || !user)) {
      setProblem('โปรดเลือกหน่วยบริการอย่างน้อย 1 แห่ง');
      return;
    }
    setProblem('');
    save.mutate();
  }

  return (
    <Dialog
      title={user ? 'แก้ไขบัญชี' : 'เพิ่มบัญชี'}
      describedBy={user && `${id}-email ${id}-self`}
      onClose={close}
    >
      <form onSubmit={submit} className="flex min-h-0 flex-col">
        <div className="space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          {user ? (
            <p id={`${id}-email`} className="font-semibold wrap-anywhere">
              {user.email}
            </p>
          ) : (
            <label className="grid gap-1 font-semibold">
              อีเมลของบัญชี Google
              <input
                type="email"
                required
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${FIELD} font-normal`}
              />
            </label>
          )}

          {isSelf && (
            <p id={`${id}-self`} className="rounded-lg bg-kram-wash px-3 py-2 text-[15px]">
              {isOnlyAdmin
                ? 'บัญชีที่คุณกำลังใช้เป็นผู้ดูแลระบบเพียงบัญชีเดียว จึงเปลี่ยนบทบาทหรือปิดใช้งานไม่ได้ หากต้องการเปลี่ยน ให้เพิ่มผู้ดูแลระบบอีกบัญชี แล้วใช้บัญชีนั้นแก้ไข'
                : 'บัญชีที่คุณกำลังใช้เปลี่ยนบทบาทหรือปิดใช้งานเองไม่ได้ หากต้องการเปลี่ยน ให้ผู้ดูแลระบบคนอื่นแก้ไขให้'}
            </p>
          )}

          <RoleChoice value={role} disabled={isSelf} onChange={setRole} />

          {needsUnits &&
            (areas.data ? (
              <UnitChoice
                options={options}
                chosen={codes}
                summary={summary}
                onToggle={(code) =>
                  setCodes((now) =>
                    now.includes(code) ? now.filter((c) => c !== code) : [...now, code],
                  )
                }
              />
            ) : areas.isError ? (
              <RetryNote
                message="โหลดรายการหน่วยบริการไม่สำเร็จ"
                onRetry={() => void areas.refetch()}
              />
            ) : (
              <p role="status" className="text-kram-soft">
                กำลังโหลดหน่วยบริการ…
              </p>
            ))}

          <label className="grid gap-1 font-semibold">
            หมายเหตุ (ไม่บังคับ)
            <input
              type="text"
              autoComplete="off"
              maxLength={300}
              placeholder="เช่น ชื่อหรือตำแหน่งของผู้ใช้บัญชี"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={`${FIELD} font-normal placeholder:text-kram-soft`}
            />
          </label>

          <label className={OPTION}>
            <input
              type="checkbox"
              checked={isActive}
              disabled={isSelf}
              onChange={(e) => setIsActive(e.target.checked)}
              className={BOX}
            />
            <span>
              <span className="block font-semibold">เปิดใช้งานบัญชี</span>{' '}
              <span className="block text-sm text-kram-soft">
                เมื่อปิดใช้งาน ผู้ใช้จะออกจากระบบทันทีและลงชื่อเข้าใช้ไม่ได้
              </span>
            </span>
          </label>
        </div>

        <div className="space-y-3 border-t border-kram-rule px-5 py-3">
          {problem && (
            <p role="alert" className="rounded-lg bg-kram-wash px-3 py-2 text-[15px] font-semibold">
              {problem}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" aria-disabled={save.isPending} onClick={close} className={BUTTON}>
              ยกเลิก
            </button>
            <button type="submit" aria-disabled={save.isPending} className={PRIMARY_BUTTON}>
              {save.isPending && (
                <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
              )}
              {save.isPending ? 'กำลังบันทึก…' : user ? 'บันทึก' : 'เพิ่มบัญชี'}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
