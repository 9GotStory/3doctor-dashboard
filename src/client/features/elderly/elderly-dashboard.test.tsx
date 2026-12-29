import { cloneElement, useState, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from '@/lib/api';
import { NO_ELDERLY_VIEW, type ElderlyView } from '@/lib/dashboard-view';
import { downloadExcel } from '@/lib/excel';
import type {
  DashboardUnitOption,
  ElderlyResultsResponse,
  ElderlySummaryResponse,
} from '@/types/api';
import { ElderlyDashboard } from './elderly-dashboard';
import {
  makeRegistry,
  makeOption,
  makePeople,
  makePerson,
  makeResults,
  makeResultsTotal,
  makeSheetWithoutVolunteer,
  makeSummary,
  makeTotal,
  makeUnit,
  makeVillage,
  makeVolunteer,
  makeVolunteers,
  makeWait,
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

vi.mock('@/lib/excel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/excel')>()),
  downloadExcel: vi.fn(),
}));

const history = vi.fn();
const openOverview = vi.fn();

/** Stands in for the page, which keeps the view in the URL. */
function Harness({
  start,
  year,
  unitOptions,
  tambons: startTambons,
}: {
  start: Partial<ElderlyView>;
  year: string;
  unitOptions: DashboardUnitOption[];
  tambons: string[];
}) {
  const [{ units, tambons, ...view }, setView] = useState<
    ElderlyView & { units: string[]; tambons: string[] }
  >({
    ...NO_ELDERLY_VIEW,
    units: [],
    tambons: startTambons,
    ...start,
  });
  return (
    <ElderlyDashboard
      tambons={tambons}
      units={units}
      unitOptions={unitOptions}
      budgetYear={year}
      view={view}
      onViewChange={(change, how) => {
        history(change, how);
        setView((latest) => ({ ...latest, ...change }));
      }}
      onOpenOverview={openOverview}
      onPickUnit={(focus) => setView((latest) => ({ ...latest, focus }))}
    />
  );
}

function renderElderly(
  start: Partial<ElderlyView> = {},
  year = '2570',
  {
    unitOptions = [],
    tambons = [],
  }: { unitOptions?: DashboardUnitOption[]; tambons?: string[] } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Harness start={start} year={year} unitOptions={unitOptions} tambons={tambons} />
    </QueryClientProvider>,
  );
}

const showSummary = (overrides: Partial<ElderlySummaryResponse>) =>
  vi.spyOn(api, 'getElderlySummary').mockResolvedValue(makeSummary(overrides));

const showResults = (overrides: Partial<ElderlyResultsResponse>) =>
  vi.spyOn(api, 'getElderlyResults').mockResolvedValue(makeResults(overrides));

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
  showResults({});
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
        houseNumber: null,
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
    volunteer: null,
    hasLastYear: true,
    registryStatus: 'ok' as const,
  };
  const region = (name: string) => screen.findByRole('region', { name });

  it('opens the people of a priority group, as many as its button says', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const user = userEvent.setup();
    renderElderly();
    const section = await region('กลุ่มที่ควรคัดกรองก่อน');
    await user.click(within(section).getByRole('button', { name: 'มีอายุ 80 ปีขึ้นไป ดูรายชื่อ 9 คน' }));

    expect(await screen.findByText(/^พบผู้สูงอายุ/)).toHaveTextContent('พบผู้สูงอายุ 9 คน');
    expect(screen.getByRole('button', { name: 'เลิกกรอง มีอายุ 80 ปีขึ้นไป' })).toBeVisible();
    expect(people).toHaveBeenCalledWith(
      expect.objectContaining({ group: 'waiting', only: ['aged80'], page: 1 }),
    );
    expect(history).toHaveBeenLastCalledWith(
      {
        section: 'list',
        group: 'waiting',
        only: ['aged80'],
        dimension: null,
        village: null,
        screenerHash: null,
        sheets: null,
        state: null,
      },
      'push',
    );
    expect(
      within(screen.getByRole('table', { name: 'รายชื่อผู้สูงอายุ' }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      '84',
      'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลางรพ.สต.ตัวอย่างหนึ่ง',
      'นางทดลอง ตัวอย่าง',
      'ติดบ้าน',
      'พบความเสี่ยง 4 ด้าน',
      'รอคัดกรอง',
    ]);
    // The bar of the header stands for everyone who waits, not for a part of them
    expect(screen.getByRole('button', { name: /^รอคัดกรอง/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  // The source writes “-” where it has no house number
  it.each([
    [{ houseNumber: '12/3' }, 'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลางบ้านเลขที่ 12/3รพ.สต.ตัวอย่างหนึ่ง'],
    [{ houseNumber: "'45" }, 'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลางบ้านเลขที่ 45รพ.สต.ตัวอย่างหนึ่ง'],
    [{ houseNumber: '-' }, 'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลางรพ.สต.ตัวอย่างหนึ่ง'],
    [{ houseNumber: null }, 'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลางบ้านเลขที่ ไม่มีข้อมูลรพ.สต.ตัวอย่างหนึ่ง'],
    [
      { houseNumber: null, villageNo: null, villageName: '' },
      'ต.บ้านกลาง ยังระบุหมู่บ้านไม่ได้บ้านเลขที่และหมู่ที่ ไม่มีข้อมูลรพ.สต.ตัวอย่างหนึ่ง',
    ],
  ])('shows where a screened person lives: %j', async (address, text) => {
    const results = Array.from({ length: 9 }, () => 'normal' as const);
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(
      makePeople({ records: [makePerson({ group: 'normal', results, ...address })] }),
    );
    renderElderly({ section: 'list', group: 'normal' });
    const table = await screen.findByRole('table', { name: 'รายชื่อผู้สูงอายุ' });
    expect(within(table).getAllByRole('cell')[1]?.textContent).toBe(text);
  });

  it('goes back to the whole waiting list when the filter is removed', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const user = userEvent.setup();
    renderElderly({ section: 'list', group: 'waiting', only: ['homebound'] });
    await user.click(await screen.findByRole('button', { name: 'เลิกกรอง ติดบ้านหรือติดเตียง' }));
    expect(history).toHaveBeenLastCalledWith({ only: [] }, 'replace');
    await waitFor(() =>
      expect(people).toHaveBeenLastCalledWith(
        expect.objectContaining({ group: 'waiting', only: [] }),
      ),
    );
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
    vi.spyOn(api, 'getElderlyVolunteers').mockResolvedValue(
      makeVolunteers({
        volunteers: [
          makeVolunteer({ name: 'นางเริ่ม', state: 'partWay', screened: 3 }),
          makeVolunteer({ name: 'นายรอ', screenerHash: 'b'.repeat(32) }),
        ],
        withoutVolunteer: [makeSheetWithoutVolunteer()],
      }),
    );
    const user = userEvent.setup();
    renderElderly();
    const section = await region('ความคืบหน้าของ อสม.');
    await user.click(within(section).getByRole('button', { name: 'ดูใบงานของ อสม. ที่ยังไม่เริ่ม' }));
    expect(await screen.findByText('นายรอ')).toBeVisible();
    expect(screen.queryByText('นางเริ่ม')).toBeNull();
    // Not an อสม.: the people whose row names none
    expect(screen.queryByText('ไม่มีชื่อ อสม. ผู้รับผิดชอบ')).toBeNull();
    expect(history).toHaveBeenLastCalledWith(
      {
        section: 'list',
        group: null,
        only: [],
        dimension: null,
        village: null,
        screenerHash: null,
        sheets: 'volunteers',
        state: 'notStarted',
      },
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
    ).toEqual(['ผลของปีงบประมาณ 2569', 'พบความเสี่ยง', 'ผลปกติทุกด้าน', 'รอคัดกรอง', 'ไม่มีชื่อในบัญชีแล้ว']);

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
    expect(await screen.findByText('อสม. 10 คน')).toBeVisible();
    expect(screen.queryByText(/ตาม อสม\. ผู้รับผิดชอบ/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'กลุ่มที่ควรคัดกรองก่อน' })).toBeNull();
    expect(screen.queryByRole('button', { name: /ดูใบงานของ อสม\./ })).toBeNull();
  });
});

describe('the results (#106)', () => {
  const PEOPLE = {
    budgetYear: '2570',
    updatedAt: '',
    records: [],
    total: 0,
    page: 1,
    pages: 0,
    volunteer: null,
    hasLastYear: true,
    registryStatus: 'ok' as const,
  };
  const region = (name: string) => screen.findByRole('region', { name });
  const results = { section: 'results' } as const;

  it('opens the most common dimension first, and another one by keyboard', async () => {
    const user = userEvent.setup();
    renderElderly(results);
    const section = await region('ความเสี่ยงที่พบ');
    expect(
      within(section).getByRole('article', { name: 'รายละเอียดของด้านการมองเห็น' }),
    ).toBeVisible();
    within(section).getByRole('button', { name: 'การขาดสารอาหาร' }).focus();
    await user.keyboard('{Enter}');
    const detail = within(section).getByRole('article', { name: 'รายละเอียดของด้านการขาดสารอาหาร' });
    expect(within(detail).getByText('พบความเสี่ยง 15 จาก 100 คน (15.0%)')).toBeVisible();
    expect(within(detail).getByText('เพิ่งพบความเสี่ยง 9 คน จากผู้ที่ปีก่อนมีผลปกติ')).toBeVisible();
    // And it is still open after a visit to another section
    await user.click(screen.getByRole('tab', { name: 'ความคืบหน้า' }));
    await user.click(screen.getByRole('tab', { name: 'ผลการคัดกรอง' }));
    expect(
      await screen.findByRole('article', { name: 'รายละเอียดของด้านการขาดสารอาหาร' }),
    ).toBeVisible();
  });

  it('opens the list of a dimension, and the whole list without it', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue({ ...PEOPLE, total: 20 });
    const user = userEvent.setup();
    renderElderly(results);
    await user.click(await screen.findByRole('button', { name: 'ดูรายชื่อผู้ที่พบความเสี่ยงด้านนี้ 20 คน' }));
    expect(await screen.findByText(/^พบผู้สูงอายุ/)).toHaveTextContent('พบผู้สูงอายุ 20 คน');
    expect(people).toHaveBeenLastCalledWith(
      expect.objectContaining({ group: 'screened', dimension: 4, only: [] }),
    );
    expect(history).toHaveBeenLastCalledWith(
      expect.objectContaining({ section: 'list', group: 'screened', dimension: 4 }),
      'push',
    );
    await user.click(screen.getByRole('button', { name: 'เลิกกรอง พบความเสี่ยงด้านการมองเห็น' }));
    expect(history).toHaveBeenLastCalledWith({ dimension: null }, 'replace');
  });

  it('opens the people of one unit and dimension from a cell', async () => {
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const user = userEvent.setup();
    renderElderly(results);
    const heat = await region('ความเสี่ยงรายหน่วยบริการ');
    // Nobody at risk: a figure, not a control that opens an empty list
    expect(within(heat).queryByRole('button', { name: /ตัวอย่างหนึ่ง ด้านการได้ยิน/ })).toBeNull();
    const small = within(heat).getByRole('button', { name: /ตัวอย่างสาม ด้านความคิดความจำ/ });
    expect(small).toHaveTextContent('3 คน');
    const cell = within(heat).getByRole('button', {
      name: 'รพ.สต.ตัวอย่างหนึ่ง ด้านการมองเห็น 25% พบความเสี่ยง 15 จาก 60 คน ดูรายชื่อ',
    });
    cell.focus();
    await user.keyboard('{Enter}');
    expect(history).toHaveBeenLastCalledWith(
      expect.objectContaining({ group: 'screened', dimension: 4, units: ['90001'] }),
      'push',
    );
  });

  it('shows the อสม. as a whole and per unit, and never asks for their names', async () => {
    const user = userEvent.setup();
    renderElderly(results);
    const records = await region('การบันทึกผลของ อสม.');
    expect(within(records).getByRole('table')).toHaveTextContent('ทุกคนมีผลปกติอสม. 3 คน');
    await user.click(within(records).getByRole('button', { name: 'รายหน่วยบริการ' }));
    expect(within(records).getByRole('table')).toHaveTextContent('รพ.สต.ตัวอย่างหนึ่ง13จาก 10 คน');
    expect(within(records).queryByRole('button', { name: /ระบุตัว/ })).toBeNull();
  });

  it('compares no units when there is only one', async () => {
    showResults({ units: makeResults().units.slice(0, 1) });
    renderElderly(results);
    await region('การบันทึกผลของ อสม.');
    expect(screen.queryByRole('region', { name: 'ความเสี่ยงรายหน่วยบริการ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'รายหน่วยบริการ' })).toBeNull();
  });

  it('says what is missing without last year and without the registry', async () => {
    const details = makeResultsTotal().details.map((detail) => ({
      ...detail,
      lastYear: null,
      sinceLastYear: null,
      sex: null,
    }));
    showResults({ total: makeResultsTotal({ details }), registryStatus: 'failed' });
    renderElderly(results);
    const section = await region('ความเสี่ยงที่พบ');
    expect(within(section).getByText(/^โหลดฐานข้อมูล อสม\. ไม่สำเร็จ/)).toBeVisible();
    expect(within(section).getByRole('button', { name: 'ลองใหม่' })).toBeVisible();
    expect(within(section).queryByText('เทียบกับผลของปีก่อน')).toBeNull();
    expect(screen.getByText('ไม่มีข้อมูลของปีก่อน จึงไม่เทียบผลกับปีก่อน')).toBeInTheDocument();
  });

  it('says why it does not compare women with men when there are few of either', async () => {
    const details = makeResultsTotal().details.map((detail) => ({
      ...detail,
      sex: { female: { risk: 2, normal: 3 }, male: { risk: 10, normal: 50 } },
    }));
    showResults({ total: makeResultsTotal({ details }) });
    renderElderly(results);
    await region('ความเสี่ยงที่พบ');
    expect(screen.queryByText(/^เพศหญิง/)).toBeNull();
    expect(screen.getByText(/เฉพาะด้านที่แต่ละเพศมีผู้ทราบผลตั้งแต่ 10 คน/)).toBeInTheDocument();
  });

  it('gives no percentage for a few people at risk last year', async () => {
    const details = makeResultsTotal().details.map((detail) => ({
      ...detail,
      sinceLastYear: { still: 1, resolved: 4, new: 0 },
    }));
    showResults({ total: makeResultsTotal({ details }) });
    renderElderly(results);
    expect(
      await screen.findByText('ผู้ที่ปีก่อนพบความเสี่ยง 5 คน ยังพบความเสี่ยง 1 คน และผลปกติแล้ว 4 คน'),
    ).toBeVisible();
    expect(screen.queryByText(/80\.0%/)).toBeNull();
  });

  it('closes with one block of notes in every section', async () => {
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(PEOPLE);
    const user = userEvent.setup();
    renderElderly();
    for (const name of ['ความคืบหน้า', 'ผลการคัดกรอง', 'รายชื่อและใบงาน']) {
      await user.click(await screen.findByRole('tab', { name }));
      expect(await screen.findAllByText('วิธีอ่านข้อมูล')).toHaveLength(1);
    }
  });

  it('says so when nobody is screened yet', async () => {
    showResults({ total: makeResultsTotal({ screened: 0 }), units: [] });
    renderElderly(results);
    expect(await screen.findByText('ไม่มีผลการคัดกรองในพื้นที่และปีที่เลือก')).toBeVisible();
  });

  it('adds the most common dimension to the card of a unit', async () => {
    showSummary({ units: TWO_UNITS });
    renderElderly({ focus: '90001' });
    const card = await findCard('รพ.สต.ตัวอย่างหนึ่ง');
    expect(await within(card).findByText(/^พบความเสี่ยงด้านการมองเห็นมากที่สุด/)).toBeVisible();
  });
});

describe('ElderlyDashboard (#104)', () => {
  it('opens with the day, the headline and the four groups', async () => {
    renderElderly();
    const heading = await screen.findByRole('heading', { name: /ปีงบประมาณ 2570 ผ่านไปแล้ว 85/ });
    expect(heading).toHaveTextContent('ผู้สูงอายุ 60 จาก 100 คน ได้รับการคัดกรองแล้ว');
    const header = screen.getByRole('region', { name: 'ความคืบหน้าของการคัดกรองผู้สูงอายุ' });
    expect(
      within(header)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      expect.stringMatching(/^รอคัดกรอง40 คน/),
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
          houseNumber: null,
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
      volunteer: null,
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
      {
        section: 'list',
        group: 'threeOrMore',
        only: [],
        dimension: null,
        village: null,
        screenerHash: null,
        sheets: null,
        state: null,
      },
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
    expect(within(table).getByRole('row', { name: /24 ธ\.ค\. 2569/ })).toHaveTextContent('60.0%');
    expect(screen.getByText(/กราฟรายวันมีข้อมูลเพียง 1 วัน/)).toBeInTheDocument();
    // Both labels of the finals have a place of their own
    expect(await screen.findByText('ปี 2569 94.0%')).toBeInTheDocument();
    expect(screen.getByText('ปี 2568 87.0%')).toBeInTheDocument();
  });

  it('shows the totals and says when the chart starts if no day has data yet', async () => {
    showSummary({ total: makeTotal({ trend: [] }) });
    renderElderly();
    expect(await screen.findByText(/จะแสดงหลังการซิงก์ครั้งถัดไป/)).toBeInTheDocument();
    expect(screen.getByText('คัดกรองแล้ว 60 จาก 100 คน')).toBeVisible();
    expect(screen.queryByRole('table', { name: /แต่ละวันที่มีข้อมูล/ })).toBeNull();
  });

  it('says that a tambon filter leaves no daily figures', async () => {
    showSummary({ total: makeTotal({ trend: null }) });
    renderElderly();
    expect(await screen.findByText(/ไม่มีกราฟรายวันเมื่อกรองตามตำบล/)).toBeInTheDocument();
  });

  it('keeps the picked unit across the three views and the tabs', async () => {
    showSummary({ units: TWO_UNITS });
    const user = userEvent.setup();
    renderElderly();
    // The unit with the lowest share is open first
    expect(await findCard('รพ.สต.ตัวอย่างสอง')).toBeVisible();

    const unit = screen.getByRole('button', { name: 'รพ.สต.ตัวอย่างหนึ่ง' });
    unit.focus();
    await user.keyboard('{Enter}');
    expect(await findCard('รพ.สต.ตัวอย่างหนึ่ง')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'ความคืบหน้าของ อสม.' }));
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

    await user.click(screen.getByRole('button', { name: 'แสดงทั้ง 18 หมู่บ้าน' }));
    expect(names()).toHaveLength(18);
  });

  it('opens the waiting list of the unit from its card', async () => {
    const people = vi.spyOn(api, 'getElderlyPeople').mockReturnValue(new Promise(() => {}));
    showSummary({ units: TWO_UNITS });
    const user = userEvent.setup();
    renderElderly();
    const card = await findCard('รพ.สต.ตัวอย่างสอง');
    await user.click(within(card).getByRole('button', { name: 'ดูรายชื่อผู้รอคัดกรอง' }));
    expect(history).toHaveBeenCalledWith(
      {
        section: 'list',
        group: 'waiting',
        only: [],
        dimension: null,
        village: null,
        screenerHash: null,
        sheets: null,
        state: null,
        units: ['90002'],
      },
      'push',
    );
    await waitFor(() => expect(people).toHaveBeenCalled());
  });

  it('words one unit for itself, without a choice of units', async () => {
    renderElderly();
    expect(await screen.findByRole('heading', { name: 'ผลงานของหน่วยบริการ' })).toBeVisible();
    expect(screen.queryByRole('group', { name: 'มุมมอง' })).toBeNull();
    expect(screen.getByText('อสม. 10 คน')).toBeVisible();
  });

  it('shows the screened people per village without the registry, as the file names them', async () => {
    showSummary({ registryStatus: 'failed' });
    renderElderly();
    const table = await screen.findByRole('table', { name: /จำนวนผู้สูงอายุของ/ });
    expect(within(table).getByRole('columnheader', { name: 'คัดกรองแล้ว' })).toBeInTheDocument();
    expect(screen.queryByText(/จึงแสดงเฉพาะผู้ที่รอคัดกรอง/)).toBeNull();
  });

  it('counts nobody as screened in a village while neither the file nor the registry says so', async () => {
    const unit = makeUnit();
    showSummary({
      registryStatus: 'failed',
      units: [
        {
          ...unit,
          villages: unit.villages.map((village) => ({ ...village, screened: 0 })),
          withoutVillage: { ...unit.withoutVillage, screened: 60 },
        },
      ],
    });
    renderElderly();
    expect(await screen.findByText('โหลดฐานข้อมูล อสม. ไม่สำเร็จ จึงแสดงเฉพาะผู้ที่รอคัดกรอง')).toBeVisible();
    // One message with its button, however many charts need the registry
    expect(screen.getAllByRole('button', { name: 'ลองใหม่' })).toHaveLength(1);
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
    expect(await screen.findByRole('heading', { name: 'ผลงานเมื่อสิ้นปี' })).toBeVisible();
    // Both lazy charts are there
    expect(await screen.findByText('ปี 2569 60.0%')).toBeInTheDocument();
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

describe('รายชื่อและใบงาน (#107)', () => {
  const list = { section: 'list' as const };
  const UNITS = [
    makeOption({ code: '90001', name: 'โรงพยาบาลส่งเสริมสุขภาพตำบลตัวอย่างหนึ่ง' }),
    makeOption({ code: '90002', name: 'รพ.สต.ตัวอย่างสอง' }),
  ];
  let people: MockInstance<typeof api.getElderlyPeople>;
  let excel: MockInstance<typeof downloadExcel>;

  beforeEach(() => {
    showSummary({ units: TWO_UNITS });
    people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(makePeople());
    excel = vi.mocked(downloadExcel).mockResolvedValue();
  });
  const lastQuery = () => people.mock.lastCall?.[0];
  const choose = (name: string) => screen.findByRole('combobox', { name });

  it('asks for a list only when it is open', async () => {
    renderElderly();
    await screen.findByRole('tab', { name: 'ความคืบหน้า' });
    expect(people).not.toHaveBeenCalled();
  });

  it('starts with everyone who waits, and narrows the list with every filter', async () => {
    const user = userEvent.setup();
    renderElderly(list, '2570', { unitOptions: UNITS });
    await waitFor(() => expect(lastQuery()).toMatchObject({ group: 'waiting', village: null }));

    expect(await choose('หมู่บ้าน')).toBeDisabled();
    await user.selectOptions(await choose('หน่วยบริการ'), 'รพ.สต.ตัวอย่างสอง');
    await user.selectOptions(await choose('หมู่บ้าน'), 'หมู่ที่ 7 บ้านทดสอบ');
    await user.click(screen.getByRole('checkbox', { name: 'ไม่มีผลของปีก่อน' }));
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({
        group: 'waiting',
        units: ['90002'],
        village: 'บ้านกลาง|7',
        only: ['noLastYear'],
      }),
    );

    const chips = screen.getByRole('list', { name: 'ตัวกรองที่ใช้อยู่' });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((chip) => chip.textContent),
    ).toEqual([
      'เลิกกรอง รอคัดกรอง',
      'เลิกกรอง รพ.สต.ตัวอย่างสอง',
      'เลิกกรอง หมู่ที่ 7 บ้านทดสอบ',
      'เลิกกรอง ไม่มีผลของปีก่อน',
    ]);
    // A village belongs to its unit
    await user.click(within(chips).getByRole('button', { name: 'เลิกกรอง รพ.สต.ตัวอย่างสอง' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ units: [], village: null }));

    await user.click(screen.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ group: 'all', only: [] }));
    expect(screen.queryByRole('list', { name: 'ตัวกรองที่ใช้อยู่' })).toBeNull();
    expect(history.mock.calls.every(([, how]) => how === 'replace')).toBe(true);
  });

  it('says whose people are shown, and drops the อสม. with one click (#175)', async () => {
    const user = userEvent.setup();
    people.mockImplementation(({ screenerHash }) =>
      Promise.resolve(makePeople({ volunteer: screenerHash && 'นางหนึ่ง ทดสอบ' })),
    );
    const screenerHash = 'b'.repeat(32);
    renderElderly({ ...list, screenerHash, only: ['aged80'] });
    const chip = await screen.findByRole('button', { name: 'เลิกกรอง อสม. นางหนึ่ง ทดสอบ' });
    expect(lastQuery()).toMatchObject({ screenerHash, group: 'waiting', only: ['aged80'] });
    // Whose people these are, before the filters and the figures of the whole unit
    expect(screen.getByRole('list', { name: 'ตัวกรองที่ใช้อยู่' })).toHaveFocus();
    // The figure at the top of the page counts everyone who waits
    expect(screen.getByRole('button', { name: /^รอคัดกรอง/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await user.click(screen.getByRole('button', { name: 'กลับหน้าภาพรวม' }));
    expect(openOverview).toHaveBeenCalledOnce();

    await user.click(chip);
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ screenerHash: null, only: ['aged80'] }),
    );
    expect(screen.queryByRole('button', { name: /^เลิกกรอง อสม|^กลับหน้า/ })).toBeNull();
  });

  it('leaves the focus with a reader who has started to search before the answer (#175)', async () => {
    let answer = undefined as unknown as (people: ReturnType<typeof makePeople>) => void;
    people.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderElderly({ ...list, screenerHash: 'b'.repeat(32) });
    const search = await screen.findByRole('searchbox', { name: 'ค้นหา' });
    search.focus();
    answer(makePeople({ volunteer: 'นางหนึ่ง ทดสอบ' }));
    await screen.findByRole('button', { name: 'เลิกกรอง อสม. นางหนึ่ง ทดสอบ' });
    expect(search).toHaveFocus();
  });

  it('keeps the way out where the อสม. of a link is not in the scope of the reader (#175)', async () => {
    const user = userEvent.setup();
    people.mockResolvedValue(makePeople({ records: [], total: 0, pages: 0 }));
    renderElderly({ ...list, screenerHash: 'b'.repeat(32) });
    expect(await screen.findByText(/^ไม่พบผู้สูงอายุที่ตรงกับเงื่อนไข/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'เลิกกรอง อสม. ที่เลือก' }));
    expect(history).toHaveBeenLastCalledWith({ screenerHash: null }, 'replace');
  });

  it('never asks for a dimension among people who cannot be at risk in it', async () => {
    const user = userEvent.setup();
    renderElderly(list);
    await user.selectOptions(await choose('ด้านที่พบความเสี่ยง'), 'ด้านที่ 4 การมองเห็น');
    await waitFor(() => expect(lastQuery()).toMatchObject({ group: 'screened', dimension: 4 }));
    await user.selectOptions(await choose('กลุ่ม'), 'รอคัดกรอง');
    expect(history).toHaveBeenLastCalledWith({ group: 'waiting', dimension: null }, 'replace');
    expect(await choose('ด้านที่พบความเสี่ยง')).toHaveValue('');
  });

  it('searches and sorts without writing either into the link', async () => {
    const user = userEvent.setup();
    renderElderly(list);
    await user.type(await screen.findByRole('searchbox', { name: 'ค้นหา' }), 'สมมติ');
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: 'สมมติ', page: 1 }));
    await user.selectOptions(await choose('เรียงตาม'), 'ชื่อ ก ถึง ฮ');
    await waitFor(() => expect(lastQuery()).toMatchObject({ sort: 'name_asc' }));
    expect(history).not.toHaveBeenCalled();
  });

  it('forgets the search when a figure opens its list, so that both count the same', async () => {
    const user = userEvent.setup();
    renderElderly(list);
    const search = await screen.findByRole('searchbox', { name: 'ค้นหา' });
    await user.type(search, 'สมมติ');
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: 'สมมติ' }));
    await user.click(screen.getByRole('button', { name: /^พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป/ }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ group: 'threeOrMore', search: '' }));
    expect(screen.getByRole('searchbox', { name: 'ค้นหา' })).toHaveValue('');
  });

  it('shows the nine results in words, and never an unknown one as normal', async () => {
    people.mockResolvedValue(
      makePeople({
        records: [
          makePerson({
            group: 'oneOrTwo',
            results: ['risk', null, 'normal', 'risk', ...Array(5).fill('normal')],
          }),
          makePerson({ name: 'ไม่ครบ ตัวอย่าง', group: null, results: Array(9).fill(null) }),
        ],
        total: 2,
      }),
    );
    renderElderly({ ...list, group: 'screened' });
    expect(
      await screen.findByText(
        'พบความเสี่ยงด้านความคิดความจำและการมองเห็น ไม่ทราบผลด้านการเคลื่อนไหวของร่างกาย',
      ),
    ).toBeVisible();
    expect(screen.getByText('คัดกรองแล้ว แต่ไม่ทราบผลทุกด้าน')).toBeVisible();
  });

  it('leaves an unknown value out of sight, but not away from screen readers', async () => {
    people.mockResolvedValue(
      makePeople({
        records: [
          makePerson({ volunteer: '', dependency: null, lastYearRisks: null }),
          makePerson({ name: 'คัดแล้ว ตัวอย่าง', group: 'normal', volunteer: 'นางคัด' }),
        ],
        total: 2,
      }),
    );
    renderElderly({ ...list, group: 'all' });
    for (const text of ['ไม่มีชื่อ อสม.', 'ไม่มีข้อมูลกลุ่ม']) {
      expect(await screen.findByText(text)).toHaveClass('sr-only');
    }
    // Both lists on view: the row says what its อสม. did
    expect(screen.getByText('ผู้คัดกรอง')).toBeVisible();
  });

  it('downloads the whole filtered list, not the page on view', async () => {
    const all = vi.spyOn(api, 'getElderlyPeopleExport').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '',
      hasLastYear: true,
      records: [{ ...makePerson(), birthYear: null, source: { 'ชื่อ-นามสกุล': 'สมมติ ตัวอย่าง' } }],
    });
    const user = userEvent.setup();
    renderElderly({ ...list, only: ['aged80'] });
    await user.click(await screen.findByRole('button', { name: 'ดาวน์โหลดรายชื่อ Excel' }));
    expect(all).toHaveBeenCalledWith(
      expect.objectContaining({ group: 'waiting', only: ['aged80'] }),
    );
    await waitFor(() =>
      expect(excel).toHaveBeenCalledWith(
        [expect.objectContaining({ 'ชื่อ-นามสกุล': 'สมมติ ตัวอย่าง' })],
        'elderly_wait_2570_2026-12-24.xlsx',
        'รอคัดกรอง',
      ),
    );
  });

  it('says what went wrong with a download, and lets the reader try again', async () => {
    vi.spyOn(api, 'getElderlyPeopleExport').mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    renderElderly(list);
    await user.click(await screen.findByRole('button', { name: 'ดาวน์โหลดรายชื่อ Excel' }));
    expect(await screen.findByText(/ดาวน์โหลดไฟล์ไม่สำเร็จ: เชื่อมต่อระบบไม่ได้ โปรดลองใหม่/)).toBeVisible();
    const button = screen.getByRole('button', { name: 'ดาวน์โหลดรายชื่อ Excel' });
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).toHaveFocus();
  });

  it('turns the page and keeps the focus on its button, also at the last page', async () => {
    people.mockImplementation(({ page }) => Promise.resolve(makePeople({ page, pages: 2 })));
    const user = userEvent.setup();
    renderElderly(list);
    const next = await screen.findByRole('button', { name: 'หน้าถัดไป' });
    await user.click(next);
    expect(await screen.findByText('หน้าที่ 2 จาก 2 หน้า')).toBeVisible();
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    people.mockClear();
    await user.click(next);
    expect(people).not.toHaveBeenCalled();
  });

  it('lists every อสม. with a work sheet, also for people whose row names none', async () => {
    vi.spyOn(api, 'getElderlyVolunteers').mockResolvedValue(
      makeVolunteers({
        volunteers: [
          makeVolunteer({ name: 'นายรอ', waiting: 3, priority: 2 }),
          makeVolunteer({
            name: 'นางครบ',
            screenerHash: 'b'.repeat(32),
            waiting: 0,
            screened: 5,
            state: 'finished',
          }),
        ],
        withoutVolunteer: [makeSheetWithoutVolunteer({ waiting: 4 })],
      }),
    );
    const wait = vi.spyOn(api, 'getElderlyWait').mockResolvedValue(makeWait());
    const user = userEvent.setup();
    renderElderly({ ...list, sheets: 'volunteers' });

    expect(await screen.findByText(/^พบ อสม\./)).toHaveTextContent(
      'พบ อสม. 2 คน และผู้รอคัดกรองที่ไม่มีชื่อ อสม. หรือหน่วยบริการ 4 คน',
    );
    expect(screen.getByText('นางครบ').closest('tr')).toHaveTextContent('ไม่มีงานค้าง');
    await user.click(screen.getByRole('button', { name: /^ใบงาน Excel ของ ไม่มีชื่อ อสม\. ผู้รับผิดชอบ/ }));
    expect(wait).toHaveBeenCalledWith(
      expect.objectContaining({ units: ['90001'], screenerHash: 'c'.repeat(32), page: 1 }),
    );
    await waitFor(() =>
      expect(excel).toHaveBeenCalledWith(
        makeWait().records,
        'elderly_wait_osm_2570_2026-12-24.xlsx',
        'ใบงาน อสม',
      ),
    );

    await user.selectOptions(await choose('สถานะของ อสม.'), 'คัดกรองครบแล้ว');
    expect(screen.queryByText('นายรอ')).toBeNull();
    expect(history).toHaveBeenLastCalledWith({ state: 'finished' }, 'replace');
  });

  it('lists every village with a work sheet, and opens the people who wait there', async () => {
    const wait = vi.spyOn(api, 'getElderlyWait').mockResolvedValue(makeWait());
    const user = userEvent.setup();
    renderElderly({ ...list, sheets: 'villages' }, '2570', { unitOptions: UNITS });
    const [, ...rows] = within(
      await screen.findByRole('table', { name: 'หมู่บ้านและจำนวนผู้สูงอายุ' }),
    ).getAllByRole('row');
    // Most people waiting first
    expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual([
      'หมู่ที่ 7 บ้านทดสอบ ต.บ้านกลาง',
      'หมู่ที่ 2 บ้านสมมติ ต.บ้านกลาง',
      'หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลาง',
    ]);
    await user.click(within(rows[0]!).getByRole('button', { name: /^ใบงาน Excel/ }));
    expect(wait).toHaveBeenCalledWith(
      expect.objectContaining({ units: ['90002'], village: 'บ้านกลาง|7' }),
    );
    await waitFor(() =>
      expect(excel).toHaveBeenCalledWith(
        makeWait().records,
        'elderly_wait_village_m7_2570_2026-12-24.xlsx',
        'หมู่7',
      ),
    );

    await user.click(within(rows[0]!).getByRole('button', { name: /^ดูรายชื่อ/ }));
    expect(history).toHaveBeenLastCalledWith(
      expect.objectContaining({ group: 'waiting', units: ['90002'], village: 'บ้านกลาง|7' }),
      'push',
    );
    await waitFor(() => expect(lastQuery()).toMatchObject({ village: 'บ้านกลาง|7' }));
  });

  it('starts at the first page again, also when a filter is removed', async () => {
    people.mockImplementation(({ page }) => Promise.resolve(makePeople({ page, pages: 3 })));
    const user = userEvent.setup();
    renderElderly(list);
    await user.click(await screen.findByRole('button', { name: 'หน้าถัดไป' }));
    await screen.findByText('หน้าที่ 2 จาก 3 หน้า');
    const aged = screen.getByRole('checkbox', { name: 'มีอายุ 80 ปีขึ้นไป' });
    await user.click(aged);
    await waitFor(() => expect(lastQuery()).toMatchObject({ only: ['aged80'], page: 1 }));
    await user.click(aged);
    expect(await screen.findByText('หน้าที่ 1 จาก 3 หน้า')).toBeVisible();
  });

  it('offers the units of the chosen tambon, and keeps the filters when nobody is left', async () => {
    const summary = vi
      .spyOn(api, 'getElderlySummary')
      .mockImplementation(({ units }) =>
        Promise.resolve(
          makeSummary(units?.length ? { total: null, units: [] } : { units: TWO_UNITS }),
        ),
      );
    const user = userEvent.setup();
    renderElderly(list, '2570', {
      tambons: ['บ้านกลาง'],
      unitOptions: [
        ...UNITS,
        makeOption({
          code: '90003',
          name: 'รพ.สต.ไกล',
          tambon: 'เตาปูน',
          coveredTambons: ['เตาปูน'],
        }),
      ],
    });
    const unit = await choose('หน่วยบริการ');
    expect(within(unit).queryByRole('option', { name: 'รพ.สต.ไกล' })).toBeNull();

    people.mockResolvedValue(makePeople({ records: [], total: 0, pages: 0 }));
    await user.selectOptions(unit, 'รพ.สต.ตัวอย่างสอง');
    expect(await screen.findByText(/^ไม่พบผู้สูงอายุที่ตรงกับเงื่อนไข/)).toBeVisible();
    await waitFor(() => expect(summary).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'ล้างตัวกรองทั้งหมด' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ units: [], tambons: [] }));
    expect(screen.queryByRole('button', { name: 'เลิกกรอง ตำบลบ้านกลาง' })).toBeNull();
  });

  it('shows a village without anyone as a filter, not as the whole unit', async () => {
    renderElderly({ ...list, village: 'บ้านกลาง|9' }, '2570', { unitOptions: UNITS.slice(0, 1) });
    expect(await screen.findByRole('button', { name: 'เลิกกรอง หมู่ที่ 9' })).toBeVisible();
    expect(await choose('หมู่บ้าน')).toHaveDisplayValue('หมู่ที่ 9');
    expect(lastQuery()).toMatchObject({ village: 'บ้านกลาง|9' });
  });

  it('puts each row on a card where a table has no room', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: false,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    renderElderly(list);
    const cards = await screen.findByRole('list', { name: 'รายชื่อผู้สูงอายุ' });
    expect(within(cards).getByRole('listitem')).toHaveTextContent(
      /^นายสมมติ ตัวอย่าง.*อายุ \(ปี\)84.*กลุ่มศักยภาพติดบ้าน/,
    );
    expect(screen.queryByRole('table', { name: 'รายชื่อผู้สูงอายุ' })).toBeNull();
  });

  it('offers the villages of the only unit with people in the chosen tambon, and keeps to that unit (#201)', async () => {
    const user = userEvent.setup();
    showSummary({ units: [makeUnit(), makeUnit({ unitCode: '90002', screened: 0, waiting: 0 })] });
    renderElderly(list, '2570', { unitOptions: UNITS, tambons: ['บ้านกลาง'] });
    await user.selectOptions(await choose('หมู่บ้าน'), 'หมู่ที่ 2 บ้านสมมติ');
    // The link keeps a village only beside its unit (ADR-0014)
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ village: 'บ้านกลาง|2', units: ['90001'] }),
    );
  });

  it('gives a reader of one unit no choice of units, and the villages at once', async () => {
    showSummary({ units: [makeUnit()] });
    renderElderly(list, '2570', { unitOptions: UNITS.slice(0, 1) });
    expect(await choose('หมู่บ้าน')).toBeEnabled();
    expect(screen.queryByRole('combobox', { name: 'หน่วยบริการ' })).toBeNull();
    expect(screen.getByText('วิธีอ่านข้อมูล')).toBeVisible();
  });
});
