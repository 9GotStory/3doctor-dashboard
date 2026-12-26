import { isDistrictRole, parseUnitCodes, ROLES, type Role } from '@shared/index';
import { formatUnitName } from '@/lib/unit';
import type { AdminAreasResponse, AdminUserItem } from '@/types/api';

export const ROLE_TEXTS: ReadonlyArray<{ role: Role; name: string; description: string }> = [
  {
    role: ROLES.SUPER_ADMIN,
    name: 'ผู้ดูแลระบบ',
    description: 'เห็นข้อมูลทั้งอำเภอและทะเบียนประชากร จัดการบัญชี และสั่งซิงก์ข้อมูลได้',
  },
  {
    role: ROLES.ADMIN,
    name: 'เจ้าหน้าที่ สสอ.สอง',
    description: 'เห็นข้อมูลทั้งอำเภอและทะเบียนประชากร แต่จัดการบัญชีและสั่งซิงก์ข้อมูลไม่ได้',
  },
  {
    role: ROLES.UNIT_ADMIN,
    name: 'หัวหน้าหน่วยบริการ',
    description: 'เห็นข้อมูลและรายชื่อเฉพาะหน่วยบริการที่เลือก มีสิทธิ์เท่ากับเจ้าหน้าที่หน่วยบริการ',
  },
  {
    role: ROLES.STAFF,
    name: 'เจ้าหน้าที่หน่วยบริการ',
    description: 'เห็นข้อมูลและรายชื่อเฉพาะหน่วยบริการที่เลือก มีสิทธิ์เท่ากับหัวหน้าหน่วยบริการ',
  },
];

export const nameRole = (role: Role) => ROLE_TEXTS.find((r) => r.role === role)?.name ?? role;

export interface AccountUnit {
  code: string;
  name: string;
  /** False when the unit is switched off or is สสอ.สอง: the account sees nothing through it. */
  isUsable: boolean;
}

export interface Account {
  user: AdminUserItem;
  units: AccountUnit[];
  /** A unit role without a usable unit: the Worker answers with no rows. */
  seesNothing: boolean;
}

/** Until the areas have loaded, every unit counts as usable. */
export function getAccount(user: AdminUserItem, areas: AdminAreasResponse | undefined): Account {
  // The summaries leave out สสอ.สอง
  const usable =
    areas && new Set(areas.unitSummaries.filter((u) => u.active).map((u) => u.unitCode));
  const units = isDistrictRole(user)
    ? []
    : parseUnitCodes(user.unitCode).map((code, i) => ({
        code,
        name: formatUnitName(user.unitNames[i] ?? code),
        isUsable: usable?.has(code) ?? true,
      }));
  return { user, units, seesNothing: !isDistrictRole(user) && !units.some((u) => u.isUsable) };
}

export type AccountState = '' | 'active' | 'inactive';

export function filterAccounts(
  accounts: readonly Account[],
  search: string,
  role: string,
  state: AccountState,
): Account[] {
  const text = search.trim().toLowerCase();
  return accounts.filter(({ user, units }) => {
    if (role && user.role !== role) return false;
    if (state && user.active !== (state === 'active')) return false;
    return [user.email, user.notes, user.tambon, ...user.unitNames, ...units.map((u) => u.name)]
      .join('\n')
      .toLowerCase()
      .includes(text);
  });
}
