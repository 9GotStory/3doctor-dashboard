import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import * as excelLib from '@/lib/excel';
import { keepWords } from './format';
import { OverviewDashboard } from './overview-dashboard';
import { makeUnitRow } from './test-fixtures';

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
            ncdsDone: [20, 18, 15, 12, 0, 0],
            ncdsNotStarted: 2,
            carbTotal: 20,
            carbAvgPercent: 80,
            carbDone: [18, 15],
            carbNotStarted: 4,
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
              ncdsDone: [20, 18, 15, 12, 0, 0],
              ncdsNotStarted: 2,
              carbTotal: 20,
              carbAvgPercent: 80,
              carbDone: [18, 15],
              carbNotStarted: 4,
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
          ncdsDone: [20, 18, 15, 12, 0, 0],
          ncdsNotStarted: 2,
          carbTotal: 22,
          carbAvgPercent: 75,
          carbDone: [18, 15],
          carbNotStarted: 4,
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
            ncdsDone: [20, 18, 15, 12, 0, 0],
            ncdsNotStarted: 2,
            carbTotal: 22,
            carbAvgPercent: 75,
            carbDone: [18, 15],
            carbNotStarted: 4,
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
                  ncdsDone: [20, 18, 15, 12, 0, 0],
                  ncdsNotStarted: 2,
                  carbTotal: 22,
                  carbAvgPercent: 75,
                  carbDone: [18, 15],
                  carbNotStarted: 4,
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
                  ncdsDone: [20, 18, 15, 12, 0, 0],
                  ncdsNotStarted: 2,
                  carbTotal: 22,
                  carbAvgPercent: 72,
                  carbDone: [18, 15],
                  carbNotStarted: 4,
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
                  ncdsDone: [20, 18, 15, 12, 0, 0],
                  ncdsNotStarted: 2,
                  carbTotal: 22,
                  carbAvgPercent: 75,
                  carbDone: [18, 15],
                  carbNotStarted: 4,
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

  it('loads zero extra YoY or trend queries by default, lazily fetches the earlier year for its markers and Excel columns, and never compares a year with itself', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    const { rerender, qc } = renderOverview('2570');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'หน่วยบริการ 1 แห่ง' })).toBeInTheDocument();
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

    // The legend explains the marker once the earlier year has loaded
    await waitFor(() => {
      expect(screen.getAllByText(/วงกลมแสดงผลงานเมื่อสิ้นปีงบประมาณ 2569/)).toHaveLength(2);
    });
    // Items carry the marker too, not only the three jobs
    expect(
      screen.getByRole('img', {
        name: /คัดกรองตนเอง ร้อยละ [\d.]+ \([^)]+\) สิ้นปี 2569 ทำได้ร้อยละ 100\.0/,
      }),
    ).toBeInTheDocument();

    // The aggregate Excel export carries last year's results and the filename says so
    await user.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [exportedRows, exportedFilename] = downloadSpy.mock.calls[0]!;
    expect(exportedFilename).toMatch(/^overview_2570_vs_2569_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(exportedRows[0]).toMatchObject({
      'NCDs เฉลี่ย (%)': 77.5,
      'NCDs อสม. ที่ยังไม่เริ่ม (คน)': 2,
      'เยี่ยมบ้าน (อสม. ที่ทำแล้ว)': 0,
      'สิ้นปี 2569 NCDs เฉลี่ย (%)': 65,
      'สิ้นปี 2569 นับคาร์บ เฉลี่ย (%)': 80,
      'สิ้นปี 2569 ผู้สูงอายุ คัดกรองแล้ว (%)': 40,
    });

    // Neither the year shown nor a later one is a comparison option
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

describe('Pace header and unit roster (#82, ADR-0016)', () => {
  const slow = makeUnitRow('S', {
    unitName: 'หน่วยช้า',
    elderlyScreened: 10,
    elderlyWait: 90,
    elderlyCoveragePercent: 10,
    ncdsTotal: 20,
    ncdsAvgPercent: 5,
    ncdsDone: [4, 2, 0, 0, 0, 0],
    ncdsNotStarted: 15,
    carbTotal: 20,
    carbAvgPercent: 2.5,
    carbDone: [1, 0],
    carbNotStarted: 19,
  });
  const fast = makeUnitRow('F', {
    unitName: 'หน่วยเร็ว',
    elderlyScreened: 90,
    elderlyWait: 10,
    elderlyCoveragePercent: 90,
    ncdsTotal: 10,
    ncdsAvgPercent: 50,
    ncdsDone: [5, 5, 5, 5, 5, 5],
    ncdsNotStarted: 5,
    carbTotal: 10,
    carbAvgPercent: 50,
    carbDone: [5, 5],
    carbNotStarted: 5,
  });
  const none = makeUnitRow('N', { unitName: 'หน่วยไม่มีข้อมูล' });
  const unmapped = makeUnitRow('', { isUnmapped: true, elderlyScreened: 7 });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00+07:00') });
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570'],
      syncedYears: ['2570'],
    });
    vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
      budgetYear: '2570',
      unitCode: 'S',
      waitVillages: [],
      citizensScreened: null,
      citizensInvited: null,
    });
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      moduleUpdatedAt: {
        ncds: '24/12/2569 08:01',
        carb: '24/12/2569 08:02',
        elderlyWait: '24/12/2569 08:03',
        elderlyOk: '24/12/2569 08:04',
      },
      totals: {
        unitCount: 3,
        villageCount: 3,
        ncdsTotal: 30,
        ncdsAvgPercent: 20,
        ncdsDone: [9, 7, 5, 5, 5, 5],
        ncdsNotStarted: 20,
        carbTotal: 30,
        carbAvgPercent: 18.3,
        carbDone: [6, 5],
        carbNotStarted: 24,
        elderlyScreened: 107,
        elderlyNormal: 107,
        elderlyRisk: 0,
        elderlyWait: 100,
        elderlyCoveragePercent: 51.7,
        elderlyRiskPercent: 0,
      },
      units: [slow, fast, none, unmapped],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const rowNames = () =>
    screen
      .getAllByRole('button', { name: /หมู่บ้าน/ })
      .map((button) => button.querySelector('strong')?.textContent);

  it('states the elapsed days and which jobs are ahead or behind', async () => {
    renderOverview('2570');
    const heading = await screen.findByRole('heading', { name: /ผ่านไปแล้ว 85 จาก 365 วัน/ });
    expect(heading).toHaveTextContent(keepWords('งานคัดกรองผู้สูงอายุคืบหน้าเร็วกว่าเวลาที่ผ่านไป'));
    expect(heading).toHaveTextContent(keepWords('ส่วนงาน 5 บทบาท NCDs และงานนับคาร์บยังช้ากว่า'));
    expect(
      screen.getByText(
        'ข้อมูลล่าสุดเมื่อวันที่ 24 ธ.ค. 2569 เวลา 08.04 น. จากหน่วยบริการ 3 แห่ง รวม 3 หมู่บ้าน และ อสม. 30 คน',
      ),
    ).toBeInTheDocument();
  });

  it('gives the chart a text alternative that follows the item details', async () => {
    const user = userEvent.setup();
    renderOverview('2570');
    const chart = await screen.findByRole('img', { name: /คัดกรองผู้สูงอายุ ร้อยละ 51\.7/ });
    expect(chart).toHaveAccessibleName(/อสม\. ที่ยังไม่เริ่ม 20 คน/);
    expect(chart).toHaveAccessibleName(/เยี่ยมบ้าน ร้อยละ 16\.7 \(5 จาก 30 คน\)/);

    await user.click(screen.getByRole('button', { name: 'ซ่อนรายละเอียดรายบทบาท' }));
    expect(chart).not.toHaveAccessibleName(/เยี่ยมบ้าน/);
  });

  it('filters by question, shows how many units match, and says when none do', async () => {
    const user = userEvent.setup();
    renderOverview('2570');
    const slowChip = await screen.findByRole('button', { name: /^ช้ากว่าเวลา.* 1$/ });
    expect(rowNames()).toEqual(['หน่วยช้า', 'หน่วยเร็ว', 'หน่วยไม่มีข้อมูล']);

    await user.click(slowChip);
    expect(slowChip).toHaveAttribute('aria-pressed', 'true');
    expect(rowNames()).toEqual(['หน่วยช้า']);

    await user.click(screen.getByRole('button', { name: /^ทุกหน่วยบริการ/ }));
    await user.selectOptions(screen.getByLabelText('เรียงตาม'), 'name');
    expect(rowNames()).toEqual(['หน่วยช้า', 'หน่วยไม่มีข้อมูล', 'หน่วยเร็ว']);
  });

  it('keeps people without a unit out of the list and explains them below it', async () => {
    renderOverview('2570');
    expect(await screen.findByText(/7 คน ซึ่งยังระบุหน่วยบริการไม่ได้ ส่วน สสอ\.สอง/)).toBeInTheDocument();
    expect(rowNames()).toHaveLength(3);
  });

  it('opens a row in place with the keyboard and keeps focus on it', async () => {
    const user = userEvent.setup();
    renderOverview('2570');
    const row = await screen.findByRole('button', { name: /^หน่วยช้า/ });
    row.focus();
    await user.keyboard('{Enter}');
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(row).toHaveFocus();
  });

  it('loads the counts behind a row only when it opens, and ranks villages up to eight', async () => {
    const detail = vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
      budgetYear: '2570',
      unitCode: 'S',
      waitVillages: [
        ...Array.from({ length: 10 }, (_, i) => ({
          tambon: 'บ้านกลาง',
          villageNo: i + 1,
          villageName: '',
          count: 20 - i,
        })),
        { tambon: 'บ้านกลาง', villageNo: null, villageName: '', count: 50 },
      ],
      citizensScreened: 1234,
      citizensInvited: 0,
    });
    const user = userEvent.setup();
    renderOverview('2570');
    const row = await screen.findByRole('button', { name: /^หน่วยช้า/ });
    expect(detail).not.toHaveBeenCalled();
    await user.click(row);

    expect(await screen.findByText('หมู่ 8')).toBeInTheDocument();
    expect(screen.queryByText('หมู่ 9')).not.toBeInTheDocument();
    expect(screen.getByText('และอีก 2 หมู่บ้าน')).toBeInTheDocument();
    expect(screen.getByText(/^ไม่ระบุหมู่บ้าน/)).toHaveTextContent('50 คน');
    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByText(/อันดับ 1 จากหน่วยบริการ 2 แห่ง.*หมู่ 1 จำนวน 20 คน/)).toBeInTheDocument();
    expect(detail).toHaveBeenCalledWith({ budgetYear: '2570', unitCode: 'S', tambons: [] });
  });

  it('keeps the rest of an opened row when the village counts fail, and offers a retry', async () => {
    const detail = vi
      .spyOn(api, 'getDashboardUnitDetail')
      .mockRejectedValue(new Error('เครือข่ายขัดข้อง'));
    const user = userEvent.setup();
    renderOverview('2570');
    await user.click(await screen.findByRole('button', { name: /^หน่วยช้า/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'โหลดยอดรายหมู่บ้านและจำนวนประชาชนไม่สำเร็จ',
    );
    expect(screen.getByText('4/20')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    // A retry that fails again must not drop keyboard focus
    expect(await screen.findByRole('button', { name: 'ลองใหม่' })).toHaveFocus();
  });

  it('exports the filtered units, and adds the unmapped row only to the full list', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    renderOverview('2570');
    const exportButton = await screen.findByRole('button', { name: /ส่งออก Excel/ });
    await user.click(exportButton);
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    expect(downloadSpy.mock.calls[0]![0]).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: /^ช้ากว่าเวลา/ }));
    await user.click(exportButton);
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(2));
    expect(downloadSpy.mock.calls[1]![0]).toHaveLength(1);
  });
});

describe('OverviewDashboard with a year that misses modules (#78)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2568'],
      syncedYears: ['2570', '2568'],
    });
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear: '2568',
      updatedAt: '30/09/2568 08:04',
      moduleUpdatedAt: {
        ncds: null,
        carb: null,
        elderlyWait: '29/09/2568 08:03',
        elderlyOk: '30/09/2568 08:04',
      },
      totals: {
        unitCount: 3,
        villageCount: 3,
        ncdsTotal: 0,
        ncdsAvgPercent: null,
        ncdsDone: [0, 0, 0, 0, 0, 0],
        ncdsNotStarted: 0,
        carbTotal: 0,
        carbAvgPercent: null,
        carbDone: [0, 0],
        carbNotStarted: 0,
        elderlyScreened: 5,
        elderlyNormal: 5,
        elderlyRisk: 0,
        elderlyWait: 15,
        elderlyCoveragePercent: 25,
        elderlyRiskPercent: 0,
      },
      units: [
        makeUnitRow('A', { unitName: 'หน่วยไม่มีข้อมูล' }),
        makeUnitRow('B', {
          unitName: 'หน่วยศูนย์',
          elderlyWait: 10,
          elderlyCoveragePercent: 0,
        }),
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('states results without a pace verdict, and names older and missing modules', async () => {
    renderOverview('2568');
    const heading = await screen.findByRole('heading', { name: /ผลงานเมื่อสิ้นปีงบประมาณ 2568/ });
    // The matcher turns a no-break space in the page into a plain one
    expect(heading).toHaveTextContent(
      keepWords('งานคัดกรองผู้สูงอายุทำได้ร้อยละ 25').replaceAll('\u00a0', ' '),
    );
    expect(heading).not.toHaveTextContent('เวลาที่ผ่านไป');
    expect(screen.getByText(/เป็นของวันที่ 29 ก\.ย\. 2568/)).toHaveTextContent(
      keepWords('ยังไม่มีข้อมูล 5 บทบาท NCDs และนับคาร์บในปีงบประมาณนี้'),
    );
    expect(screen.queryByRole('button', { name: /^ช้ากว่าเวลา/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^ยังไม่มีผลงาน/ })).not.toBeInTheDocument();
  });

  it('shows "ไม่มีข้อมูล" instead of 0%, and keeps a real 0%', async () => {
    renderOverview('2568');
    const missing = await screen.findByRole('button', { name: /^หน่วยไม่มีข้อมูล/ });
    expect(within(missing).getAllByText('ไม่มีข้อมูล')).toHaveLength(3);
    expect(missing).not.toHaveTextContent('%');
    expect(
      within(screen.getByRole('button', { name: /^หน่วยศูนย์/ })).getByText('0%'),
    ).toBeInTheDocument();
  });

  it('exports missing figures as "ไม่มีข้อมูล"', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    renderOverview('2568');
    await user.click(await screen.findByRole('button', { name: /ส่งออก Excel/ }));
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    const [rows] = downloadSpy.mock.calls[0]!;
    // Units without data come last
    expect(rows[0]).toMatchObject({
      'NCDs เฉลี่ย (%)': 'ไม่มีข้อมูล',
      'นับคาร์บ อสม. ที่ยังไม่เริ่ม (คน)': 'ไม่มีข้อมูล',
      'ผู้สูงอายุ คัดกรองแล้ว (%)': 0,
      'ผู้สูงอายุ เสี่ยง (%)': 'ไม่มีข้อมูล',
    });
    expect(rows[1]).toMatchObject({
      'ผู้สูงอายุ คัดกรองแล้ว (คน)': 'ไม่มีข้อมูล',
      'ผู้สูงอายุ รอคัดกรอง (คน)': 'ไม่มีข้อมูล',
      'ผู้สูงอายุ ปกติ (คน)': 'ไม่มีข้อมูล',
      'ผู้สูงอายุ เสี่ยง (คน)': 'ไม่มีข้อมูล',
    });
  });
});
