import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import * as excelLib from '@/lib/excel';
import { OverviewDashboard } from './overview-dashboard';

function OverviewHarness({ budgetYear }: { budgetYear: string }) {
  const [compareYear, setCompareYear] = useState<string | null>(null);
  return (
    <OverviewDashboard
      budgetYear={budgetYear}
      tambons={[]}
      units={[]}
      compareYear={compareYear}
      onCompareYearChange={setCompareYear}
    />
  );
}

function renderOverview(budgetYear = '2570') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rendered = render(
    <QueryClientProvider client={qc}>
      <OverviewHarness budgetYear={budgetYear} />
    </QueryClientProvider>,
  );
  return { ...rendered, qc };
}

describe('OverviewDashboard Phase 4B YoY & Trends (#34, ADR-0012)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2569', '2568'],
      syncedYears: ['2570', '2569', '2568'],
    });

    vi.spyOn(api, 'getDashboardOverview').mockImplementation(async (params) => {
      if (params?.budgetYear === '2569') {
        return {
          budgetYear: '2569',
          updatedAt: '2026-09-30T08:00:00Z',
          totals: {
            unitCount: 1,
            villageCount: 6,
            ncdsTotal: 20,
            ncdsAvgPercent: 65,
            carbTotal: 20,
            carbAvgPercent: 80,
            elderlyScreened: 40,
            elderlyNormal: 32,
            elderlyRisk: 8,
            elderlyWait: 60,
            elderlyCoveragePercent: 40,
            elderlyRiskPercent: 20,
          },
          units: [
            {
              unitCode: '6415',
              unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
              tambon: 'บ้านกลาง',
              coveredTambons: ['บ้านกลาง'],
              villageCount: 6,
              ncdsTotal: 20,
              ncdsAvgPercent: 65,
              carbTotal: 20,
              carbAvgPercent: 80,
              elderlyScreened: 40,
              elderlyNormal: 32,
              elderlyRisk: 8,
              elderlyWait: 60,
              elderlyCoveragePercent: 40,
              elderlyRiskPercent: 20,
            },
          ],
        };
      }

      return {
        budgetYear: '2570',
        updatedAt: '2026-10-16T08:00:00Z',
        totals: {
          unitCount: 1,
          villageCount: 6,
          ncdsTotal: 22,
          ncdsAvgPercent: 77.5,
          carbTotal: 22,
          carbAvgPercent: 75,
          elderlyScreened: 60,
          elderlyNormal: 51,
          elderlyRisk: 9,
          elderlyWait: 40,
          elderlyCoveragePercent: 60,
          elderlyRiskPercent: 15,
        },
        units: [
          {
            unitCode: '6415',
            unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
            tambon: 'บ้านกลาง',
            coveredTambons: ['บ้านกลาง'],
            villageCount: 6,
            ncdsTotal: 22,
            ncdsAvgPercent: 77.5,
            carbTotal: 22,
            carbAvgPercent: 75,
            elderlyScreened: 60,
            elderlyNormal: 51,
            elderlyRisk: 9,
            elderlyWait: 40,
            elderlyCoveragePercent: 60,
            elderlyRiskPercent: 15,
          },
        ],
      };
    });

    vi.spyOn(api, 'getDashboardTrends').mockImplementation(async (params) => ({
      budgetYear: params?.budgetYear ?? '2570',
      days: params?.days ?? 30,
      points:
        params?.days === 365
          ? []
          : params?.days === 90
            ? [
                {
                  date: '2026-10-16',
                  ncdsTotal: 22,
                  ncdsAvgPercent: 77.5,
                  carbTotal: 22,
                  carbAvgPercent: 75,
                  elderlyScreened: 60,
                  elderlyNormal: 51,
                  elderlyRisk: 9,
                  elderlyWait: 40,
                  elderlyCoveragePercent: 60,
                  elderlyRiskPercent: 15,
                },
              ]
            : [
                {
                  date: '2026-10-10',
                  ncdsTotal: 22,
                  ncdsAvgPercent: 70,
                  carbTotal: 22,
                  carbAvgPercent: 72,
                  elderlyScreened: 50,
                  elderlyNormal: 42,
                  elderlyRisk: 8,
                  elderlyWait: 50,
                  elderlyCoveragePercent: 50,
                  elderlyRiskPercent: 16,
                },
                {
                  date: '2026-10-16',
                  ncdsTotal: 22,
                  ncdsAvgPercent: 77.5,
                  carbTotal: 22,
                  carbAvgPercent: 75,
                  elderlyScreened: 60,
                  elderlyNormal: 51,
                  elderlyRisk: 9,
                  elderlyWait: 40,
                  elderlyCoveragePercent: 60,
                  elderlyRiskPercent: 15,
                },
              ],
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads zero extra YoY or trend queries by default, lazily fetches YoY deltas, exports YoY Excel columns, and never compares a year with itself', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    const { rerender, qc } = renderOverview('2570');

    await waitFor(() => {
      expect(screen.getByText('ภาพรวมผลงานรายหน่วยบริการ')).toBeInTheDocument();
    });

    // Zero extra queries on initial load
    expect(api.getDashboardOverview).toHaveBeenCalledTimes(1);
    expect(api.getDashboardOverview).toHaveBeenCalledWith({
      budgetYear: '2570',
      tambons: undefined,
      units: undefined,
    });
    expect(api.getDashboardTrends).not.toHaveBeenCalled();

    // Select 2569 in YoY comparison selector
    const compareSelect = await screen.findByLabelText('เทียบกับปีงบประมาณ');
    await user.selectOptions(compareSelect, '2569');

    await waitFor(() => {
      expect(api.getDashboardOverview).toHaveBeenCalledWith({
        budgetYear: '2569',
        tambons: undefined,
        units: undefined,
      });
    });

    // Positive & negative delta chips rendered (NCDs +12.5%, CARB -5.0%, Elderly +20.0%)
    await waitFor(() => {
      expect(screen.getAllByText('▲ +12.5%').length).toBeGreaterThan(0);
      expect(screen.getAllByText('▼ -5.0%').length).toBeGreaterThan(0);
      expect(screen.getAllByText('▲ +20.0%').length).toBeGreaterThan(0);
    });

    // Aggregate Excel export includes 4 YoY delta columns and `_vs_2569_` filename
    await user.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [exportedRows, exportedFilename] = downloadSpy.mock.calls[0]!;
    expect(exportedFilename).toMatch(/^overview_2570_vs_2569_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(exportedRows[0]).toMatchObject({
      'NCDs เทียบปี 2569 (%)': 12.5,
      'นับคาร์บ เทียบปี 2569 (%)': -5,
      'ผู้สูงอายุ เทียบปี 2569 (%)': 20,
      'ความเสี่ยงเทียบปี 2569 (%)': -5,
    });

    // The base year itself is not a comparison option
    rerender(
      <QueryClientProvider client={qc}>
        <OverviewHarness budgetYear="2569" />
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(screen.getByLabelText('เทียบกับปีงบประมาณ')).toHaveValue('');
    });
  });

  it('lazily fetches /api/dashboard/trends only when expanded and supports 30/90/365 range switching & empty/single-point states', async () => {
    const user = userEvent.setup();
    renderOverview('2570');

    const toggleBtn = await screen.findByRole('button', { name: /แนวโน้มความก้าวหน้าตามเวลา/ });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(api.getDashboardTrends).not.toHaveBeenCalled();

    // Expand card -> lazily fetches 30-day trend series
    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    await waitFor(() => {
      expect(api.getDashboardTrends).toHaveBeenCalledWith({
        budgetYear: '2570',
        days: 30,
        tambons: undefined,
        units: undefined,
      });
    });
    expect(
      await screen.findByRole('img', { name: /กราฟเส้นแนวโน้มความก้าวหน้าตามเวลา จำนวน 2 วัน/ }),
    ).toBeInTheDocument();

    // Switch to 90 days -> single-point baseline guidance shown
    await user.click(screen.getByRole('button', { name: '90 วัน' }));
    await waitFor(() => {
      expect(api.getDashboardTrends).toHaveBeenCalledWith({
        budgetYear: '2570',
        days: 90,
        tambons: undefined,
        units: undefined,
      });
    });
    expect(await screen.findByText(/ขณะนี้มีจุดข้อมูลตั้งต้น 1 วัน/)).toBeInTheDocument();

    // Switch to 365 days -> empty state guidance shown
    await user.click(screen.getByRole('button', { name: 'ทั้งปี' }));
    await waitFor(() => {
      expect(api.getDashboardTrends).toHaveBeenCalledWith({
        budgetYear: '2570',
        days: 365,
        tambons: undefined,
        units: undefined,
      });
    });
    expect(await screen.findByText(/ยังไม่มีประวัติรายวันในช่วงทั้งปีที่เลือก/)).toBeInTheDocument();
  });
});
