import { useState } from 'react';
import { isDistrictRole, ROLES } from '@shared/index';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { formatCount } from '@/features/overview/format';
import {
  BUTTON,
  Choice,
  FILTER_FRAME,
  FILTER_GRID,
  LIST_FRAME,
  ListTable,
  PRIMARY_BUTTON,
  SearchBox,
  type Column,
} from '@/features/report/list-parts';
import { useAuth } from '@/hooks/use-auth';
import { AccountDialog } from './account-dialog';
import {
  filterAccounts,
  getAccount,
  nameRole,
  ROLE_TEXTS,
  type Account,
  type AccountState,
} from './accounts';
import { ListError, ListLoading, RetryNote } from './list-states';
import { adminAreasQueryOptions, adminUsersQueryOptions } from './queries';

function VisibleData({ user, units, seesNothing }: Account) {
  if (isDistrictRole(user)) return 'ทุกหน่วยบริการในอำเภอสอง';
  return (
    <>
      <ul>
        {units.map(({ code, name, isUsable }) => (
          <li key={code}>
            {name}
            {!isUsable && ' (ใช้ไม่ได้แล้ว)'}
          </li>
        ))}
      </ul>
      {seesNothing && <p className="font-semibold">ไม่เห็นข้อมูล เพราะไม่มีหน่วยบริการที่ใช้ได้</p>}
    </>
  );
}

/** Accounts that may sign in, with what each one sees. */
export function AdminUsersTab() {
  const { data: currentUser } = useAuth();
  const { data, isPending, isError, refetch } = useQuery(adminUsersQueryOptions);
  const {
    data: areas,
    isError: hasNoAreas,
    refetch: refetchAreas,
  } = useQuery(adminAreasQueryOptions);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [state, setState] = useState<AccountState>('');
  const [editing, setEditing] = useState<Account | 'new' | null>(null);

  if (isPending) return <ListLoading label="บัญชีผู้ใช้งาน" />;
  if (isError) return <ListError label="บัญชีผู้ใช้งาน" onRetry={() => void refetch()} />;

  const isSelf = ({ user }: Account) =>
    user.email.toLowerCase() === currentUser?.email?.toLowerCase();
  const accounts = data.users.map((user) => getAccount(user, areas));
  const shown = filterAccounts(accounts, search, role, state);
  const admins = data.users.filter((u) => u.active && u.role === ROLES.SUPER_ADMIN);
  const account = editing === 'new' ? null : editing;

  const columns: readonly [Column<Account>, ...Column<Account>[]] = [
    {
      name: 'บัญชี',
      cell: (row) => (
        <>
          <span className="font-semibold wrap-anywhere">{row.user.email}</span>
          {isSelf(row) && <span className="whitespace-nowrap text-kram-soft"> (บัญชีของคุณ)</span>}
          {row.user.notes && (
            <span className="block text-sm wrap-anywhere text-kram-soft">{row.user.notes}</span>
          )}
        </>
      ),
    },
    { name: 'บทบาท', cell: ({ user }) => nameRole(user.role) },
    { name: 'ข้อมูลที่เห็น', cell: VisibleData },
    { name: 'สถานะ', cell: ({ user }) => (user.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน') },
    {
      name: 'แก้ไข',
      isPlain: true,
      cell: (row) => (
        <button type="button" onClick={() => setEditing(row)} className={BUTTON}>
          แก้ไข<span className="sr-only"> {row.user.email}</span>
        </button>
      ),
    },
  ];

  return (
    <section aria-labelledby="admin-users-heading" tabIndex={-1} className="space-y-4 outline-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-users-heading" className="text-xl font-semibold">
          บัญชีผู้ใช้งาน
        </h2>
        <button type="button" onClick={() => setEditing('new')} className={PRIMARY_BUTTON}>
          <Plus aria-hidden="true" className="size-4" />
          เพิ่มบัญชี
        </button>
      </div>

      <div className={FILTER_FRAME}>
        <div className={FILTER_GRID}>
          <SearchBox placeholder="อีเมล หน่วยบริการ หรือหมายเหตุ" value={search} onChange={setSearch} />
          <Choice label="บทบาท" value={role} onChange={setRole}>
            <option value="">ทุกบทบาท</option>
            {ROLE_TEXTS.map((r) => (
              <option key={r.role} value={r.role}>
                {r.name}
              </option>
            ))}
          </Choice>
          <Choice label="สถานะ" value={state} onChange={(value) => setState(value as AccountState)}>
            <option value="">ทุกสถานะ</option>
            <option value="active">เปิดใช้งาน</option>
            <option value="inactive">ปิดใช้งาน</option>
          </Choice>
        </div>
      </div>

      {hasNoAreas && (
        <RetryNote
          message="โหลดรายการหน่วยบริการไม่สำเร็จ จึงตรวจไม่ได้ว่าบัญชีใดไม่เห็นข้อมูล"
          onRetry={() => void refetchAreas()}
        />
      )}

      <div>
        <p role="status" className="mb-2 text-[15px]">
          {shown.length === 0
            ? 'ไม่พบบัญชีตามที่ค้นหา'
            : `แสดง ${formatCount(shown.length)} จาก ${formatCount(accounts.length)} บัญชี`}
        </p>
        {shown.length > 0 && (
          <div className={LIST_FRAME}>
            <ListTable
              caption="บัญชีผู้ใช้งาน"
              columns={columns}
              rows={shown}
              getKey={({ user }) => user.email}
            />
          </div>
        )}
      </div>

      {editing && (
        <AccountDialog
          account={account}
          isSelf={account !== null && isSelf(account)}
          isOnlyAdmin={admins.length === 1}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
