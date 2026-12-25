import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { DashboardOverviewUnitRow } from '@/types/api';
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
          updatedAt: '30/09/2569 08:04',
          moduleUpdatedAt: {
            ncds: '30/09/2569 08:01',
            carb: '30/09/2569 08:02',
            elderlyWait: '30/09/2569 08:03',
            elderlyOk: '30/09/2569 08:04',
          },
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
        updatedAt: '16/10/2569 08:04',
        moduleUpdatedAt: {
          ncds: '16/10/2569 08:01',
          carb: '16/10/2569 08:02',
          elderlyWait: '16/10/2569 08:03',
          elderlyOk: '16/10/2569 08:04',
        },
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

describe('OverviewDashboard data dates and missing data (#78)', () => {
  function unitRow(
    unitCode: string,
    unitName: string,
    figures: Partial<DashboardOverviewUnitRow>,
  ): DashboardOverviewUnitRow {
    return {
      unitCode,
      unitName,
      tambon: 'บ้านกลาง',
      coveredTambons: ['บ้านกลาง'],
      villageCount: 1,
      ncdsTotal: 0,
      ncdsAvgPercent: null,
      carbTotal: 0,
      carbAvgPercent: null,
      elderlyScreened: 0,
      elderlyNormal: 0,
      elderlyRisk: 0,
      elderlyWait: 0,
      elderlyCoveragePercent: null,
      elderlyRiskPercent: null,
      ...figures,
    };
  }

  beforeEach(() => {
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2568'],
      syncedYears: ['2570', '2568'],
    });
    // An elderly-only year: one unit with no rows, one at a real 0%, one at 50%
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear: '2568',
      updatedAt: '01/01/2570 08:04',
      moduleUpdatedAt: {
        ncds: null,
        carb: null,
        elderlyWait: '31/12/2569 08:03',
        elderlyOk: '01/01/2570 08:04',
      },
      totals: {
        unitCount: 3,
        villageCount: 3,
        ncdsTotal: 0,
        ncdsAvgPercent: null,
        carbTotal: 0,
        carbAvgPercent: null,
        elderlyScreened: 5,
        elderlyNormal: 5,
        elderlyRisk: 0,
        elderlyWait: 15,
        elderlyCoveragePercent: 25,
        elderlyRiskPercent: 0,
      },
      units: [
        unitRow('A', 'หน่วยไม่มีข้อมูล', {}),
        unitRow('B', 'หน่วยศูนย์', { elderlyWait: 10, elderlyCoveragePercent: 0 }),
        unitRow('C', 'หน่วยครึ่ง', {
          elderlyScreened: 5,
          elderlyNormal: 5,
          elderlyWait: 5,
          elderlyCoveragePercent: 50,
          elderlyRiskPercent: 0,
        }),
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const unitOrder = () =>
    within(screen.getByRole('table'))
      .getAllByRole('rowheader')
      .map((th) => th.getAttribute('title'));

  it('shows the data date of each module and marks modules without data', async () => {
    renderOverview('2568');
    const dates = await screen.findByLabelText('วันที่ของข้อมูลแต่ละชุด');
    expect(dates).toHaveTextContent('31/12/2569 08:03');
    expect(dates).toHaveTextContent('01/01/2570 08:04');
    expect(within(dates).getAllByText('ไม่มีข้อมูล')).toHaveLength(2);
  });

  it('shows "ไม่มีข้อมูล" instead of 0% on the cards and in the table, and keeps a real 0%', async () => {
    renderOverview('2568');
    const table = await screen.findByRole('table');
    const [, noData, zero] = within(table).getAllByRole('row');
    expect(within(noData!).getAllByText('ไม่มีข้อมูล')).toHaveLength(5);
    expect(noData).not.toHaveTextContent('0%');
    expect(within(zero!).getByText('0%')).toBeInTheDocument();

    expect(screen.queryByLabelText(/5 บทบาท NCDs เฉลี่ย .*%/)).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('null');
  });

  it.each(['คัดกรองผู้สูงอายุ', 'รอคัดกรอง'])(
    'sorts units without data last in both directions by %s',
    async (column) => {
      const user = userEvent.setup();
      renderOverview('2568');
      const header = await screen.findByRole('button', { name: column });

      await user.click(header);
      const ascending = unitOrder();
      await user.click(header);
      const descending = unitOrder();

      expect(ascending[2]).toBe('หน่วยไม่มีข้อมูล');
      expect(descending[2]).toBe('หน่วยไม่มีข้อมูล');
      expect(descending.slice(0, 2)).toEqual(ascending.slice(0, 2).toReversed());
    },
  );

  it('exports missing percentages as "ไม่มีข้อมูล"', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    renderOverview('2568');
    await user.click(await screen.findByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    const [rows] = downloadSpy.mock.calls[0]!;
    expect(rows[0]).toMatchObject({ 'ผู้สูงอายุรอคัดกรอง (คน)': 'ไม่มีข้อมูล' });
    expect(rows[1]).toMatchObject({
      'NCDs เฉลี่ย (%)': 'ไม่มีข้อมูล',
      'นับคาร์บ เฉลี่ย (%)': 'ไม่มีข้อมูล',
      'ความก้าวหน้าผู้สูงอายุ (%)': 0,
      'ร้อยละความเสี่ยงผู้สูงอายุ (%)': 'ไม่มีข้อมูล',
    });
  });
});
