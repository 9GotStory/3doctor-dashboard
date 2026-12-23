import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authQueryOptions } from '@/features/auth/queries';
import { api } from '@/lib/api';
import type { AuthUser } from '@/types/api';
import { DashboardPage } from './dashboard-page';

function renderDashboard(user: AuthUser) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(authQueryOptions.queryKey, user);

  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage Phase 3 (#30, ADR-0010)', () => {
  const superAdmin: AuthUser = {
    authorized: true,
    email: 'super@example.test',
    role: 'SUPER_ADMIN',
    tambon: '',
    unitCode: '',
    unitNames: [],
  };

  const singleUnitStaff: AuthUser = {
    authorized: true,
    email: 'staff@example.test',
    role: 'STAFF',
    tambon: 'บ้านกลาง',
    unitCode: '6415',
    unitNames: ['โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน'],
  };

  beforeEach(() => {
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2569'],
      syncedYears: ['2570', '2569'],
    });
    vi.spyOn(api, 'getDashboardUnits').mockResolvedValue({
      budgetYear: '2570',
      tambons: ['บ้านกลาง', 'บ้านหนุน'],
      units: [
        {
          code: '6415',
          name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambon: 'บ้านกลาง',
          coveredTambons: ['บ้านกลาง'],
          villageCount: 3,
        },
        {
          code: '6411',
          name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน',
          tambon: 'บ้านหนุน',
          coveredTambons: ['บ้านหนุน'],
          villageCount: 5,
        },
      ],
    });
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '2026-10-15T08:15:00Z',
      totals: {
        unitCount: 2,
        villageCount: 8,
        ncdsTotal: 20,
        ncdsAvgPercent: 85.5,
        carbTotal: 20,
        carbAvgPercent: 90,
        elderlyScreened: 100,
        elderlyNormal: 80,
        elderlyRisk: 20,
        elderlyWait: 25,
        elderlyCoveragePercent: 80,
        elderlyRiskPercent: 20,
      },
      units: [
        {
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambon: 'บ้านกลาง',
          coveredTambons: ['บ้านกลาง'],
          villageCount: 3,
          ncdsTotal: 10,
          ncdsAvgPercent: 75,
          carbTotal: 10,
          carbAvgPercent: 80,
          elderlyScreened: 40,
          elderlyNormal: 32,
          elderlyRisk: 8,
          elderlyWait: 20,
          elderlyCoveragePercent: 66.7,
          elderlyRiskPercent: 20,
        },
        {
          unitCode: '6411',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน',
          tambon: 'บ้านหนุน',
          coveredTambons: ['บ้านหนุน'],
          villageCount: 5,
          ncdsTotal: 10,
          ncdsAvgPercent: 96,
          carbTotal: 10,
          carbAvgPercent: 100,
          elderlyScreened: 55,
          elderlyNormal: 44,
          elderlyRisk: 11,
          elderlyWait: 5,
          elderlyCoveragePercent: 91.7,
          elderlyRiskPercent: 20,
        },
        {
          unitCode: '',
          unitName: 'ยังไม่ระบุหน่วยบริการ',
          tambon: '',
          coveredTambons: [],
          villageCount: 0,
          ncdsTotal: 0,
          ncdsAvgPercent: 0,
          carbTotal: 0,
          carbAvgPercent: 0,
          elderlyScreened: 5,
          elderlyNormal: 4,
          elderlyRisk: 1,
          elderlyWait: 0,
          elderlyCoveragePercent: 100,
          elderlyRiskPercent: 20,
          isUnmapped: true,
        },
      ],
    });
    vi.spyOn(api, 'getNcdsJson').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '2026-10-15T08:00:00Z',
      lastStatus: 'ok',
      total: 2,
      records: [
        {
          unit_code: '6415',
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'อสม. หนึ่ง',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
        },
        {
          unit_code: '6411',
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'อสม. สอง',
          ตำบล: 'บ้านหนุน',
          สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults SUPER_ADMIN to ภาพรวมหน่วยบริการ tab, renders unmapped row, and supports drill-down to NCDs', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
    const user = userEvent.setup();
    renderDashboard(superAdmin);

    // Overview tab is default and renders matrix + unmapped row + unit filter
    expect(
      await screen.findByText('ภาพรวมผลงานรายหน่วยบริการ', {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('รพ.สต.บ้านวังดิน').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ยังไม่ระบุหน่วยบริการ').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ })).toBeInTheDocument();

    // Drill down from รพ.สต.บ้านวังดิน into NCDs tab (both desktop & mobile views expose accessible button)
    const drillBtns = screen.getAllByRole('button', {
      name: 'เจาะดู 5 บทบาท NCDs ของ รพ.สต.บ้านวังดิน',
    });
    await user.click(drillBtns[0]!);

    // Switches to NCDs tab filtered strictly to unit 6415 (1 of 2 records)
    expect(await screen.findByText('ต่อสู้โรค NCDs', {}, { timeout: 5_000 })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/อสม\. 1 ราย/)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /หน่วยบริการ: รพ\.สต\.บ้านวังดิน/ })).toBeInTheDocument();
  }, 15_000);

  it('hides ภาพรวมหน่วยบริการ tab & UnitMultiSelect for single-unit STAFF and lands directly on NCDs', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
    vi.spyOn(api, 'getDashboardUnits').mockResolvedValue({
      budgetYear: '2570',
      tambons: ['บ้านกลาง'],
      units: [
        {
          code: '6415',
          name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambon: 'บ้านกลาง',
          coveredTambons: ['บ้านกลาง'],
          villageCount: 3,
        },
      ],
    });
    vi.spyOn(api, 'getNcdsJson').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '2026-10-15T08:00:00Z',
      lastStatus: 'ok',
      total: 1,
      records: [
        {
          unit_code: '6415',
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'อสม. หนึ่ง',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
        },
      ],
    });

    renderDashboard(singleUnitStaff);

    expect(await screen.findByText('ต่อสู้โรค NCDs', {}, { timeout: 5_000 })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /ภาพรวมหน่วยบริการ/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/หน่วยบริการ: รพ\.สต\.บ้านวังดิน/)).toBeInTheDocument();
    // Single-unit NCDs view hides the redundant 1-row UnitPerformanceChart heatmap
    expect(screen.queryByText('ผลการดำเนินงาน NCDs รายหน่วยบริการ')).not.toBeInTheDocument();
  }, 15_000);

  it('lands multi-unit UNIT_ADMIN immediately on ภาพรวมหน่วยบริการ without flashing NCDs and cascades Tambon -> Unit dropdown', async () => {
    const multiUnitAdmin: AuthUser = {
      authorized: true,
      email: 'multi-unit@example.test',
      role: 'UNIT_ADMIN',
      tambon: 'บ้านกลาง,บ้านหนุน',
      unitCode: '6415,6411',
      unitNames: ['โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน'],
    };
    vi.spyOn(api, 'getMe').mockResolvedValue(multiUnitAdmin);
    const ncdsSpy = vi.spyOn(api, 'getNcdsJson');
    const user = userEvent.setup();

    renderDashboard(multiUnitAdmin);

    expect(
      await screen.findByText('ภาพรวมผลงานรายหน่วยบริการ', {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(ncdsSpy).not.toHaveBeenCalled();

    // Select tambon 'บ้านกลาง' -> UnitMultiSelect cascades to show only รพ.สต.บ้านวังดิน
    await user.click(screen.getByRole('button', { name: /ตำบล: ทุกตำบล/ }));
    await user.click(screen.getByText('บ้านกลาง'));
    await user.click(screen.getByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ }));

    expect(screen.getByText('ทุกหน่วยบริการ (1 แห่ง)')).toBeInTheDocument();
  }, 15_000);
});
