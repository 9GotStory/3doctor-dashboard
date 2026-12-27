import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authQueryOptions } from '@/features/auth/queries';
import * as carb from '@/features/carb/test-fixtures';
import * as elderly from '@/features/elderly/test-fixtures';
import { makeVolunteer } from '@/features/ncds/test-fixtures';
import { makeUnitRow } from '@/features/overview/test-fixtures';
import { api } from '@/lib/api';
import type { AuthUser } from '@/types/api';
import { DashboardPage } from './dashboard-page';

// The invisible joiners between words would hide the text from every query; format.test.ts covers them
vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

/** `EMPTY` covers the tambon of `A`, and no report has a row of it. */
const A = elderly.makeOption({ code: '90001', name: 'หน่วยเอ', coveredTambons: ['บ้านกลาง'] });
const B = elderly.makeOption({
  code: '90002',
  name: 'หน่วยบี',
  tambon: 'บ้านหนุน',
  coveredTambons: ['บ้านหนุน'],
});
const EMPTY = elderly.makeOption({
  code: '90003',
  name: 'หน่วยซี',
  coveredTambons: ['บ้านกลาง'],
});
const UNITS = [A, B, EMPTY];
const OFFICE = '90099';

interface Filters {
  tambons?: string[];
  units?: string[];
}

/** What the Worker answers for an area: the units with rows, the empty ones, and rows without a unit. */
function mockReports({ scope = UNITS, withRows = [A, B] } = {}) {
  const isDistrict = scope === UNITS;
  const isAsked = (unit: typeof A, { tambons = [], units = [] }: Filters) =>
    (tambons.length === 0 || unit.coveredTambons.some((t) => tambons.includes(t))) &&
    (units.length === 0 || units.includes(unit.code));
  const answer = (filters: Filters = {}) => {
    const listed = scope.filter((unit) => isAsked(unit, filters));
    return {
      listed: listed.map((unit) => ({ ...unit, hasRows: withRows.includes(unit) })),
      // Rows of the district office come back without a unit
      hasUnmapped: isDistrict && (!filters.units?.length || filters.units.includes(OFFICE)),
    };
  };
  const volunteers = { ncdsTotal: 4, carbTotal: 4, elderlyScreened: 6, elderlyWait: 4 };

  vi.spyOn(api, 'getDashboardOverview').mockImplementation((filters) => {
    const { listed, hasUnmapped } = answer(filters);
    const units = [
      ...listed.map(({ code, name, coveredTambons, hasRows }) =>
        makeUnitRow(code, { unitName: name, coveredTambons, ...(hasRows && volunteers) }),
      ),
      ...(hasUnmapped ? [makeUnitRow('', { isUnmapped: true, elderlyWait: 2 })] : []),
    ];
    return Promise.resolve({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      moduleUpdatedAt: { ncds: null, carb: null, elderlyWait: null, elderlyOk: null },
      totals: { ...makeUnitRow('', volunteers), unitCount: listed.length },
      units,
    });
  });
  vi.spyOn(api, 'getNcdsJson').mockResolvedValue({
    budgetYear: '2570',
    updatedAt: '24/12/2569 08:04',
    lastStatus: 'ok',
    total: 3,
    records: [
      ...withRows
        .filter((unit) => scope.includes(unit))
        .map((unit) =>
          makeVolunteer('100000', {
            unit_code: unit.code,
            ตำบล: unit.tambon,
            สังกัดหน่วยบริการ: unit.name,
          }),
        ),
      ...(isDistrict
        ? [makeVolunteer('000000', { unit_code: undefined, สังกัดหน่วยบริการ: 'ยังไม่ระบุหน่วยบริการ' })]
        : []),
    ],
  });
  vi.spyOn(api, 'getCarbSummary').mockImplementation((filters) => {
    const { listed, hasUnmapped } = answer(filters);
    const [unit, unmapped] = carb.makeSummary().units;
    if (!unit || !unmapped) throw new Error('Expected a unit and the rows without one');
    return Promise.resolve(
      carb.makeSummary({
        units: [
          ...listed.map(({ code, name, hasRows }) => ({
            ...unit,
            unitCode: code,
            unitName: name,
            ...(!hasRows && { volunteers: 0 }),
          })),
          ...(hasUnmapped ? [unmapped] : []),
        ],
      }),
    );
  });
  vi.spyOn(api, 'getElderlySummary').mockImplementation((filters) => {
    const { listed, hasUnmapped } = answer(filters);
    return Promise.resolve(
      elderly.makeSummary({
        units: [
          ...listed.map(({ code, name, hasRows }) =>
            elderly.makeUnit({
              unitCode: code,
              unitName: name,
              ...(!hasRows && { screened: 0, waiting: 0 }),
            }),
          ),
          ...(hasUnmapped
            ? [elderly.makeUnit({ unitCode: '', unitName: 'ยังไม่ระบุหน่วยบริการ' })]
            : []),
        ],
      }),
    );
  });
  vi.spyOn(api, 'getDashboardUnits').mockResolvedValue({
    budgetYear: '2570',
    tambons: [...new Set(scope.flatMap((unit) => unit.coveredTambons))],
    units: scope,
  });
}

const ADMIN: AuthUser = {
  authorized: true,
  email: 'admin@example.test',
  role: 'ADMIN',
  tambon: '',
  unitCode: '',
  unitNames: [],
};
const unitUser = (role: AuthUser['role'], units: Array<typeof A>): AuthUser => ({
  ...ADMIN,
  email: 'unit@example.test',
  role,
  tambon: units.map((unit) => unit.tambon).join(','),
  unitCode: units.map((unit) => unit.code).join(','),
  unitNames: units.map((unit) => unit.name),
});

function openPage(tab: string, filters: string, user = ADMIN) {
  vi.spyOn(api, 'getMe').mockResolvedValue(user);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(authQueryOptions.queryKey, user);
  const router = createMemoryRouter([{ path: '/', element: <DashboardPage /> }], {
    initialEntries: [`/?tab=${tab}${filters}`],
  });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const CARD = 'ผลงานของหน่วยบริการ';
const COMPARISON = 'ผลงานรายหน่วยบริการ';

/** `one` and `several`: the heading that only this form has. `note`: only with several units. */
const TABS = [
  {
    tab: 'overview',
    one: 'ผู้รอคัดกรองรายหมู่บ้าน',
    several: /^หน่วยบริการ \d แห่ง$/,
    note: /สสอ\.สอง เป็นผู้กำกับติดตาม/,
  },
  { tab: 'ncds', one: CARD, several: COMPARISON, note: null },
  { tab: 'carb', one: CARD, several: COMPARISON, note: null },
  {
    tab: 'elderly',
    one: CARD,
    several: COMPARISON,
    note: /คิดจากผู้สูงอายุในบัญชีของหน่วยบริการนั้น/,
  },
];

const findForm = (name: string | RegExp) =>
  screen.findByRole('heading', { name }, { timeout: 5_000 });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T05:00:00Z'), toFake: ['Date'] });
  mockReports();
  vi.spyOn(api, 'getBudgetYears').mockResolvedValue({
    currentBudgetYear: '2570',
    defaultBudgetYear: '2570',
    availableYears: ['2570'],
    syncedYears: ['2570'],
  });
  vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
    budgetYear: '2570',
    total: null,
    units: [],
  });
  vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
    budgetYear: '2570',
    unitCode: A.code,
    waitVillages: [],
    citizensScreened: null,
    citizensInvited: null,
  });
  vi.spyOn(api, 'getNcdsLastYear').mockResolvedValue({ budgetYear: '2570', lastYear: null });
  vi.spyOn(api, 'getElderlyResults').mockResolvedValue(elderly.makeResults());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(TABS)('one service unit on view: $tab (#201, ADR-0028)', (tab) => {
  async function expectOne() {
    expect(await findForm(tab.one)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: tab.several })).toBeNull();
    if (tab.note) expect(screen.queryByText(tab.note)).toBeNull();
  }
  async function expectSeveral() {
    expect(await findForm(tab.several)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: tab.one })).toBeNull();
    if (tab.note) expect(screen.getByText(tab.note)).toBeInTheDocument();
  }

  it('counts the only unit chosen', async () => {
    openPage(tab.tab, `&units=${A.code}`);
    await expectOne();
  });

  it('counts the only unit of a reader', async () => {
    mockReports({ scope: [A] });
    openPage(tab.tab, '', unitUser('STAFF', [A]));
    await expectOne();
  });

  it.each([
    ['the district office', ADMIN],
    ['a reader of two units', unitUser('UNIT_ADMIN', [A, B])],
  ])('counts the only unit with rows in the chosen tambon, for %s', async (_, user) => {
    if (user !== ADMIN) mockReports({ scope: [A, B] });
    openPage(tab.tab, '&tambons=บ้านกลาง', user);
    await expectOne();
  });

  it.each([
    ['nothing is chosen', ''],
    ['two units are chosen', `&units=${A.code},${B.code}`],
    ['two units are chosen and one has no rows', `&units=${A.code},${EMPTY.code}`],
    ['the chosen tambons hold two units with rows', '&tambons=บ้านกลาง,บ้านหนุน'],
  ])('shows several units when %s', async (_, filters) => {
    openPage(tab.tab, filters);
    await expectSeveral();
  });

  it('shows several units when only one of all units has rows', async () => {
    mockReports({ withRows: [A] });
    openPage(tab.tab, '');
    await expectSeveral();
  });

  it('never counts the district office or the rows without a unit', async () => {
    // Without the list of units the page cannot drop the office from a link
    vi.spyOn(api, 'getDashboardUnits').mockRejectedValue(new Error('เครือข่ายขัดข้อง'));
    openPage(tab.tab, `&units=${OFFICE}`);
    await screen.findAllByRole('heading', { level: 2 }, { timeout: 5_000 });
    expect(screen.queryByRole('heading', { name: tab.one })).toBeNull();
  });

  it('keeps the form of one unit until another unit has loaded', async () => {
    const router = openPage(tab.tab, `&units=${A.code}`);
    await expectOne();
    const pending = new Promise<never>(() => {});
    vi.mocked(api.getDashboardOverview).mockReturnValue(pending);
    vi.mocked(api.getCarbSummary).mockReturnValue(pending);
    vi.mocked(api.getElderlySummary).mockReturnValue(pending);
    await act(() => router.navigate(`/?tab=${tab.tab}&units=${B.code}`));
    expect(screen.getByRole('button', { name: 'หน่วยบริการ: หน่วยบี' })).toBeInTheDocument();
    await expectOne();
  });
});

describe('the overview of a tambon where other units have no data (#201)', () => {
  it('says that one unit has data, not that it is the only one, and asks for its work alone', async () => {
    const trends = vi
      .spyOn(api, 'getDashboardTrends')
      .mockReturnValue(new Promise<never>(() => {}));
    openPage('overview', '&tambons=บ้านกลาง');
    expect(
      await screen.findByText(/^ตำบลที่เลือกมีข้อมูลของหน่วยบริการแห่งเดียวคือ หน่วยเอ/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /ผลงานตามช่วงเวลา/ }));
    await waitFor(() =>
      expect(trends).toHaveBeenCalledWith(
        expect.objectContaining({ tambons: ['บ้านกลาง'], units: [A.code] }),
      ),
    );
  });

  it('never asks for the work of the unit before in an area chosen since', async () => {
    const trends = vi
      .spyOn(api, 'getDashboardTrends')
      .mockReturnValue(new Promise<never>(() => {}));
    const router = openPage('overview', '&tambons=บ้านกลาง');
    await userEvent.click(
      await screen.findByRole('button', { name: /ผลงานตามช่วงเวลา/ }, { timeout: 5_000 }),
    );
    vi.mocked(api.getDashboardOverview).mockReturnValue(new Promise<never>(() => {}));
    await act(() => router.navigate('/?tab=overview&tambons=บ้านหนุน'));
    await waitFor(() =>
      expect(trends).toHaveBeenLastCalledWith(expect.objectContaining({ tambons: ['บ้านหนุน'] })),
    );
    expect(trends.mock.lastCall?.[0]).not.toMatchObject({ units: [A.code] });
  });
});

describe('a village of the one unit on view (#201)', () => {
  const HASH = '0123456789abcdef'.repeat(2);

  it.each([
    ['its unit is chosen', `&units=${A.code}`],
    ['only its tambon is chosen', '&tambons=บ้านกลาง'],
  ])('narrows the people of the chosen อสม. when %s', async (_, filters) => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(api, 'getElderlyPeople').mockResolvedValue(elderly.makePeople());
    const router = openPage('elderly', `${filters}&section=list&screenerHash=${HASH}`);
    const villages = await screen.findByRole('combobox', { name: 'หมู่บ้าน' }, { timeout: 5_000 });
    await userEvent.selectOptions(villages, 'หมู่ที่ 2 บ้านสมมติ');
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('village')).toBe('บ้านกลาง|2');
    expect(params.get('units')).toBe(A.code);
    expect(params.get('screenerHash')).toBe(HASH);
  });
});
