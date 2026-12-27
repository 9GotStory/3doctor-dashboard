import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { UnitVolunteersResponse, VolunteersStarted } from '@/types/api';
import * as excelLib from '@/lib/excel';
import { keepWords } from './format';
import { OverviewDashboard } from './overview-dashboard';
import { makeUnitRow } from './test-fixtures';

function OverviewHarness({ budgetYear, tambons = [] }: { budgetYear: string; tambons?: string[] }) {
  const [compareYear, setCompareYear] = useState<string | null>(null);
  return (
    <OverviewDashboard
      budgetYear={budgetYear}
      tambons={tambons}
      units={[]}
      compareYear={compareYear}
      onCompareYearChange={setCompareYear}
    />
  );
}

function renderOverview(budgetYear = '2570', tambons: string[] = []) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rendered = render(
    <QueryClientProvider client={qc}>
      <OverviewHarness budgetYear={budgetYear} tambons={tambons} />
    </QueryClientProvider>,
  );
  return { ...rendered, qc };
}

beforeEach(() => {
  vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
    budgetYear: '2570',
    total: null,
    units: [],
  });
});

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
          makeUnitRow('6411', { unitName: 'หน่วยไม่มีข้อมูล' }),
        ],
      };
    });

    vi.spyOn(api, 'getDashboardTrends').mockResolvedValue({
      budgetYear: '2570',
      days: 7,
      from: '2026-10-10',
      to: '2026-10-16',
      jobs: { elderly: null, ncds: null, carb: null },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads zero extra YoY or trend queries by default, lazily fetches the earlier year for its markers and Excel columns, and never compares a year with itself', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi.spyOn(excelLib, 'downloadExcel').mockResolvedValue(undefined);
    const { rerender, qc } = renderOverview('2570');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'หน่วยบริการ 2 แห่ง' })).toBeInTheDocument();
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
      expect(screen.getAllByText(/วงกลมคือ/)).toHaveLength(2);
    });
    // Items carry the marker too, not only the three jobs
    expect(
      screen.getByRole('img', {
        name: /คัดกรองตนเอง ร้อยละ [\d.]+ \([^)]+\) สิ้นปี 2569 ทำได้ร้อยละ 100\.0/,
      }),
    ).toBeInTheDocument();

    // The aggregate Excel export carries last year's results and the filename says so
    await user.click(screen.getByRole('button', { name: /ดาวน์โหลด Excel/ }));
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

  it('asks for the work of the last 7 days only when the card is opened', async () => {
    renderOverview('2570');
    const toggle = await screen.findByRole('button', { name: /ผลงานตามช่วงเวลา/ });
    expect(api.getDashboardTrends).not.toHaveBeenCalled();

    await userEvent.setup().click(toggle);
    await waitFor(() => {
      expect(api.getDashboardTrends).toHaveBeenCalledWith({
        budgetYear: '2570',
        days: 7,
        tambons: undefined,
        units: undefined,
      });
    });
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
      .getAllByRole('button', { name: /^หน่วย/ })
      .map((button) => button.querySelector('strong')?.textContent);

  it('states the elapsed days and which jobs are ahead or behind', async () => {
    renderOverview('2570');
    const heading = await screen.findByRole('heading', { name: /ผ่านไปแล้ว 85 จาก 365 วัน/ });
    expect(heading).toHaveTextContent(keepWords('งาน 5 บทบาท NCDs และงานนับคาร์บช้ากว่าเวลาที่ผ่านไป'));
    expect(screen.getByText('ข้อมูลวันที่ 24 ธ.ค. 2569 เวลา 08.04 น.')).toBeInTheDocument();
  });

  it('gives the chart a text alternative that follows the item details', async () => {
    const user = userEvent.setup();
    renderOverview('2570');
    const chart = await screen.findByRole('img', { name: /คัดกรองผู้สูงอายุ ร้อยละ 51\.7/ });
    expect(chart).toHaveAccessibleName(/อสม\. ที่ยังไม่เริ่ม 20 คน/);
    expect(chart).toHaveAccessibleName(/เยี่ยมบ้าน ร้อยละ 16\.7 \(5 จาก 30 คน\)/);

    await user.click(screen.getByRole('button', { name: 'ซ่อนแต่ละรายการ' }));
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
    expect(await screen.findByText(/7 คน ที่ยังไม่ทราบหน่วยบริการ/)).toBeInTheDocument();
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
    expect(screen.getByText(/มากเป็นอันดับ 1 จาก 2 แห่ง/)).toBeInTheDocument();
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
    const exportButton = await screen.findByRole('button', { name: /ดาวน์โหลด Excel/ });
    await user.click(exportButton);
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(1));
    expect(downloadSpy.mock.calls[0]![0]).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: /^ช้ากว่าเวลา/ }));
    await user.click(exportButton);
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledTimes(2));
    expect(downloadSpy.mock.calls[1]![0]).toHaveLength(1);
  });
});

describe('Overview of one service unit (#173, ADR-0026)', () => {
  const only = makeUnitRow('S', {
    unitName: 'หน่วยหนึ่ง',
    coveredTambons: ['บ้านกลาง', 'บ้านหนุน'],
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
  const showUnits = (budgetYear: string, units = [only]) =>
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear,
      updatedAt: '24/12/2569 08:04',
      moduleUpdatedAt: {
        ncds: '24/12/2569 08:01',
        carb: '24/12/2569 08:02',
        elderlyWait: '24/12/2569 08:03',
        elderlyOk: '24/12/2569 08:04',
      },
      totals: { ...only, unitCount: 1, villageCount: 10 },
      units,
    });
  const villagesOf = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      tambon: 'บ้านกลาง',
      villageNo: i + 1,
      villageName: 'ตัวอย่าง',
      count: 20 - i,
    }));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00+07:00') });
    vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2569'],
      syncedYears: ['2570', '2569'],
    });
    vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
      budgetYear: '2570',
      unitCode: 'S',
      waitVillages: [
        ...villagesOf(10),
        { tambon: 'บ้านกลาง', villageNo: null, villageName: '', count: 5 },
      ],
      citizensScreened: null,
      citizensInvited: null,
    });
    showUnits('2570');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows its sections in the agreed order, and nothing that compares units', async () => {
    const { container } = renderOverview('2570');
    await screen.findByText('ต.บ้านกลาง หมู่ 1 ตัวอย่าง');

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      expect.stringContaining('ผ่านไปแล้ว 85 จาก 365 วัน'),
      'การเริ่มงานของ อสม.',
      keepWords('ผู้รอคัดกรองรายหมู่บ้าน'),
    ]);
    expect(screen.getByRole('button', { name: /ผลงานตามช่วงเวลา/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ดาวน์โหลด Excel/ })).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent(/อันดับ|ประเด็นหารือ|รอคัดกรองมากที่สุด|รายการหน่วยบริการ/);
  });

  it('lists every village, and the people whose village is not known', async () => {
    renderOverview('2570');
    const list = await screen.findByRole('list', { name: keepWords('ผู้รอคัดกรองรายหมู่บ้าน') });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent(/หมู่ 1 ตัวอย่าง\s*20 คน/);
    expect(screen.getByText(/ยังระบุหมู่บ้านไม่ได้/)).toHaveTextContent('5 คน');
    expect(api.getDashboardUnitDetail).toHaveBeenCalledWith({
      budgetYear: '2570',
      unitCode: 'S',
      tambons: [],
    });
  });

  it('keeps the rest of the page when the villages fail, and offers a retry', async () => {
    vi.spyOn(api, 'getDashboardUnitDetail').mockRejectedValue(new Error('เครือข่ายขัดข้อง'));
    const user = userEvent.setup();
    renderOverview('2570');
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดยอดรายหมู่บ้านไม่สำเร็จ');
    expect(screen.getByRole('heading', { name: /ผ่านไปแล้ว/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(api.getDashboardUnitDetail).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: 'ลองใหม่' })).toHaveFocus();
  });

  it('says that nobody waits', async () => {
    vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
      budgetYear: '2570',
      unitCode: 'S',
      waitVillages: [],
      citizensScreened: null,
      citizensInvited: null,
    });
    renderOverview('2570');
    expect(await screen.findByText(keepWords('คัดกรองผู้สูงอายุครบทุกคนแล้ว'))).toBeInTheDocument();
  });

  it('speaks of a past year as ended', async () => {
    showUnits('2569');
    const { container } = renderOverview('2569');
    expect(
      await screen.findByRole('heading', { name: keepWords('ผู้ที่ไม่ได้คัดกรองของแต่ละหมู่บ้าน') }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /ไม่ได้คัดกรอง 90 คน/ })).toHaveAccessibleName(
      /อสม\. ที่ไม่ได้เริ่ม 15 คน/,
    );
    expect(container.textContent?.replaceAll('\u2060', '')).not.toMatch(/ยังไม่เริ่ม|รอคัดกรอง/);
  });

  describe('items not done and ขั้นต่อไป of each อสม. (#203, ADR-0028)', () => {
    type Volunteer = NonNullable<UnitVolunteersResponse['volunteers']>[number];
    const volunteer = (name: string, overrides: Partial<Volunteer> = {}): Volunteer => ({
      name,
      people: 1,
      sharedBy: 1,
      village: null,
      ncdsDone: 6,
      carbDone: 2,
      notOnReports: [],
      ncdsMissing: [],
      carbMissing: [],
      nextSteps: { ncds: null, carb: null, elderly: null },
      screened: 3,
      waiting: 0,
      screenerHash: null,
      ...overrides,
    });
    const showVolunteers = (volunteers: Volunteer[], isYearEnded = false) => {
      const budgetYear = isYearEnded ? '2569' : '2570';
      const figures = {
        volunteers: [volunteers.length, 0, 0, 0],
        waiting: [0, 0, 0, 0],
        waitingUnmatched: 0,
      } satisfies VolunteersStarted;
      showUnits(budgetYear);
      vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
        budgetYear,
        total: figures,
        units: [{ unitCode: 'S', unitName: 'หน่วยหนึ่ง', ...figures }],
      });
      vi.spyOn(api, 'getUnitVolunteers').mockResolvedValue({
        budgetYear,
        unitCode: 'S',
        isYearEnded,
        volunteers,
        waitingUnmatched: 0,
        registryStatus: 'ok',
      });
      return budgetYear;
    };
    const rowOf = async (name: string) => {
      const list = await screen.findByRole('table', { name: 'รายชื่อ อสม. และงานทั้ง 3' });
      const row = within(list)
        .getAllByRole('row')
        .find((item) => item.textContent?.includes(name));
      return row?.textContent?.replaceAll('\u2060', '').replaceAll('\u00a0', ' ');
    };
    const behind = volunteer('นางหนึ่ง ทดสอบ', {
      ncdsDone: 4,
      carbDone: 0,
      ncdsMissing: [4, 5],
      carbMissing: [0, 1],
      nextSteps: {
        ncds: { kind: 'items', items: [4] },
        carb: { kind: 'items', items: [0, 1] },
        elderly: { kind: 'screen', people: 12 },
      },
      waiting: 12,
    });
    const idle = volunteer('นางสอง ทดสอบ', {
      ncdsDone: 0,
      carbDone: 1,
      ncdsMissing: [0, 1, 2, 3, 4, 5],
      carbMissing: [1],
      nextSteps: {
        ncds: { kind: 'items', items: [0] },
        carb: { kind: 'items', items: [1] },
        elderly: null,
      },
    });

    it('says in the row which items are missing and what comes next in each job', async () => {
      renderOverview(showVolunteers([behind, idle]));
      const first = await rowOf('นางหนึ่ง');
      expect(first).toMatch(/4 จาก 6\s*ยังไม่ได้ทำ เยี่ยมบ้านและร่วมรณรงค์\s*ขั้นต่อไป เยี่ยมบ้าน/);
      expect(first).toMatch(/0 จาก 2\s*ยังไม่ได้ทำทั้ง 2 รายการ\s*ขั้นต่อไป นับของตนเองและนับให้ประชาชน/);
      expect(first).toMatch(/3 จาก 15 คน\s*ขั้นต่อไป คัดกรองอีก 12 คน/);
      const second = await rowOf('นางสอง');
      expect(second).toMatch(/0 จาก 6\s*ยังไม่ได้ทำทั้ง 6 รายการ\s*ขั้นต่อไป คัดกรองตนเอง/);
      expect(second).toMatch(/1 จาก 2\s*ยังไม่ได้ทำ นับให้ประชาชน\s*ขั้นต่อไป นับให้ประชาชน/);
    });

    it('says that everything is done, without a next step', async () => {
      renderOverview(showVolunteers([volunteer('นางสาม ทดสอบ')]));
      const row = await rowOf('นางสาม');
      expect(row).toMatch(/ทำครบ 6 รายการ.*นับครบทั้ง 2 รายการ.*คัดกรองครบแล้ว/);
      expect(row).not.toMatch(/ขั้นต่อไป|ยังไม่ได้ทำ/);
    });

    it('does not call the screening complete when only a part of the unit is on view', async () => {
      renderOverview(showVolunteers([volunteer('นางสาม ทดสอบ')]), ['บ้านกลาง']);
      expect(await rowOf('นางสาม')).not.toContain('คัดกรองครบแล้ว');
    });

    it('calls it complete when every tambon of the unit is chosen', async () => {
      renderOverview(showVolunteers([volunteer('นางสาม ทดสอบ')]), ['บ้านกลาง', 'บ้านหนุน']);
      expect(await rowOf('นางสาม')).toContain('คัดกรองครบแล้ว');
    });

    it('states nothing that the data does not know', async () => {
      const unknown = { ncdsMissing: null, carbMissing: null };
      renderOverview(
        showVolunteers([
          volunteer('นางซ้ำ ทดสอบ', { people: 2, sharedBy: 2, ...unknown }),
          volunteer('นางห้า ทดสอบ', { ncdsDone: 0, ncdsMissing: null, notOnReports: ['ncds'] }),
          volunteer('นางคู่ ทดสอบ', {
            people: 2,
            sharedBy: 2,
            carbDone: 0,
            ...unknown,
            notOnReports: ['carb'],
          }),
        ]),
      );
      const shared = await rowOf('นางซ้ำ');
      expect(shared).toContain('ชื่อซ้ำ 2 คน แยกผลงานไม่ได้');
      expect(shared).not.toMatch(/ยังไม่ได้ทำ|ขั้นต่อไป|ครบ|ไม่มีชื่อ/);
      const absent = await rowOf('นางห้า');
      expect(absent).toMatch(/ไม่มีชื่อในรายงาน.*นับครบทั้ง 2 รายการ/);
      expect(absent).not.toContain('0 จาก 6');
      const both = await rowOf('นางคู่');
      expect(both).toMatch(/แยกผลงานไม่ได้.*6 จาก 6.*ไม่มีชื่อในรายงาน/);
      expect(both).not.toContain('0 จาก 2');
    });

    it('speaks of an ended year as ended, without a next step', async () => {
      const nextSteps = { ncds: null, carb: null, elderly: null };
      renderOverview(showVolunteers([{ ...behind, nextSteps }], true));
      const row = await rowOf('นางหนึ่ง');
      expect(row).toMatch(/ไม่ได้ทำ เยี่ยมบ้านและร่วมรณรงค์.*ไม่ได้ทำทั้ง 2 รายการ.*ไม่ได้คัดกรอง 12 คน/);
      expect(row).not.toMatch(/ยังไม่|ขั้นต่อไป/);
    });

    it('says who may have recorded the work and how names are matched, and takes no input', async () => {
      const { container } = renderOverview(showVolunteers([behind]));
      await rowOf('นางหนึ่ง');
      const text = container.textContent?.replaceAll('\u2060', '').replaceAll('\u00a0', ' ');
      expect(text).toContain('หากเจ้าหน้าที่บันทึกแทน ผลงานนั้นจะไม่อยู่ในชื่อของ อสม.');
      expect(text).toContain('หากสะกดต่างกันในแต่ละงาน งานที่สะกดต่างไปจะไม่แสดงในแถวของ อสม. คนนั้น');
      expect(text).not.toMatch(/รูปแบบภาพรวม|รูปแบบเฉพาะเจาะจง/);
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.getAllByRole('searchbox')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: /ดาวน์โหลด/ })).not.toBeInTheDocument();
    });

    it('asks for no name while several units are on view', async () => {
      showVolunteers([behind]);
      showUnits('2570', [only, makeUnitRow('T', { unitName: 'หน่วยสอง' })]);
      renderOverview('2570');
      expect(await screen.findByRole('button', { name: /ดาวน์โหลด Excel/ })).toBeInTheDocument();
      await waitFor(() => expect(api.getVolunteersStarted).toHaveBeenCalled());
      expect(api.getUnitVolunteers).not.toHaveBeenCalled();
    });
  });

  it('names the only unit of a chosen tambon, which the filter bar does not', async () => {
    renderOverview('2570', ['บ้านกลาง']);
    expect(await screen.findByText(/ตำบลที่เลือกมีหน่วยบริการแห่งเดียวคือ หน่วยหนึ่ง/)).toBeInTheDocument();
  });

  it('counts one unit where the rows without a unit come along', async () => {
    showUnits('2570', [only, makeUnitRow('', { isUnmapped: true, elderlyScreened: 7 })]);
    renderOverview('2570');
    expect(
      await screen.findByRole('heading', { name: keepWords('ผู้รอคัดกรองรายหมู่บ้าน') }),
    ).toBeInTheDocument();
    expect(screen.getByText(/7 คน ที่ยังไม่ทราบหน่วยบริการ/)).toBeInTheDocument();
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
    await user.click(await screen.findByRole('button', { name: /ดาวน์โหลด Excel/ }));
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
