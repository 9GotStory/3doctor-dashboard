import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authQueryOptions } from '@/features/auth/queries';
import { api } from '@/lib/api';
import { AdminPage } from './admin-page';

function renderAdminPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(authQueryOptions.queryKey, {
    authorized: true,
    email: 'super@example.test',
    role: 'SUPER_ADMIN',
    tambon: '',
    unitCode: '',
    unitNames: [],
  });

  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin']}>
        <AdminPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminPage (/admin — 4 tabs, Tier 2 UI)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getMe').mockResolvedValue({
      authorized: true,
      email: 'super@example.test',
      role: 'SUPER_ADMIN',
      tambon: '',
      unitCode: '',
      unitNames: [],
    });
    vi.spyOn(api, 'getAdminOverview').mockResolvedValue({
      activeUsers: 3,
      totalUsers: 4,
      activeUnits: 2,
      totalUnits: 2,
      unitsWithHospcode9: 2,
      mappedVillages: 2,
      totalVillages: 2,
      recentAuditCount: 12,
      unmappedHospcodes: [{ hospcode: 'GA0099999', citizenCount: 5 }],
    });

    vi.spyOn(api, 'getAdminUsers').mockResolvedValue({
      users: [
        {
          email: 'super@example.test',
          role: 'SUPER_ADMIN',
          unitCode: '',
          unitNames: [],
          tambon: '',
          active: true,
          notes: 'ผู้ดูแลระบบ',
          addedAt: '2026-12-21T00:00:00Z',
          updatedAt: '2026-12-23T00:00:00Z',
        },
        {
          email: 'staff@example.test',
          role: 'STAFF',
          unitCode: '6415',
          unitNames: ['โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน'],
          tambon: 'บ้านกลาง',
          active: true,
          notes: 'เจ้าหน้าที่ รพ.สต.',
          addedAt: '2026-12-22T00:00:00Z',
          updatedAt: '2026-12-23T00:00:00Z',
        },
      ],
    });

    vi.spyOn(api, 'getAdminUnits').mockResolvedValue({
      units: [
        {
          code: '6415',
          name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambon: 'บ้านกลาง',
          subdistrictCode: '540602',
          hospcode9: 'GA0006415',
          legacy5digitCode: '06415',
          serviceType: 'ศูนย์บริการสาธารณสุข อปท.',
          notes: '',
          active: true,
          villageCount: 2,
          updatedAt: '2026-12-23T00:00:00Z',
        },
      ],
      subdistricts: [
        { code: '540602', nameTh: 'บ้านกลาง', nameEn: 'Ban Klang', postalCode: '54120' },
      ],
      unmappedHospcodes: [{ hospcode: 'GA0099999', citizenCount: 5 }],
    });

    vi.spyOn(api, 'getAdminAreas').mockResolvedValue({
      subdistricts: [
        { code: '540602', nameTh: 'บ้านกลาง', nameEn: 'Ban Klang', postalCode: '54120' },
      ],
      units: [
        {
          code: '6415',
          name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambon: 'บ้านกลาง',
          subdistrictCode: '540602',
          hospcode9: 'GA0006415',
          legacy5digitCode: '06415',
          serviceType: 'ศูนย์บริการสาธารณสุข อปท.',
          notes: '',
          active: true,
          villageCount: 2,
          updatedAt: '2026-12-23T00:00:00Z',
        },
      ],
      villages: [
        {
          code: '540602009',
          villageCode8digit: '54060209',
          subdistrictCode: '540602',
          tambon: 'บ้านกลาง',
          villageNo: 9,
          nameTh: 'บ้านวังดิน',
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          hospcode9: 'GA0006415',
          isPrimaryLocation: true,
          households: 120,
          notes: '',
          active: true,
          updatedAt: '2026-12-23T00:00:00Z',
        },
      ],
      unitSummaries: [
        {
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          hospcode9: 'GA0006415',
          serviceType: 'ศูนย์บริการสาธารณสุข อปท.',
          active: true,
          villageCount: 1,
          tambons: ['บ้านกลาง'],
          villageSummary: [{ tambon: 'บ้านกลาง', villageNos: [9] }],
        },
      ],
    });

    vi.spyOn(api, 'getAdminAuditLogs').mockResolvedValue({
      records: [
        {
          id: 1,
          timestampIct: '2026-12-23 10:00:00',
          email: 'super@example.test',
          scope: 'ALL',
          action: 'ADMIN_USER_CREATE',
          details: 'target=staff@example.test role=STAFF',
          createdAt: '2026-12-23T03:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      pages: 1,
      actions: ['ADMIN_USER_CREATE', 'RUN_FETCH'],
      hiddenSyncCount: 2183,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders KPI cards, protects self-edit in Users modal, and switches across all 4 admin tabs', async () => {
    const user = userEvent.setup();
    renderAdminPage();

    // KPI summary cards & Users tab load
    await waitFor(
      () => {
        expect(screen.getByText('3 / 4')).toBeInTheDocument();
        expect(screen.getAllByText('super@example.test').length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );

    // Edit own account -> role & active controls are disabled (self-lockout guard)
    const editButtons = screen.getAllByRole('button', { name: /แก้ไขผู้ใช้งาน super@example\.test/ });
    await user.click(editButtons[0]!);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('บทบาท (RBAC Role)')).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'ยกเลิก' }));

    // Switch to Units tab -> unmapped hospcode helper banner is shown
    await user.click(screen.getByRole('tab', { name: 'หน่วยบริการ' }));
    await waitFor(() => {
      expect(screen.getByText('GA0099999')).toBeInTheDocument();
    });

    // Switch to Areas tab -> shows unit coverage summary & village row
    await user.click(screen.getByRole('tab', { name: 'พื้นที่อำเภอสอง' }));
    await waitFor(() => {
      expect(screen.getAllByText('บ้านวังดิน').length).toBeGreaterThan(0);
    });

    // Switch to Audit Log tab -> shows audit record
    await user.click(screen.getByRole('tab', { name: 'บันทึกการใช้งาน' }));
    await waitFor(() => {
      expect(screen.getAllByText('ADMIN_USER_CREATE').length).toBeGreaterThan(0);
    });
  }, 15_000);

  it('hides sync rows in the audit log until asked, and always says how many are hidden (#75)', async () => {
    const user = userEvent.setup();
    renderAdminPage();
    await user.click(await screen.findByRole('tab', { name: 'บันทึกการใช้งาน' }));

    expect(await screen.findByText(/ซ่อนการซิงก์ 2,183 รายการ/)).toBeInTheDocument();
    expect(api.getAdminAuditLogs).toHaveBeenLastCalledWith(
      expect.objectContaining({ hideSync: true, page: 1 }),
    );

    await user.click(screen.getByRole('checkbox', { name: 'แสดงการซิงก์ด้วย' }));
    await waitFor(() =>
      expect(api.getAdminAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ hideSync: false, page: 1 }),
      ),
    );

    // Picking one event makes the control meaningless, so it goes away.
    await user.selectOptions(screen.getByLabelText('กรองตามประเภทเหตุการณ์'), 'RUN_FETCH');
    expect(screen.queryByRole('checkbox', { name: 'แสดงการซิงก์ด้วย' })).not.toBeInTheDocument();
  }, 15_000);
});
