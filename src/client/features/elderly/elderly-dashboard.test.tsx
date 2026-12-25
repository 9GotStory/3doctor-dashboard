import { cloneElement, useState, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { NO_ELDERLY_VIEW, type ElderlyView } from '@/lib/dashboard-view';
import type { ElderlySummaryResponse } from '@/types/api';
import { ElderlyDashboard } from './elderly-dashboard';
import {
  makeRegistry,
  makeSummary,
  makeTotal,
  makeUnit,
  makeVillage,
  makeYearOnYear,
} from './test-fixtures';

// The invisible joiners between words would hide the text from every query; format.test.ts covers them
vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

// jsdom has no layout, so Recharts would draw nothing in a container of width 0
vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: ({ children, height }: { children: ReactElement; height: number }) =>
    cloneElement(children as ReactElement<{ width: number; height: number }>, {
      width: 900,
      height,
    }),
}));

const history = vi.fn();

/** Stands in for the page, which keeps the view in the URL. */
function Harness({ start, year }: { start: Partial<ElderlyView>; year: string }) {
  const [view, setView] = useState<ElderlyView>({ ...NO_ELDERLY_VIEW, ...start });
  return (
    <ElderlyDashboard
      tambons={[]}
      units={[]}
      unitOptions={[]}
      budgetYear={year}
      view={view}
      onViewChange={(change, how) => {
        history(change, how);
        setView((latest) => ({ ...latest, ...change }));
      }}
      onPickUnit={(focus) => setView((latest) => ({ ...latest, focus }))}
    />
  );
}

function renderElderly(start: Partial<ElderlyView> = {}, year = '2570') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Harness start={start} year={year} />
    </QueryClientProvider>,
  );
}

const showSummary = (overrides: Partial<ElderlySummaryResponse>) =>
  vi.spyOn(api, 'getElderlySummary').mockResolvedValue(makeSummary(overrides));

const TWO_UNITS = [
  makeUnit(),
  makeUnit({
    unitCode: '90002',
    unitName: 'รพ.สต.ตัวอย่างสอง',
    screened: 5,
    waiting: 95,
    villages: [makeVillage({ villageNo: 7, villageName: 'บ้านทดสอบ', screened: 5, waiting: 95 })],
  }),
];

const findCard = (name: string) => screen.findByRole('article', { name: `ข้อมูลของ ${name}` });

beforeEach(() => {
  history.mockClear();
  vi.useFakeTimers({ now: new Date('2026-12-24T05:00:00Z'), toFake: ['Date'] });
  Element.prototype.scrollIntoView = vi.fn();
  showSummary({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the sections under the units (#105)', () => {
  const PEOPLE = {
    budgetYear: '2570',
    updatedAt: '',
    records: [
      {
        prefix: 'นาย',
        name: 'สมมติ ตัวอย่าง',
        age: 84,
        unitCode: '90001',
        unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
        tambon: 'บ้านกลาง',
        villageNo: 1,
        villageName: 'บ้านตัวอย่าง',
        volunteer: 'นางทดลอง ตัวอย่าง',
        group: 'waiting' as const,
        lastYearRisks: 4,
        dependency: 'homebound' as const,
        results: null,
      },
    ],
    total: 9,
    page: 1,
    pages: 1,
    hasLastYear: true,
    registryStatus: 'ok' as const,
  };
  const region = (name: string) => screen.findByRole('region', { name });

  it('opens the people of a priority group, as many as its button says', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const user = userEvent.setup();
    renderElderly();
    const section = await region('ควรคัดกรองผู้ใดก่อน');
    await user.click(within(section).getByRole('button', { name: 'มีอายุ 80 ปีขึ้นไป ดูรายชื่อ 9 คน' }));

    expect(await screen.findByText('ยังรอคัดกรอง และมีอายุ 80 ปีขึ้นไป 9 คน')).toBeVisible();
    expect(people).toHaveBeenCalledWith(
      expect.objectContaining({ group: 'waiting', only: ['aged80'], page: 1 }),
    );
    expect(history).toHaveBeenLastCalledWith(
      { section: 'list', group: 'waiting', only: ['aged80'], sheets: null, state: null },
      'push',
    );
    expect(screen.getByText('ปีก่อนพบความเสี่ยง 4 ด้าน กลุ่มติดบ้าน')).toBeVisible();
    expect(screen.getByText('อสม. ผู้รับผิดชอบ นางทดลอง ตัวอย่าง')).toBeVisible();
    // The bar of the header stands for everyone who waits, not for a part of them
    expect(screen.getByRole('button', { name: /^ยังรอคัดกรอง/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('goes back to the whole waiting list when the filter is removed', async () => {
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const wait = vi.spyOn(api, 'getElderlyWait').mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderElderly({ section: 'list', group: 'waiting', only: ['homebound'] });
    await user.click(await screen.findByRole('button', { name: 'เลิกกรอง ติดบ้านหรือติดเตียง' }));
    expect(history).toHaveBeenLastCalledWith({ only: [] }, 'replace');
    await waitFor(() => expect(wait).toHaveBeenCalled());
    expect(screen.getByRole('combobox', { name: 'กลุ่ม' })).toHaveFocus();
  });

  it('says why a filter finds nobody when its source is missing', async () => {
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue({
      ...PEOPLE,
      records: [],
      total: 0,
      hasLastYear: false,
    });
    renderElderly({ section: 'list', only: ['riskLastYear'] });
    expect(await screen.findByText(/ยังไม่มีข้อมูลของปีก่อน จึงยังแสดงรายชื่อนี้ไม่ได้/)).toBeVisible();
  });

  it('opens the work sheets of the อสม. who have not started', async () => {
    const screener = (name: string, screenedCount: number) => ({
      screenerHash: name.repeat(8),
      screenerName: name,
      unitCode: '90001',
      unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
      tambons: ['บ้านกลาง'],
      villages: ['หมู่ 1 บ้านตัวอย่าง'],
      waitCount: 3,
      screenedCount,
      coveragePercent: screenedCount > 0 ? 50 : 0,
    });
    vi.spyOn(api, 'getElderlyActionPlan').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '',
      totals: { waitTotal: 6, screenedTotal: 3, villageCount: 0, screenerCount: 2 },
      villages: [],
      screeners: [
        screener('นางเริ่ม', 3),
        screener('นายรอ', 0),
        // Not an อสม.: the people whose row names none
        screener('ไม่ระบุ อสม.รับผิดชอบ', 0),
      ],
    });
    const user = userEvent.setup();
    renderElderly();
    const section = await region('อสม. ที่ยังไม่ได้เริ่มมีงานค้างมากเพียงใด');
    await user.click(
      within(section).getByRole('button', { name: 'ดูใบงานของ อสม. ที่ยังไม่ได้คัดกรองผู้ใด' }),
    );
    expect((await screen.findAllByText('นายรอ')).length).toBeGreaterThan(0);
    expect(screen.queryByText('นางเริ่ม')).toBeNull();
    expect(screen.queryByText('ไม่ระบุ อสม.รับผิดชอบ')).toBeNull();
    expect(history).toHaveBeenLastCalledWith(
      { section: 'list', group: null, only: [], sheets: 'volunteers', state: 'notStarted' },
      'push',
    );

    await user.selectOptions(screen.getByRole('combobox', { name: 'สถานะของ อสม.' }), '');
    expect((await screen.findAllByText('นางเริ่ม')).length).toBeGreaterThan(0);
  });

  it('gives every chart in figures, and a small group without a percentage', async () => {
    const small = { screened: 3, waiting: 1 };
    const none = { screened: 0, waiting: 0 };
    showSummary({
      total: makeTotal({
        yearOnYear: makeYearOnYear(),
        registry: makeRegistry(),
        ageBands: [{ screened: 57, waiting: 39 }, none, none, none, none, none, small],
      }),
    });
    renderElderly();
    const backlog = await screen.findByRole('table', { name: 'จำนวน อสม. จำแนกตามจำนวนผู้รอคัดกรอง' });
    expect(within(backlog).getByRole('row', { name: /^5 คน/ })).toHaveTextContent('อสม. 2 คน');

    const outcomes = screen.getByRole('table', { name: /สถานะในปีงบประมาณ 2570 ของผู้สูงอายุ/ });
    expect(
      within(outcomes)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['ผลของปีงบประมาณ 2569', 'พบความเสี่ยง', 'ผลปกติทุกด้าน', 'ยังรอคัดกรอง', 'ไม่มีชื่อในบัญชีแล้ว']);

    const ages = screen.getByRole('table', { name: /จำแนกตามช่วงอายุ/ });
    expect(within(ages).getByRole('row', { name: /90 ปีขึ้นไป/ })).toHaveTextContent(
      '90 ปีขึ้นไป34น้อยเกินกว่าจะเทียบ',
    );
    expect(await screen.findByText('มีเพียง 4 คน')).toBeInTheDocument();
    expect(screen.getAllByRole('table', { name: /สัดส่วนผู้สูงอายุที่คัดกรองแล้ว/ })).toHaveLength(4);
  });

  it('leaves out what there is nothing to say about once everybody is screened', async () => {
    showSummary({
      total: makeTotal({
        waiting: 0,
        screened: 100,
        backlog: [],
        volunteers: {
          finished: { volunteers: 10, screened: 100, waiting: 0 },
          partWay: { volunteers: 0, screened: 0, waiting: 0 },
          notStarted: { volunteers: 0, screened: 0, waiting: 0 },
        },
      }),
    });
    renderElderly();
    expect(await screen.findByText(/อสม\. ทั้ง 10 คนคัดกรองผู้สูงอายุในความรับผิดชอบครบแล้ว/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'ควรคัดกรองผู้ใดก่อน' })).toBeNull();
    expect(screen.queryByRole('button', { name: /ดูใบงานของ อสม\./ })).toBeNull();
  });
});

describe('ElderlyDashboard (#104)', () => {
  it('opens with the day, the headline and the four groups', async () => {
    renderElderly();
    const heading = await screen.findByRole('heading', { name: /ปีงบประมาณ 2570 ผ่านไปแล้ว 85/ });
    expect(heading).toHaveTextContent(
      'ผู้สูงอายุ 60 คน จาก 100 คน ได้รับการคัดกรองแล้ว คิดเป็นร้อยละ 60.0 ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3',
    );
    const header = screen.getByRole('region', { name: 'ความคืบหน้าของการคัดกรองผู้สูงอายุ' });
    expect(
      within(header)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      expect.stringMatching(/^ยังรอคัดกรอง40 คน/),
      expect.stringMatching(/^คัดกรองแล้ว ผลปกติทุกด้าน32 คน/),
      expect.stringMatching(/^พบความเสี่ยง 1 ถึง 2 ด้าน20 คน/),
      expect.stringMatching(/^พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป8 คน/),
    ]);
  });

  it('opens the list of a group from its bar, as a step that Back undoes', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '',
      records: [
        {
          prefix: 'นาง',
          name: 'ทดสอบ ตัวอย่าง',
          age: 72,
          unitCode: '90001',
          unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
          tambon: 'บ้านกลาง',
          villageNo: null,
          villageName: '',
          volunteer: 'นางสมมติ ตัวอย่าง',
          group: 'threeOrMore',
          lastYearRisks: null,
          dependency: null,
          results: [
            'risk',
            'normal',
            'normal',
            'risk',
            'normal',
            'normal',
            'normal',
            'normal',
            'risk',
          ],
        },
      ],
      total: 8,
      page: 1,
      pages: 1,
      hasLastYear: false,
      registryStatus: 'ok',
    });
    const user = userEvent.setup();
    renderElderly();
    const bar = await screen.findByRole('button', { name: /3 ด้านขึ้นไป/ });
    bar.focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByText('พบความเสี่ยงด้านความคิดความจำ การมองเห็น และสุขภาพช่องปาก'),
    ).toBeVisible();
    expect(people).toHaveBeenCalledWith(expect.objectContaining({ group: 'threeOrMore', page: 1 }));
    expect(history).toHaveBeenCalledWith(
      { section: 'list', group: 'threeOrMore', only: [], sheets: null, state: null },
      'push',
    );
    expect(screen.getByRole('tab', { name: 'รายชื่อและใบงาน' })).toHaveFocus();
    expect(bar).toHaveAttribute('aria-pressed', 'true');

    // The same bar again goes to the list, without a second history entry
    await user.click(bar);
    expect(history).toHaveBeenCalledTimes(1);
  });

  it('draws the days with data and gives them in figures', async () => {
    renderElderly();
    const table = await screen.findByRole('table', { name: /แต่ละวันที่มีข้อมูล/ });
    expect(within(table).getByRole('row', { name: /24 ธ\.ค\. 2569/ })).toHaveTextContent(
      'ร้อยละ 60.0',
    );
    expect(screen.getByText(/กราฟจึงมีข้อมูลจริงเพียง 1 วัน/)).toBeVisible();
    // Both labels of the finals have a place of their own
    expect(await screen.findByText('2569 ร้อยละ 94.0')).toBeInTheDocument();
    expect(screen.getByText('2568 ร้อยละ 87.0')).toBeInTheDocument();
  });

  it('shows the totals and says when the chart starts if no day has data yet', async () => {
    showSummary({ total: makeTotal({ trend: [] }) });
    renderElderly();
    expect(await screen.findByText(/จะเริ่มแสดงหลังการซิงก์ครั้งถัดไป/)).toBeVisible();
    expect(screen.getByText('คัดกรองแล้ว 60 คน จาก 100 คน')).toBeVisible();
    expect(screen.queryByRole('table', { name: /แต่ละวันที่มีข้อมูล/ })).toBeNull();
  });

  it('says that a tambon filter leaves no daily figures', async () => {
    showSummary({ total: makeTotal({ trend: null }) });
    renderElderly();
    expect(await screen.findByText(/แสดงกราฟไม่ได้เมื่อกรองตามตำบล/)).toBeVisible();
  });

  it('keeps the picked unit across the three views and the tabs', async () => {
    showSummary({ units: TWO_UNITS });
    vi.spyOn(api, 'getElderlyJson').mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderElderly();
    // The unit with the lowest share is open first
    expect(await findCard('รพ.สต.ตัวอย่างสอง')).toBeVisible();

    const unit = screen.getByRole('button', { name: 'รพ.สต.ตัวอย่างหนึ่ง' });
    unit.focus();
    await user.keyboard('{Enter}');
    expect(await findCard('รพ.สต.ตัวอย่างหนึ่ง')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'อสม. ที่เริ่มคัดกรองแล้ว' }));
    expect(screen.getByRole('button', { name: 'รพ.สต.ตัวอย่างหนึ่ง' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'รายหมู่บ้าน' }));
    expect(screen.getByRole('button', { name: /หมู่ที่ 2 บ้านสมมติ/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: /หมู่ที่ 7 บ้านทดสอบ/ }));
    expect(await findCard('รพ.สต.ตัวอย่างสอง')).toBeVisible();

    await user.click(screen.getByRole('button', { name: /หมู่ที่ 2 บ้านสมมติ/ }));
    await user.click(screen.getByRole('tab', { name: 'ผลการคัดกรอง' }));
    await user.click(screen.getByRole('tab', { name: 'ความคืบหน้า' }));
    expect(await findCard('รพ.สต.ตัวอย่างหนึ่ง')).toBeVisible();
    // And so is the view
    expect(screen.getByRole('button', { name: 'รายหมู่บ้าน' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows fifteen villages first, then all, and keeps the unknown ones as one row', async () => {
    const villages = Array.from({ length: 17 }, (_, i) =>
      makeVillage({ villageNo: i + 1, villageName: `บ้านที่${i + 1}`, screened: 1, waiting: 50 - i }),
    );
    showSummary({
      units: [
        makeUnit({ villages, withoutVillage: { ...makeVillage(), waiting: 4 } }),
        TWO_UNITS[1]!,
      ],
    });
    const user = userEvent.setup();
    renderElderly();
    await user.click(await screen.findByRole('button', { name: 'รายหมู่บ้าน' }));
    const names = () => screen.getAllByRole('button', { name: /^หมู่ที่/ });
    expect(names()).toHaveLength(15);
    expect(screen.queryByRole('button', { name: /ยังระบุหมู่บ้านไม่ได้/ })).toBeNull();
    expect(screen.getAllByText('ยังระบุหมู่บ้านไม่ได้').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'แสดงหมู่บ้านทั้งหมด' }));
    expect(names()).toHaveLength(18);
  });

  it('opens the waiting list of the unit from its card', async () => {
    const wait = vi.spyOn(api, 'getElderlyWait').mockReturnValue(new Promise(() => {}));
    showSummary({ units: TWO_UNITS });
    const user = userEvent.setup();
    renderElderly();
    const card = await findCard('รพ.สต.ตัวอย่างสอง');
    await user.click(within(card).getByRole('button', { name: 'ดูรายชื่อผู้ที่ยังรอคัดกรอง' }));
    expect(history).toHaveBeenCalledWith(
      {
        section: 'list',
        group: 'waiting',
        only: [],
        sheets: null,
        state: null,
        units: ['90002'],
      },
      'push',
    );
    await waitFor(() => expect(wait).toHaveBeenCalled());
  });

  it('words one unit for itself, without a choice of units', async () => {
    renderElderly();
    expect(await screen.findByRole('heading', { name: 'งานค้างอยู่ที่ อสม. และหมู่บ้านใด' })).toBeVisible();
    expect(screen.queryByRole('group', { name: 'มุมมอง' })).toBeNull();
    expect(screen.getByText('อสม. 10 คน จำแนกตามความคืบหน้าของการคัดกรอง')).toBeVisible();
  });

  it('counts nobody as screened in a village while the registry cannot be read', async () => {
    showSummary({ registryStatus: 'failed' });
    renderElderly();
    expect(await screen.findByText(/โหลดฐานข้อมูล อสม\. ไม่สำเร็จ จึงยังไม่ทราบหมู่บ้าน/)).toBeVisible();
    const table = screen.getByRole('table', { name: /จำนวนผู้สูงอายุของ/ });
    expect(within(table).queryByRole('columnheader', { name: 'คัดกรองแล้ว' })).toBeNull();
  });

  it('gives a past year its result, without "today", a rate or "not yet"', async () => {
    showSummary({
      budgetYear: '2569',
      total: makeTotal({ trend: [{ date: '2026-08-31', screened: 80, waiting: 20 }] }),
      units: TWO_UNITS,
    });
    renderElderly({}, '2569');
    expect(
      await screen.findByRole('heading', { name: 'การคัดกรองทำได้เท่าใดเมื่อสิ้นปีงบประมาณ 2569' }),
    ).toBeVisible();
    // Both lazy charts are there
    expect(await screen.findByText('2569 ร้อยละ 60.0')).toBeInTheDocument();
    expect((await screen.findAllByText('ขาด 95 คน')).length).toBeGreaterThan(0);
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent(/วันละ|วันนี้|ยังรอ|เวลาที่ผ่านไป|วันถัดไป/);
  });

  it('says so when the area has nobody on the lists', async () => {
    showSummary({ total: null, units: [], registryStatus: null });
    renderElderly();
    expect(await screen.findByRole('heading', { name: /ยังไม่มีรายชื่อผู้สูงอายุ/ })).toBeVisible();
    expect(screen.queryByRole('tablist')).toBeNull();
  });
});

describe('Lists and work sheets (ADR-0011)', () => {
  beforeEach(() => {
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

  it('asks for a list only when it is open, and goes from a village sheet to its waiting list', async () => {
    const waitSpy = vi.mocked(api.getElderlyWait);
    const actionPlanSpy = vi.mocked(api.getElderlyActionPlan);
    const user = userEvent.setup();
    renderElderly();

    await screen.findByRole('tab', { name: 'ความคืบหน้า' });
    expect(waitSpy).not.toHaveBeenCalled();
    expect(actionPlanSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: 'รายชื่อและใบงาน' }));
    await waitFor(() => expect(waitSpy).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole('button', { name: 'ใบงานราย อสม.' }));
    expect((await screen.findAllByText('นางสมศรี วังตัวอย่าง')).length).toBeGreaterThan(0);
    expect(actionPlanSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'ใบงานรายหมู่บ้าน' }));
    expect(await screen.findByText('สรุปผู้สูงอายุรอคัดกรองรายหมู่บ้าน')).toBeInTheDocument();
    const inspectBtns = screen.getAllByRole('button', {
      name: 'ดูรายชื่อรอคัดกรอง หมู่ 9 บ้านวังดิน',
    });
    await user.click(inspectBtns[0]!);

    await waitFor(() => {
      expect(waitSpy).toHaveBeenCalledWith(
        expect.objectContaining({ village: 'บ้านกลาง|9', budgetYear: '2570' }),
      );
    });
    expect(await screen.findByText(/กิตติ วังตัวอย่าง/)).toBeInTheDocument();
    // A step that Back undoes, with the focus in the search of the list
    expect(history).toHaveBeenLastCalledWith({ group: 'waiting', sheets: null }, 'push');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  }, 15_000);

  it('reopens the list and the group of a link', async () => {
    const screened = vi.spyOn(api, 'getElderlyScreened').mockReturnValue(new Promise(() => {}));
    renderElderly({ section: 'list', group: 'screened' });
    expect(await screen.findByRole('combobox', { name: 'กลุ่ม' })).toHaveValue('screened');
    await waitFor(() => expect(screened).toHaveBeenCalled());
  });
});
