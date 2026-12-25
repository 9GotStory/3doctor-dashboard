import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { ElderlyDashboard } from './elderly-dashboard';

function renderElderly() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ElderlyDashboard tambons={[]} units={['6415']} budgetYear="2570" />
    </QueryClientProvider>,
  );
}

describe('ElderlyDashboard Phase 4A (#32, ADR-0011)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getElderlyJson').mockResolvedValue({
      budgetYear: '2570',
      wait: {
        updatedAt: '2026-10-15T08:10:00Z',
        lastStatus: 'ok',
        total: 3,
        records: [],
      },
      screened: {
        total: 2,
        updatedAt: '2026-10-15T08:15:00Z',
        lastStatus: 'ok',
        summary: {
          normal: 1,
          risk: 1,
          tambons: [{ name: 'บ้านกลาง', normal: 1, risk: 1 }],
          units: [
            {
              unitCode: '6415',
              unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
              tambon: 'บ้านกลาง',
              screened: 2,
              normal: 1,
              risk: 1,
              wait: 3,
              coveragePercent: 40,
              riskPercent: 50,
            },
          ],
          dimCounts: {
            'ด้านที่ 1': { total: 2, risk: 1 },
          },
        },
      },
      allTambons: ['บ้านกลาง'],
    });

    vi.spyOn(api, 'getElderlyActionPlan').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '2026-10-15T08:15:00Z',
      totals: {
        waitTotal: 3,
        screenedTotal: 2,
        villageCount: 2,
        screenerCount: 2,
      },
      villages: [
        {
          villageKey: 'บ้านกลาง|9',
          tambon: 'บ้านกลาง',
          villageNo: 9,
          villageName: 'บ้านวังดิน',
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          waitCount: 2,
          screenerCount: 1,
        },
      ],
      screeners: [
        {
          screenerHash: 'a'.repeat(32),
          screenerName: 'นางสมศรี วังตัวอย่าง',
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          tambons: ['บ้านกลาง'],
          villages: ['หมู่ 9 บ้านวังดิน'],
          waitCount: 2,
          screenedCount: 2,
          coveragePercent: 50,
        },
      ],
    });

    vi.spyOn(api, 'getElderlyWait').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '2026-10-15T08:10:00Z',
      lastStatus: 'ok',
      total: 2,
      page: 1,
      pages: 1,
      villages: [
        {
          key: 'บ้านกลาง|9',
          label: 'หมู่ 9 บ้านวังดิน',
          tambon: 'บ้านกลาง',
          villageNo: 9,
          villageName: 'บ้านวังดิน',
          count: 2,
        },
      ],
      records: [
        {
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'กิตติ วังตัวอย่าง',
          'อายุ (ปี)': 72,
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '9',
          ชื่อหมู่บ้าน: 'บ้านวังดิน',
          หน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          'อสม.รับผิดชอบ': 'นางสมศรี วังตัวอย่าง',
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads overview lazily without calling /wait or /action-plan, then drills down from village action plan into filtered /wait', async () => {
    const waitSpy = vi.spyOn(api, 'getElderlyWait');
    const actionPlanSpy = vi.spyOn(api, 'getElderlyActionPlan');
    const user = userEvent.setup();

    renderElderly();

    expect(await screen.findByText('ผู้สูงอายุ')).toBeInTheDocument();
    expect(waitSpy).not.toHaveBeenCalled();
    expect(actionPlanSpy).not.toHaveBeenCalled();

    // Open Action Plan sub-tab -> triggers lazy /api/elderly/action-plan
    await user.click(screen.getByRole('tab', { name: /ใบงานรายหมู่บ้าน/ }));
    expect(await screen.findByText('สรุปผู้สูงอายุรอคัดกรองรายหมู่บ้าน')).toBeInTheDocument();
    expect(actionPlanSpy).toHaveBeenCalledTimes(1);

    // Toggle to Screener view and verify volunteer name + coverage %
    await user.click(screen.getByRole('button', { name: /ราย อสม\.รับผิดชอบ/ }));
    expect(screen.getAllByText('นางสมศรี วังตัวอย่าง').length).toBeGreaterThan(0);

    // Toggle back to Village view and click ดูรายชื่อ -> jumps to รอคัดกรอง filtered to หมู่ 9
    await user.click(screen.getByRole('button', { name: /รายหมู่บ้าน/ }));
    const inspectBtns = screen.getAllByRole('button', {
      name: 'ดูรายชื่อรอคัดกรอง หมู่ 9 บ้านวังดิน',
    });
    await user.click(inspectBtns[0]!);

    await waitFor(() => {
      expect(waitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          village: 'บ้านกลาง|9',
          budgetYear: '2570',
        }),
      );
    });
    expect(await screen.findByText(/กิตติ วังตัวอย่าง/)).toBeInTheDocument();
  }, 15_000);
});
