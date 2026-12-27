import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { authQueryOptions } from '@/features/auth/queries';
import { api } from '@/lib/api';
import type { AuthUser } from '@/types/api';
import {
  sendMouseDown,
  sendSelectChange,
  settleBeforeRender,
  withUnflushedEvents,
} from '../test/unflushed-events';
import { keepWords } from '@/features/overview/format';
import { makePeople, makeSummary } from '@/features/elderly/test-fixtures';
import { DashboardPage } from './dashboard-page';

function renderDashboard(user: AuthUser, initialEntry = '/') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  qc.setQueryData(authQueryOptions.queryKey, user);

  const router = createMemoryRouter([{ path: '/', element: <DashboardPage /> }], {
    initialEntries: [initialEntry],
  });

  const result = render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return {
    ...result,
    router,
    search: () => decodeURIComponent(router.state.location.search),
  };
}

/** Opens the unit's row on the overview, then follows one of its links. */
async function openFromRow(
  user: ReturnType<typeof userEvent.setup>,
  unitName: string,
  link: RegExp,
) {
  await user.click(
    await screen.findByRole('button', { name: new RegExp(`^${unitName}`) }, { timeout: 5_000 }),
  );
  await user.click(screen.getByRole('button', { name: link }));
}

const openNcdsOf = (user: ReturnType<typeof userEvent.setup>, unitName: string) =>
  openFromRow(user, unitName, /^หน้า 5 บทบาท NCDs ของ/);

const ONE_UNIT = {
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
};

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
    vi.spyOn(api, 'getDashboardUnitDetail').mockResolvedValue({
      budgetYear: '2570',
      unitCode: '6415',
      waitVillages: [],
      citizensScreened: null,
      citizensInvited: null,
    });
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
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
      budgetYear: '2570',
      total: { volunteers: [4, 0, 6, 0], waiting: [9, 0, 1, 0], waitingUnmatched: 0 },
      units: [
        {
          unitCode: '6415',
          unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          volunteers: [4, 0, 6, 0],
          waiting: [9, 0, 1, 0],
          waitingUnmatched: 0,
        },
      ],
    });
    vi.spyOn(api, 'getUnitVolunteers').mockResolvedValue({
      budgetYear: '2570',
      unitCode: '6415',
      isYearEnded: false,
      volunteers: [],
      waitingUnmatched: 0,
      registryStatus: 'ok',
    });
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '15/10/2569 08:04',
      moduleUpdatedAt: {
        ncds: '15/10/2569 08:01',
        carb: '15/10/2569 08:02',
        elderlyWait: '15/10/2569 08:03',
        elderlyOk: '15/10/2569 08:04',
      },
      totals: {
        unitCount: 2,
        villageCount: 8,
        ncdsTotal: 20,
        ncdsAvgPercent: 85.5,
        ncdsDone: [8, 8, 8, 8, 8, 8],
        ncdsNotStarted: 1,
        carbTotal: 20,
        carbAvgPercent: 90,
        carbDone: [9, 8],
        carbNotStarted: 1,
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
          ncdsDone: [8, 8, 8, 8, 8, 8],
          ncdsNotStarted: 1,
          carbTotal: 10,
          carbAvgPercent: 80,
          carbDone: [9, 8],
          carbNotStarted: 1,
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
          ncdsDone: [8, 8, 8, 8, 8, 8],
          ncdsNotStarted: 1,
          carbTotal: 10,
          carbAvgPercent: 100,
          carbDone: [9, 8],
          carbNotStarted: 1,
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
          ncdsDone: [8, 8, 8, 8, 8, 8],
          ncdsNotStarted: 1,
          carbTotal: 0,
          carbAvgPercent: 0,
          carbDone: [9, 8],
          carbNotStarted: 1,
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
    vi.spyOn(api, 'getNcdsLastYear').mockResolvedValue({ budgetYear: '2570', lastYear: null });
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

  it('defaults SUPER_ADMIN to ภาพรวม tab, states people without a unit, and supports drill-down to NCDs', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
    const user = userEvent.setup();
    renderDashboard(superAdmin);

    // Overview tab is default and renders matrix + unmapped row + unit filter
    expect(
      await screen.findByRole('heading', { name: 'หน่วยบริการ 2 แห่ง' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('รพ.สต.บ้านวังดิน').length).toBeGreaterThan(0);
    expect(screen.getByText(/5\sคน.* ที่ยังไม่ทราบหน่วยบริการไว้ด้วย/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ })).toBeInTheDocument();

    await openNcdsOf(user, 'รพ.สต.บ้านวังดิน');

    // Switches to NCDs tab filtered strictly to unit 6415 (1 of 2 records)
    expect(
      await screen.findByRole('heading', { name: 'ผลงานของหน่วยบริการ' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('table', { name: /^อสม\. 1 คน/ })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /หน่วยบริการ: รพ\.สต\.บ้านวังดิน/ })).toBeInTheDocument();
  }, 15_000);

  it('lands single-unit STAFF on the overview of their unit, without a unit filter (#173)', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
    vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
    const overview = await api.getDashboardOverview();
    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      ...overview,
      units: overview.units.slice(0, 1),
    });
    const ncds = vi.spyOn(api, 'getNcdsJson');

    renderDashboard(singleUnitStaff);

    expect(
      await screen.findByRole(
        'heading',
        { name: keepWords('ผู้รอคัดกรองรายหมู่บ้าน') },
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(/^ภาพรวม$/);
    expect(ncds).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/หน่วยบริการ: รพ\.สต\.บ้านวังดิน/)).toBeInTheDocument();
  }, 15_000);

  it('shows single-unit STAFF only the card of their unit on the NCDs tab', async () => {
    vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
    vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
    const { records, ...ncds } = await api.getNcdsJson();
    vi.spyOn(api, 'getNcdsJson').mockResolvedValue({ ...ncds, records: records.slice(0, 1) });

    const { search } = renderDashboard(singleUnitStaff, '/?tab=ncds');

    expect(
      await screen.findByRole('heading', { name: 'ผลงานของหน่วยบริการ' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(search()).toBe('?tab=ncds');
    // With one unit in scope there is nothing to compare, so only its card shows
    expect(screen.queryByRole('group', { name: 'มุมมอง' })).not.toBeInTheDocument();
  }, 15_000);

  it('tells a reader without an active unit why there are no figures, and asks for none', async () => {
    const noUnit = { ...singleUnitStaff, tambon: '', unitCode: '', unitNames: [] };
    vi.spyOn(api, 'getMe').mockResolvedValue(noUnit);
    vi.spyOn(api, 'getDashboardUnits').mockResolvedValue({
      budgetYear: '2570',
      tambons: [],
      units: [],
    });
    renderDashboard(noUnit);

    expect(await screen.findByText(/บัญชีนี้ไม่มีหน่วยบริการที่ใช้ได้/)).toBeInTheDocument();
    expect(screen.queryByText('รพ.สต.บ้านวังดิน')).not.toBeInTheDocument();
    expect(api.getDashboardOverview).not.toHaveBeenCalled();
    expect(api.getVolunteersStarted).not.toHaveBeenCalled();
  });

  it('lands multi-unit UNIT_ADMIN immediately on ภาพรวม without flashing NCDs and cascades Tambon -> Unit dropdown', async () => {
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
      await screen.findByRole('heading', { name: 'หน่วยบริการ 2 แห่ง' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(ncdsSpy).not.toHaveBeenCalled();

    // Select tambon 'บ้านกลาง' -> UnitMultiSelect cascades to show only รพ.สต.บ้านวังดิน
    await user.click(screen.getByRole('button', { name: /ตำบล: ทุกตำบล/ }));
    await user.click(screen.getByText('บ้านกลาง'));
    await user.click(screen.getByRole('button', { name: /หน่วยบริการ: ทุกหน่วยบริการ/ }));

    expect(screen.getByText('ทุกหน่วยบริการ (1 แห่ง)')).toBeInTheDocument();
  }, 15_000);

  describe('View Link (ADR-0014)', () => {
    const NOTICE = 'ตัวกรองบางรายการในลิงก์ใช้ไม่ได้ จึงแสดงข้อมูลตามสิทธิ์ของคุณ';
    const yearSelect = () => screen.getByLabelText('เลือกปีงบประมาณ');
    const activeTab = () => screen.getByRole('tab', { selected: true });

    it('restores year, tab, filters and comparison from the URL', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const link = '?year=2570&tambons=บ้านกลาง&units=6415&compare=2569';
      const { search } = renderDashboard(superAdmin, `/${link}`);

      expect(await screen.findByLabelText('เทียบกับปีงบประมาณ', {}, { timeout: 5_000 })).toHaveValue(
        '2569',
      );
      expect(yearSelect()).toHaveValue('2570');
      expect(activeTab()).toHaveTextContent(/^ภาพรวม$/);
      expect(screen.getByRole('button', { name: 'ตำบล: บ้านกลาง' })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /หน่วยบริการ: รพ\.สต\.บ้านวังดิน/ }),
      ).toBeInTheDocument();
      expect(search()).toBe(link);
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
      // Every overview request already carried the filters
      for (const [params] of vi.mocked(api.getDashboardOverview).mock.calls) {
        expect(params).toMatchObject({ tambons: ['บ้านกลาง'], units: ['6415'] });
      }
    });

    it('pushes tab changes, replaces filter changes, and restores the view with Back/Forward', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const user = userEvent.setup();
      const { router, search } = renderDashboard(superAdmin);

      await user.click(await screen.findByRole('tab', { name: /5 บทบาท NCDs/ }));
      await waitFor(() => expect(search()).toBe('?tab=ncds'));

      await user.selectOptions(yearSelect(), '2569');
      await waitFor(() => expect(search()).toBe('?year=2569&tab=ncds'));
      expect(yearSelect()).toHaveValue('2569');

      await act(() => router.navigate(-1));
      await waitFor(() => expect(search()).toBe(''));
      expect(activeTab()).toHaveTextContent(/^ภาพรวม$/);
      expect(yearSelect()).toHaveValue('2570');

      await act(() => router.navigate(1));
      await waitFor(() => expect(activeTab()).toHaveTextContent('5 บทบาท NCDs'));
      expect(yearSelect()).toHaveValue('2569');
    });

    it('records a drill-down as one history entry, and one Back undoes all of it', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const user = userEvent.setup();
      const { router, search } = renderDashboard(superAdmin, '/?tambons=บ้านกลาง&compare=2569');

      await openNcdsOf(user, 'รพ.สต.บ้านวังดิน');
      await waitFor(() => expect(search()).toBe('?tab=ncds&units=6415'));

      await act(() => router.navigate(-1));
      await waitFor(() => expect(search()).toBe('?tambons=บ้านกลาง&compare=2569'));
    });

    it('opens the อสม. of a unit who have not started, on the elderly tab', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      vi.spyOn(api, 'getElderlySummary').mockResolvedValue(makeSummary());
      const volunteers = vi.spyOn(api, 'getElderlyVolunteers').mockResolvedValue({
        budgetYear: '2570',
        updatedAt: '-',
        volunteers: [],
        withoutVolunteer: [],
        registryStatus: 'ok',
      });
      const user = userEvent.setup();
      const { search } = renderDashboard(superAdmin);

      await user.click(
        await screen.findByRole('button', { name: /^รพ\.สต\.บ้านวังดิน ?ผู้\u2060?สูง.*อยู่กับ อสม\./ }),
      );
      await user.click(
        await screen.findByRole('button', {
          name: 'รายชื่อ อสม. ที่ยังไม่เริ่มคัดกรองผู้สูงอายุ ของ รพ.สต.บ้านวังดิน',
        }),
      );
      await waitFor(() =>
        expect(search()).toBe(
          '?tab=elderly&units=6415&section=list&sheets=volunteers&state=notStarted',
        ),
      );
      await waitFor(() =>
        expect(volunteers).toHaveBeenCalledWith(expect.objectContaining({ units: ['6415'] })),
      );
    });

    it("opens the unit's waiting list, and the elderly tab itself still starts on its progress", async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      vi.spyOn(api, 'getElderlySummary').mockResolvedValue(makeSummary());
      const people = vi.spyOn(api, 'getElderlyPeople').mockResolvedValue({
        budgetYear: '2570',
        updatedAt: '-',
        records: [],
        total: 0,
        page: 1,
        pages: 0,
        volunteer: null,
        hasLastYear: true,
        registryStatus: 'ok',
      });
      const user = userEvent.setup();
      const { router, search } = renderDashboard(superAdmin);

      await openFromRow(user, 'รพ.สต.บ้านวังดิน', /^รายชื่อผู้สูงอายุที่รอคัดกรอง ของ/);
      await waitFor(() =>
        expect(search()).toBe('?tab=elderly&units=6415&section=list&group=waiting'),
      );
      expect(
        await screen.findByRole('tab', { name: 'รายชื่อและใบงาน' }, { timeout: 5_000 }),
      ).toHaveAttribute('aria-selected', 'true');
      await waitFor(() =>
        expect(people).toHaveBeenCalledWith(expect.objectContaining({ units: ['6415'] })),
      );

      await user.click(screen.getByRole('tab', { name: 'นับคาร์บ' }));
      expect(search()).toBe('?tab=carb&units=6415');
      await user.click(screen.getByRole('tab', { name: 'คัดกรองผู้สูงอายุ' }));
      expect(
        await screen.findByRole('tab', { name: 'ความคืบหน้า' }, { timeout: 5_000 }),
      ).toHaveAttribute('aria-selected', 'true');

      // Back reopens the list that the link opened
      await act(() => router.navigate(-2));
      expect(await screen.findByRole('tab', { name: 'รายชื่อและใบงาน' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    describe('from an อสม. to their people (#175)', () => {
      const hash = 'b'.repeat(32);
      const listed = (name: string, waiting: number) => ({
        name,
        people: 1,
        sharedBy: 1,
        village: null,
        ncdsDone: 1,
        carbDone: 0,
        notOnReports: [],
        ncdsMissing: null,
        carbMissing: null,
        nextSteps: { ncds: null, carb: null, elderly: null },
        screened: 0,
        waiting,
        screenerHash: waiting > 0 ? hash : null,
      });
      const openList = '&section=list&group=waiting&screenerHash=' + hash;
      const nameLink = { name: /^นางสอง ทดสอบ/ };
      let people: MockInstance<typeof api.getElderlyPeople>;

      beforeEach(async () => {
        Element.prototype.scrollIntoView = vi.fn();
        const overview = await api.getDashboardOverview();
        vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
          ...overview,
          units: overview.units.slice(0, 1),
        });
        vi.spyOn(api, 'getUnitVolunteers').mockResolvedValue({
          budgetYear: '2570',
          unitCode: '6415',
          isYearEnded: false,
          volunteers: [
            { ...listed('นางหนึ่ง ทดสอบ', 0), ncdsDone: 0 },
            listed('นางสอง ทดสอบ', 5),
            listed('นางสาม ทดสอบ', 0),
          ],
          waitingUnmatched: 0,
          registryStatus: 'ok',
        });
        vi.spyOn(api, 'getElderlySummary').mockResolvedValue(makeSummary());
        people = vi
          .spyOn(api, 'getElderlyPeople')
          .mockResolvedValue(makePeople({ volunteer: 'นางสอง ทดสอบ', total: 5 }));
      });

      it('opens the waiting list, and Back shows the list of อสม. as it was', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
        vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
        const user = userEvent.setup();
        const { router, search } = renderDashboard(singleUnitStaff);

        const period = { name: /^ผลงานตามช่วงเวลา/ };
        await user.click(await screen.findByRole('button', period));
        await user.click(await screen.findByRole('button', { name: /^เริ่มแล้ว 1 งาน/ }));
        await user.type(screen.getByRole('searchbox', { name: 'ค้นหา' }), 'สอง');
        await user.click(screen.getByRole('button', nameLink));
        await waitFor(() => expect(search()).toBe(`?tab=elderly&units=6415${openList}`));
        expect(
          await screen.findByRole(
            'button',
            { name: 'เลิกกรอง อสม. นางสอง ทดสอบ' },
            { timeout: 5_000 },
          ),
        ).toBeInTheDocument();
        expect(people).toHaveBeenCalledWith(
          expect.objectContaining({ screenerHash: hash, units: ['6415'], search: '' }),
        );

        await act(() => router.navigate(-1));
        expect(await screen.findByRole('button', nameLink)).toBeInTheDocument();
        expect(search()).toBe('');
        expect(screen.getByRole('button', { name: /^เริ่มแล้ว 1 งาน/ })).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        expect(screen.getByRole('searchbox', { name: 'ค้นหา' })).toHaveValue('สอง');
        expect(screen.getByRole('button', period)).toHaveAttribute('aria-expanded', 'true');
      });

      it('keeps the chosen tambon, which the number on the row counts', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const user = userEvent.setup();
        const { search } = renderDashboard(superAdmin, '/?tambons=บ้านกลาง');
        await user.click(await screen.findByRole('button', nameLink));
        await waitFor(() =>
          expect(search()).toBe(`?tab=elderly&tambons=บ้านกลาง&units=6415${openList}`),
        );
      });

      it('returns with the button to the area and the comparison it left, with the focus', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const user = userEvent.setup();
        const start = '?tambons=บ้านกลาง&compare=2569';
        const { search } = renderDashboard(superAdmin, `/${start}`);
        await user.click(await screen.findByRole('button', nameLink));
        const back = { name: 'กลับหน้าภาพรวม' };
        await user.click(await screen.findByRole('button', back, { timeout: 5_000 }));
        await waitFor(() => expect(search()).toBe(start));
        expect(screen.getByRole('tab', { name: 'ภาพรวม' })).toHaveFocus();
      });

      it('opens the overview of the unit from a link that someone sent', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const user = userEvent.setup();
        const { search } = renderDashboard(superAdmin, `/?tab=elderly&units=6415${openList}`);
        const back = { name: 'กลับหน้าภาพรวม' };
        await user.click(await screen.findByRole('button', back, { timeout: 5_000 }));
        await waitFor(() => expect(search()).toBe('?units=6415'));
      });

      it('drops the อสม. with their service unit', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const user = userEvent.setup();
        const { search } = renderDashboard(superAdmin, `/?tab=elderly&units=6415${openList}`);
        await user.selectOptions(
          await screen.findByRole('combobox', { name: 'หน่วยบริการ' }, { timeout: 5_000 }),
          'รพ.สต.บ้านหนุน',
        );
        await waitFor(() =>
          expect(search()).toBe('?tab=elderly&units=6411&section=list&group=waiting'),
        );
      });
    });

    it('drills into a deactivated unit that the overview still reports', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
      const user = userEvent.setup();
      const { search } = renderDashboard(superAdmin);

      // 6411 has a row in the overview but is not among the selectable units
      await openNcdsOf(user, 'รพ.สต.บ้านหนุน');

      expect(
        await screen.findByRole('table', { name: /^อสม\. 1 คน/ }, { timeout: 5_000 }),
      ).toBeInTheDocument();
      expect(search()).toBe('?tab=ncds&units=6411');
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });

    it('stays on the restored tab when the window regains focus after Back', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const user = userEvent.setup();
      const { router, search } = renderDashboard(superAdmin);

      const ncdsTab = await screen.findByRole('tab', { name: /5 บทบาท NCDs/ });
      await user.click(ncdsTab);
      await waitFor(() => expect(search()).toBe('?tab=ncds'));
      await act(() => router.navigate(-1));

      // Returning to the window refocuses the tab that was clicked last
      act(() => {
        ncdsTab.blur();
        ncdsTab.focus();
      });
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(search()).toBe('');
      expect(activeTab()).toHaveTextContent(/^ภาพรวม$/);
    });

    it('clears all filters in a single update', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const user = userEvent.setup();
      const { router, search } = renderDashboard(
        superAdmin,
        '/?year=2569&tab=ncds&tambons=บ้านกลาง&units=6415',
      );
      const clear = await screen.findByRole('button', { name: 'ล้างตัวกรอง' });
      const visited: string[] = [];
      const unsubscribe = router.subscribe((state) => {
        visited.push(state.location.search);
      });
      await user.click(clear);
      await waitFor(() => expect(search()).toBe('?year=2569&tab=ncds'));
      unsubscribe();
      expect(new Set(visited.filter((s) => !s.includes('units')))).toEqual(
        new Set(['?year=2569&tab=ncds']),
      );
    });

    describe('when the next action arrives before the page has re-rendered (#59)', () => {
      const ncdsTab = () => screen.getByRole('tab', { name: /5 บทบาท NCDs/ });

      it('keeps the filter when a tab is clicked', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const { search } = renderDashboard(superAdmin);
        await screen.findByRole('button', { name: /^ตำบล:/ });

        await withUnflushedEvents(async () => {
          sendSelectChange(yearSelect(), '2569');
          await settleBeforeRender(() => search() === '?year=2569');
          sendMouseDown(ncdsTab());
          await waitFor(() => expect(ncdsTab()).toHaveAttribute('aria-selected', 'true'));
        });

        expect(search()).toBe('?year=2569&tab=ncds');
        expect(yearSelect()).toHaveValue('2569');
      });

      it.each([
        { menu: /^ตำบล:/, first: 'บ้านกลาง', second: 'บ้านหนุน', result: '?tambons=บ้านกลาง,บ้านหนุน' },
        { menu: /^หน่วยบริการ:/, first: /บ้านวังดิน/, second: /บ้านหนุน/, result: '?units=6415,6411' },
      ])('keeps both options picked in the menu $menu', async ({ menu, first, second, result }) => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        const user = userEvent.setup();
        const { search } = renderDashboard(superAdmin);
        await user.click(await screen.findByRole('button', { name: menu }));
        const firstOption = screen.getByRole('checkbox', { name: first });
        const secondOption = screen.getByRole('checkbox', { name: second });

        await withUnflushedEvents(async () => {
          firstOption.click();
          await settleBeforeRender(() => search() !== '');
          secondOption.click();
          await waitFor(() => expect(secondOption).toBeChecked());
        });

        expect(search()).toBe(result);
      });

      it('keeps the clicked tab when the unit options arrive and an invalid filter is removed', async () => {
        vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
        let deliverUnits: (units: typeof ONE_UNIT) => void = () => {};
        vi.spyOn(api, 'getDashboardUnits').mockReturnValue(
          new Promise((resolve) => {
            deliverUnits = resolve;
          }),
        );
        const { search } = renderDashboard(superAdmin, '/?units=6415,9999');
        await waitFor(() => expect(api.getDashboardUnits).toHaveBeenCalled());

        // Let the query result reach React before the pending navigation renders
        notifyManager.setScheduler(queueMicrotask);
        try {
          await withUnflushedEvents(async () => {
            sendMouseDown(ncdsTab());
            await settleBeforeRender(() => search() === '?tab=ncds&units=6415,9999');
            deliverUnits(ONE_UNIT);
            await waitFor(() => expect(search()).not.toContain('9999'));
          });
        } finally {
          notifyManager.setScheduler(defaultScheduler);
        }

        expect(search()).toBe('?tab=ncds&units=6415');
      });
    });

    it('stops comparing when the fiscal year changes', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const user = userEvent.setup();
      const { search } = renderDashboard(superAdmin);

      await user.selectOptions(
        await screen.findByLabelText('เทียบกับปีงบประมาณ', {}, { timeout: 5_000 }),
        '2569',
      );
      await waitFor(() => expect(search()).toBe('?compare=2569'));
      await user.selectOptions(yearSelect(), '2569');
      await waitFor(() => expect(search()).toBe('?year=2569'));
      // No synced year is earlier than 2569, so there is nothing left to compare with
      await waitFor(() =>
        expect(screen.queryByLabelText('เทียบกับปีงบประมาณ')).not.toBeInTheDocument(),
      );
    });

    it("shows STAFF only their own data when opening another unit's link", async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
      vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
      const elderlySpy = vi.spyOn(api, 'getElderlySummary').mockRejectedValue(new Error('offline'));
      const user = userEvent.setup();
      const { search } = renderDashboard(
        singleUnitStaff,
        '/?tab=elderly&tambons=บ้านหนุน&units=6411',
      );

      const notice = await screen.findByText(NOTICE);
      await waitFor(() => expect(search()).toBe('?tab=elderly'));
      await waitFor(() => expect(elderlySpy).toHaveBeenCalled());
      expect(JSON.stringify(elderlySpy.mock.calls)).not.toMatch(/6411|บ้านหนุน/);
      expect(document.body).not.toHaveTextContent(/6411|บ้านหนุน/);

      await user.click(screen.getByRole('button', { name: 'ปิดข้อความแจ้งเตือน' }));
      expect(notice).not.toBeInTheDocument();
    });

    it('keeps the valid units of a mixed link and shows the notice', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const { search } = renderDashboard(superAdmin, '/?units=99999,6411');

      expect(await screen.findByText(NOTICE)).toBeInTheDocument();
      await waitFor(() => expect(search()).toBe('?units=6411'));
      await waitFor(() => expect(api.getDashboardOverview).toHaveBeenCalled());
      expect(JSON.stringify(vi.mocked(api.getDashboardOverview).mock.calls)).not.toContain('99999');
    });

    it('never requests data for a fiscal year that is not available', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      const { search } = renderDashboard(superAdmin, '/?year=2566');

      expect(await screen.findByText(NOTICE)).toBeInTheDocument();
      await waitFor(() => expect(search()).toBe(''));
      expect(yearSelect()).toHaveValue('2570');
      expect(api.getDashboardUnits).not.toHaveBeenCalledWith('2566');
    });

    it('opens a shared tab=overview link for a single-unit user, with its comparison (#173)', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(singleUnitStaff);
      vi.spyOn(api, 'getDashboardUnits').mockResolvedValue(ONE_UNIT);
      const { search } = renderDashboard(singleUnitStaff, '/?tab=overview&compare=2569');

      await waitFor(() => expect(search()).toBe('?compare=2569'));
      expect(activeTab()).toHaveTextContent(/^ภาพรวม$/);
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });

    it('keeps the link intact and offers retry when the unit options cannot be loaded', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      vi.spyOn(api, 'getDashboardUnits').mockRejectedValueOnce(new Error('offline'));
      const user = userEvent.setup();
      const { search } = renderDashboard(superAdmin, '/?units=99999');

      await user.click(await screen.findByRole('button', { name: 'ลองใหม่' }));
      // Checked only once the options are known
      expect(await screen.findByText(NOTICE)).toBeInTheDocument();
      await waitFor(() => expect(search()).toBe(''));
    });

    it('keeps the linked year selected when the fiscal-year list cannot be loaded', async () => {
      vi.spyOn(api, 'getMe').mockResolvedValue(superAdmin);
      vi.spyOn(api, 'getBudgetYears').mockRejectedValue(new Error('offline'));
      const { search } = renderDashboard(superAdmin, '/?year=2566');

      await waitFor(() => expect(api.getDashboardUnits).toHaveBeenCalledWith('2566'), {
        timeout: 5_000,
      });
      expect(yearSelect()).toHaveValue('2566');
      expect(search()).toBe('?year=2566');
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });
  });
});
