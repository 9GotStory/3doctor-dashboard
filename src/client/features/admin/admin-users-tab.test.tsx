import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@shared/index';
import { authQueryOptions } from '@/features/auth/queries';
import { api } from '@/lib/api';
import { AdminUsersTab } from './admin-users-tab';

const ME = 'super@example.test';

const account = (email: string, role: Role, unitCode = '', unitNames: string[] = []) => ({
  email,
  role,
  unitCode,
  unitNames,
  tambon: '',
  active: true,
  notes: '',
  addedAt: '',
  updatedAt: '',
});
const unit = (code: string, name: string, serviceType = '', active = true) => ({
  code,
  name,
  tambon: 'บ้านกลาง',
  hospcode9: '',
  serviceType,
  active,
});
const village = (villageNo: number, unitCode: string) => ({
  code: `v${villageNo}`,
  villageCode8digit: '',
  tambon: 'บ้านกลาง',
  villageNo,
  nameTh: `บ้าน ${villageNo}`,
  unitCode,
  isPrimaryLocation: false,
});
const STORED = {
  email: '',
  role: 'STAFF' as const,
  unitCode: '',
  unitNames: [],
  tambon: '',
  active: true,
  notes: '',
  addedAt: '',
  updatedAt: '',
};

async function openTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(authQueryOptions.queryKey, {
    authorized: true,
    email: ME,
    role: 'SUPER_ADMIN',
    tambon: '',
    unitCode: '',
    unitNames: [],
  });
  render(
    <QueryClientProvider client={qc}>
      <AdminUsersTab />
    </QueryClientProvider>,
  );
  await screen.findByText(ME, { ignore: '.sr-only' });
  return userEvent.setup();
}

/** The row of an account, on a table and on a card. */
const rowOf = (email: string) =>
  screen.getByText(email, { ignore: '.sr-only' }).closest<HTMLElement>('tr, li')!;
async function edit(user: ReturnType<typeof userEvent.setup>, email: string) {
  await user.click(screen.getByRole('button', { name: new RegExp(`แก้ไข.*${email}`) }));
  return within(screen.getByRole('dialog'));
}

describe('AdminUsersTab (#125)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getAdminUsers').mockResolvedValue({
      users: [
        account(ME, 'SUPER_ADMIN'),
        account('district@example.test', 'ADMIN'),
        account('head@example.test', 'UNIT_ADMIN', '6414', ['หน่วยหนึ่ง']),
        account('closed@example.test', 'STAFF', '6488', ['หน่วยที่ปิด']),
        account('office@example.test', 'STAFF', '6400', ['สำนักงานสาธารณสุขอำเภอสอง']),
      ],
    });
    vi.spyOn(api, 'getAdminAreas').mockResolvedValue({
      subdistricts: [{ code: '540602', nameTh: 'บ้านกลาง', nameEn: '', postalCode: '' }],
      units: [
        unit('6414', 'หน่วยหนึ่ง'),
        unit('6415', 'หน่วยสอง'),
        unit('6488', 'หน่วยที่ปิด', '', false),
        unit('6400', 'สำนักงานสาธารณสุขอำเภอสอง', 'สำนักงานสาธารณสุขอำเภอ'),
      ],
      villages: [village(1, '6414'), village(2, '6414'), village(3, '6415')],
      unitSummaries: [
        { unitCode: '6414', active: true, villageCount: 2, tambons: ['บ้านกลาง'] },
        { unitCode: '6415', active: true, villageCount: 1, tambons: ['บ้านกลาง'] },
        { unitCode: '6488', active: false, villageCount: 0, tambons: [] },
      ],
    });
    vi.spyOn(api, 'createAdminUser').mockResolvedValue(STORED);
    vi.spyOn(api, 'updateAdminUser').mockResolvedValue(STORED);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists each account with its role in Thai and what it sees', async () => {
    await openTab();
    await waitFor(() => expect(rowOf('closed@example.test')).toHaveTextContent('ไม่เห็นข้อมูล'));
    expect(rowOf(ME)).toHaveTextContent('ผู้ดูแลระบบ');
    expect(rowOf(ME)).toHaveTextContent('ทุกหน่วยบริการในอำเภอสอง');
    expect(rowOf('head@example.test')).toHaveTextContent('หัวหน้าหน่วยบริการ');
    expect(rowOf('head@example.test')).toHaveTextContent('หน่วยหนึ่ง');
    expect(rowOf('head@example.test')).not.toHaveTextContent('ไม่เห็นข้อมูล');
    // An account of สสอ.สอง sees nothing either: the office is no service unit (#79)
    expect(rowOf('office@example.test')).toHaveTextContent('ไม่เห็นข้อมูล');
  });

  it('narrows the list by text, role and state', async () => {
    const user = await openTab();
    await user.selectOptions(screen.getByLabelText('บทบาท'), 'STAFF');
    expect(screen.getByRole('status')).toHaveTextContent('2 จาก 5 บัญชี');
    await user.type(screen.getByLabelText('ค้นหา'), 'หน่วยที่ปิด');
    expect(screen.getByRole('status')).toHaveTextContent('1 จาก 5 บัญชี');
    await user.selectOptions(screen.getByLabelText('สถานะ'), 'inactive');
    expect(screen.getByText('ไม่พบบัญชีตามที่ค้นหา')).toBeInTheDocument();
  });

  it('adds an account for the chosen units, and never offers สสอ.สอง or a closed unit', async () => {
    const user = await openTab();
    await user.click(screen.getByRole('button', { name: 'เพิ่มบัญชี' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByLabelText('อีเมลของบัญชี Google')).toHaveFocus();
    await user.keyboard('new@example.test');

    expect(dialog.getByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' })).toBeChecked();
    expect(dialog.getByRole('radio', { name: 'เจ้าหน้าที่หน่วยบริการ' })).toHaveAccessibleDescription(
      /สิทธิ์เท่ากับหัวหน้าหน่วยบริการ/,
    );
    const units = within(await dialog.findByRole('group', { name: /^หน่วยบริการ/ }));
    expect(units.getAllByRole('checkbox')).toHaveLength(2);

    await user.click(dialog.getByRole('button', { name: 'เพิ่มบัญชี' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('เลือกหน่วยบริการอย่างน้อย 1 แห่ง');
    expect(api.createAdminUser).not.toHaveBeenCalled();

    await user.click(units.getByRole('checkbox', { name: /หน่วยหนึ่ง/ }));
    await user.click(dialog.getByRole('button', { name: 'เพิ่มบัญชี' }));
    expect(api.createAdminUser).toHaveBeenCalledWith({
      email: 'new@example.test',
      role: 'STAFF',
      unitCodes: ['6414'],
      notes: '',
      active: true,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'เพิ่มบัญชี' })).toHaveFocus();
  });

  it('keeps the focus in the note while it is typed', async () => {
    const user = await openTab();
    const dialog = await edit(user, 'district@example.test');
    const note = dialog.getByLabelText(/^หมายเหตุ/);
    await user.click(note);
    for (const key of 'abc') {
      await user.keyboard(key);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(note).toHaveFocus();
    expect(note).toHaveValue('abc');
  });

  it('explains why the own account keeps its role and stays switched on', async () => {
    const user = await openTab();
    const dialog = await edit(user, ME);
    expect(dialog.getByText(/บัญชีที่คุณกำลังใช้/)).toHaveTextContent(/ผู้ดูแลระบบเพียงบัญชีเดียว/);
    for (const radio of dialog.getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(dialog.getByRole('checkbox', { name: /เปิดใช้งาน/ })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks to replace a unit that no longer counts, or switches the account off without it', async () => {
    const user = await openTab();
    let dialog = await edit(user, 'office@example.test');
    const old = await dialog.findByRole('checkbox', { name: /สสอ\.สอง/ });
    expect(old).toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('สสอ.สอง');
    expect(api.updateAdminUser).not.toHaveBeenCalled();
    await user.click(old);
    await user.click(dialog.getByRole('checkbox', { name: /หน่วยสอง/ }));
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    expect(api.updateAdminUser).toHaveBeenLastCalledWith('office@example.test', {
      role: 'STAFF',
      unitCodes: ['6415'],
      notes: '',
      active: true,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    dialog = await edit(user, 'closed@example.test');
    await user.click(dialog.getByRole('checkbox', { name: /เปิดใช้งาน/ }));
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    expect(api.updateAdminUser).toHaveBeenLastCalledWith('closed@example.test', {
      role: 'STAFF',
      notes: '',
      active: false,
    });
  });

  it('stays open while it saves, so that a refusal is never missed', async () => {
    let refuse: (reason: Error) => void = () => {};
    vi.mocked(api.updateAdminUser).mockReturnValue(
      new Promise((_, reject) => {
        refuse = reject;
      }),
    );
    const user = await openTab();
    const dialog = await edit(user, 'district@example.test');
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    refuse(new Error('เหตุผลจากระบบ'));
    expect(await dialog.findByRole('alert')).toHaveTextContent('เหตุผลจากระบบ');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not say that a unit was taken away when the server would keep it', async () => {
    vi.mocked(api.getAdminUsers).mockResolvedValue({
      users: [
        account(ME, 'SUPER_ADMIN'),
        account('two@example.test', 'STAFF', '6414,6488', ['หน่วยหนึ่ง', 'หน่วยที่ปิด']),
      ],
    });
    const user = await openTab();
    const dialog = await edit(user, 'two@example.test');
    await user.click(await dialog.findByRole('checkbox', { name: /หน่วยหนึ่ง/ }));
    await user.click(dialog.getByRole('checkbox', { name: /เปิดใช้งาน/ }));
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('หน่วยที่ปิด');
    expect(api.updateAdminUser).not.toHaveBeenCalled();
  });

  it('keeps the keyboard in the form when the units have to be loaded again', async () => {
    vi.mocked(api.getAdminAreas).mockRejectedValue(new Error('x'));
    const user = await openTab();
    expect(await screen.findByText(/ตรวจไม่ได้ว่าบัญชีใดไม่เห็นข้อมูล/)).toBeInTheDocument();
    const dialog = await edit(user, 'head@example.test');
    await user.click(await dialog.findByRole('button', { name: 'ลองใหม่' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves the focus to the list when the edited account has left it', async () => {
    const user = await openTab();
    await user.selectOptions(screen.getByLabelText('สถานะ'), 'active');
    const dialog = await edit(user, 'head@example.test');
    await user.click(dialog.getByRole('checkbox', { name: /เปิดใช้งาน/ }));
    vi.mocked(api.getAdminUsers).mockResolvedValue({ users: [account(ME, 'SUPER_ADMIN')] });
    await user.click(dialog.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'บัญชีผู้ใช้งาน' })).toHaveFocus();
  });
});
