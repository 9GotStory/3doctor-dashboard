import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeDoctors,
  makePopulation,
  makeRegistrySummary,
  makeVolunteer,
  makeVolunteers,
  makeVulnerable,
} from '@/features/personal/test-fixtures';
import {
  sendMouseDown,
  sendSelectChange,
  settleBeforeRender,
  withUnflushedEvents,
} from '../test/unflushed-events';
import { createAppRoutes } from '../router';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderAtPath(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const router = createMemoryRouter(createAppRoutes(queryClient), {
    initialEntries: [initialEntry],
  });

  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { ...result, queryClient, router };
}

describe('PersonalPage & 4-tier RBAC route guards (/personal)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    // jsdom has no layout
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('redirects UNIT_ADMIN away from /personal back to /', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'unit-head@example.test',
            role: 'UNIT_ADMIN',
            tambon: 'บ้านกลาง',
          }),
        );
      }
      if (url.startsWith('/api/budget-years')) {
        return Promise.resolve(
          jsonResponse({
            currentBudgetYear: '2569',
            defaultBudgetYear: '2569',
            availableYears: ['2569'],
            syncedYears: ['2569'],
          }),
        );
      }
      if (url.startsWith('/api/tambons')) {
        return Promise.resolve(jsonResponse({ budgetYear: '2569', tambons: ['บ้านกลาง'] }));
      }
      if (url.startsWith('/api/ncds')) {
        return Promise.resolve(
          jsonResponse({
            budgetYear: '2569',
            updatedAt: '30/09/2569 17:00',
            lastStatus: '✅ สำเร็จ',
            total: 0,
            records: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const { router } = renderAtPath('/personal');

    await waitFor(
      () => {
        expect(router.state.location.pathname).toBe('/');
      },
      { timeout: 5000 },
    );
    expect(screen.queryByRole('link', { name: /ข้อมูลประชากร/ })).not.toBeInTheDocument();
  });

  it('allows ADMIN on /personal (read-only), filters by hospcode, and shows full CID only inside Detail Modal', async () => {
    const requestedUrls: string[] = [];

    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);

      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'district-admin@example.test',
            role: 'ADMIN',
            tambon: '',
          }),
        );
      }
      if (url === '/api/personal/summary') {
        return Promise.resolve(
          jsonResponse({
            syncMeta: {
              recordsTotal: 2,
              activeCount: 2,
              inactiveCount: 0,
              detailSyncedCount: 1,
              detailPendingCount: 1,
              hospcodeCount: 1,
              lastListSyncAt: '21/12/2569 16:00:00',
              lastDetailSyncAt: '21/12/2569 16:05:00',
              lastStatus: '✅ ดึงรายละเอียดแล้ว 1/2 ราย',
              lastColo: 'BKK',
            },
            hospcodes: [
              {
                hospcode: 'GA0000588',
                unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
                count: 1,
              },
            ],
            unassignedHospcodeCount: 1,
            tambons: [{ value: 'บ้านกลาง', count: 2 }],
            statuses: [{ value: 'ดำเนินการแล้ว', count: 2 }],
            elderlyGroups: [{ value: 'กลุ่มติดสังคม', count: 1 }],
            oskStatuses: [{ value: 'เป็นสมาชิก', count: 1 }],
            headline: makeRegistrySummary().headline,
          }),
        );
      }
      if (url === '/api/personal/900001') {
        return Promise.resolve(
          jsonResponse({
            personalId: '900001',
            cid: '1234567890123',
            cidMasked: '1-2345-6789X-XX-X',
            hospcode: 'GA0000588',
            unitKey: 'GA0000588',
            unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
            unitFromVillage: false,
            prefix: 'นาง',
            firstName: 'ทดสอบ',
            lastName: 'หนึ่ง',
            sex: 'หญิง',
            birthDay: '14',
            birthMonth: '04',
            birthYearBe: '2506',
            telephone: '0812345678',
            address: '10/1',
            moo: '04',
            soi: '',
            road: '',
            tambon: 'บ้านกลาง',
            amphoe: 'สอง',
            changwat: 'แพร่',
            listStatus: 'ดำเนินการแล้ว',
            doctor1Name: 'นายอสม ทดสอบ',
            doctor1Tel: '0612345678',
            doctor1Cid: '1111111111111',
            doctor2Name: 'นางสาวรพสต ทดสอบ',
            doctor2Tel: '',
            doctor3Name: 'นพ.ทดสอบ รพสอง',
            doctor3Tel: '054000000',
            elderlyGroup: 'กลุ่มติดสังคม',
            oskStatus: 'เป็นสมาชิก',
            diseases: ['โรคเบาหวาน'],
            isActive: true,
            listSyncedAt: '2026-12-21T09:00:00.000Z',
            detailSyncedAt: '2026-12-21T09:05:00.000Z',
          }),
        );
      }
      if (url.startsWith('/api/personal')) {
        return Promise.resolve(
          jsonResponse({
            records: [
              {
                personalId: '900001',
                cidMasked: '1-2345-6789X-XX-X',
                hospcode: 'GA0000588',
                unitKey: 'GA0000588',
                unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
                unitFromVillage: false,
                prefix: 'นาง',
                firstName: 'ทดสอบ',
                lastName: 'หนึ่ง',
                sex: 'หญิง',
                birthYearBe: '2506',
                moo: '04',
                tambon: 'บ้านกลาง',
                listStatus: 'ดำเนินการแล้ว',
                elderlyGroup: 'กลุ่มติดสังคม',
                oskStatus: 'เป็นสมาชิก',
                diseaseCount: 1,
                detailSynced: true,
                isActive: true,
              },
            ],
            total: 1,
            page: 1,
            pages: 1,
            pageSize: 50,
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    renderAtPath('/personal?tab=list');

    expect(await screen.findByRole('heading', { name: /ทะเบียนประชากร 3 หมอ/ })).toBeInTheDocument();
    // ADMIN must NOT see Sync Console button
    expect(screen.queryByRole('link', { name: /Sync Console/ })).not.toBeInTheDocument();
    // Strictly read-only: no Edit, Delete, or Excel export buttons
    expect(screen.queryByRole('button', { name: /แก้ไข|บันทึก|ลบ|Excel/i })).not.toBeInTheDocument();

    // Table shows masked CID ONLY — plaintext 13-digit CID must NOT be rendered yet
    expect(await screen.findAllByText('1-2345-6789X-XX-X')).not.toHaveLength(0);
    expect(screen.queryByText('1234567890123')).not.toBeInTheDocument();

    // Filter by hospcode
    const hospSelect = screen.getByLabelText('กรองตามสังกัดหน่วยบริการ');
    await user.selectOptions(hospSelect, 'GA0000588');
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('hospcode=GA0000588'))).toBe(true);
    });

    // Open read-only detail modal -> shows full 13-digit CID, 3 doctors, and 7 diseases
    const detailButtons = screen.getAllByRole('button', { name: /ดูรายละเอียด/ });
    await user.click(detailButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('1234567890123')).toBeInTheDocument();
    expect(within(dialog).getByText(/CID: 1111111111111/)).toBeInTheDocument();
    expect(within(dialog).getByText('โรคเบาหวาน')).toBeInTheDocument();
  });

  it('redirects ADMIN away from /sync back to / (Sync Console remains SUPER_ADMIN only)', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'district-admin@example.test',
            role: 'ADMIN',
            tambon: '',
          }),
        );
      }
      if (url.startsWith('/api/budget-years')) {
        return Promise.resolve(
          jsonResponse({
            currentBudgetYear: '2569',
            defaultBudgetYear: '2569',
            availableYears: ['2569'],
            syncedYears: ['2569'],
          }),
        );
      }
      if (url.startsWith('/api/tambons')) {
        return Promise.resolve(jsonResponse({ budgetYear: '2569', tambons: ['บ้านกลาง'] }));
      }
      if (url.startsWith('/api/ncds')) {
        return Promise.resolve(
          jsonResponse({
            budgetYear: '2569',
            updatedAt: '30/09/2569 17:00',
            lastStatus: '✅ สำเร็จ',
            total: 0,
            records: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const { router } = renderAtPath('/sync');
    await waitFor(
      () => {
        expect(router.state.location.pathname).toBe('/');
      },
      { timeout: 5000 },
    );
    // ADMIN sees ข้อมูลประชากร link on Dashboard, does NOT see Sync Console
    expect(await screen.findByRole('link', { name: /ข้อมูลประชากร/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Sync Console/ })).not.toBeInTheDocument();
  });

  it('reads the figures of a tab only when it opens, and drills down with doctorGap (ADR-0013, #36)', async () => {
    const requestedUrls: string[] = [];

    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);

      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'district-admin@example.test',
            role: 'ADMIN',
            tambon: '',
          }),
        );
      }
      if (url === '/api/personal/summary') {
        return Promise.resolve(
          jsonResponse({
            syncMeta: {
              recordsTotal: 4,
              activeCount: 4,
              inactiveCount: 0,
              detailSyncedCount: 3,
              detailPendingCount: 1,
              hospcodeCount: 2,
              lastListSyncAt: '23/12/2569 08:00:00',
              lastDetailSyncAt: '23/12/2569 08:30:00',
              lastStatus: '✅ ดึงรายละเอียดแล้ว 3/4 ราย',
              lastColo: 'BKK',
            },
            hospcodes: [
              {
                hospcode: 'GA0000588',
                unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
                count: 2,
              },
            ],
            unassignedHospcodeCount: 1,
            tambons: [
              { value: 'บ้านกลาง', count: 3 },
              { value: 'หัวเมือง', count: 1 },
            ],
            statuses: [{ value: 'ดำเนินการแล้ว', count: 4 }],
            elderlyGroups: [
              { value: 'กลุ่มติดเตียง', count: 1 },
              { value: 'กลุ่มติดบ้าน', count: 1 },
              { value: 'กลุ่มติดสังคม', count: 1 },
            ],
            oskStatuses: [{ value: 'เป็นสมาชิก', count: 2 }],
            headline: makeRegistrySummary().headline,
          }),
        );
      }
      if (url === '/api/personal/analytics') {
        return Promise.resolve(
          jsonResponse({
            totals: {
              activeTotal: 4,
              detailSyncedTotal: 3,
              detailPendingTotal: 1,
              detailCoveragePercent: 75,
              elderlySocial: 1,
              elderlyHome: 1,
              elderlyBedridden: 1,
              elderlyUnspecified: 0,
              oskMember: 2,
              oskNonMember: 1,
              withChronicDisease: 2,
              missingDoctor1: 1,
              missingDoctor2: 1,
              missingDoctor3: 1,
              missingAnyDoctor: 3,
            },
            diseases: [
              { code: 'dise7', label: 'โรคเบาหวาน', count: 2, percent: 66.7 },
              { code: 'dise8', label: 'โรคความดันโลหิตสูง', count: 1, percent: 33.3 },
              { code: 'dise_no', label: 'ไม่ทราบ / ไม่ระบุ', count: 1, percent: 33.3 },
            ],
            byUnit: [
              {
                key: 'GA0000588',
                label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
                hospcode: 'GA0000588',
                total: 2,
                elderlySocial: 0,
                elderlyHome: 1,
                elderlyBedridden: 1,
                oskMember: 1,
                withChronicDisease: 2,
                missingDoctor1: 1,
                missingDoctor2: 1,
                missingDoctor3: 0,
                missingAnyDoctor: 2,
              },
            ],
            byTambon: [
              {
                key: 'บ้านกลาง',
                label: 'บ้านกลาง',
                total: 2,
                elderlySocial: 0,
                elderlyHome: 1,
                elderlyBedridden: 1,
                oskMember: 1,
                withChronicDisease: 2,
                missingDoctor1: 1,
                missingDoctor2: 1,
                missingDoctor3: 0,
                missingAnyDoctor: 2,
              },
              {
                key: 'หัวเมือง',
                label: 'หัวเมือง',
                total: 1,
                elderlySocial: 1,
                elderlyHome: 0,
                elderlyBedridden: 0,
                oskMember: 1,
                withChronicDisease: 0,
                missingDoctor1: 0,
                missingDoctor2: 0,
                missingDoctor3: 1,
                missingAnyDoctor: 1,
              },
            ],
          }),
        );
      }
      if (url.startsWith('/api/personal')) {
        return Promise.resolve(
          jsonResponse({
            records: [],
            total: 0,
            page: 1,
            pages: 0,
            pageSize: 50,
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    renderAtPath('/personal?tab=list');

    // The list opens without the figures of the other tabs
    expect(await screen.findByRole('tab', { name: /ทะเบียนรายชื่อ/ })).toBeInTheDocument();
    expect(await screen.findByLabelText('กรองตามช่องว่าง 3 หมอ')).toBeInTheDocument();
    expect(requestedUrls).not.toContain('/api/personal/analytics');
    expect(requestedUrls).not.toContain('/api/personal/vulnerable');
    expect(requestedUrls).not.toContain('/api/personal/population');

    await user.click(screen.getByRole('tab', { name: /3 หมอและกลุ่มโรค/ }));
    // Coverage banner rendered when detailPendingTotal > 0
    expect(
      await screen.findByText(/วิเคราะห์จากประชากรที่ดึงรายละเอียดแล้ว/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(requestedUrls).toContain('/api/personal/analytics');

    // Drill down from "ขาดหมอคนที่ 1 (อสม.)" card -> switches back to the list
    await user.click(screen.getByRole('button', { name: /ขาดหมอคนที่ 1/ }));
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('doctorGap=missing_doctor1'))).toBe(true);
    });
    expect(screen.getByLabelText('กรองตามช่องว่าง 3 หมอ')).toHaveValue('missing_doctor1');
  });

  describe('URL state (ADR-0014)', () => {
    const listUrls: string[] = [];

    beforeEach(() => {
      listUrls.length = 0;
      fetchMock.mockImplementation((input) => {
        const url = decodeURIComponent(String(input)).replaceAll('+', ' ');
        if (url.startsWith('/api/auth/me')) {
          return Promise.resolve(
            jsonResponse({
              authorized: true,
              email: 'district-admin@example.test',
              role: 'ADMIN',
              tambon: '',
            }),
          );
        }
        if (url === '/api/personal/summary') {
          return Promise.resolve(
            jsonResponse(
              makeRegistrySummary({
                hospcodes: [],
                tambons: [{ value: 'บ้านกลาง', count: 2 }],
              }),
            ),
          );
        }
        if (url === '/api/personal/vulnerable') {
          return Promise.resolve(jsonResponse(makeVulnerable()));
        }
        if (url === '/api/personal/population') {
          return Promise.resolve(jsonResponse(makePopulation()));
        }
        if (url === '/api/personal/doctors') {
          return Promise.resolve(jsonResponse(makeDoctors()));
        }
        if (url.startsWith('/api/personal/volunteers')) {
          return Promise.resolve(jsonResponse(makeVolunteers([makeVolunteer()])));
        }
        if (url === '/api/personal/analytics') {
          return Promise.resolve(
            jsonResponse({
              totals: {
                activeTotal: 1,
                detailSyncedTotal: 1,
                detailPendingTotal: 0,
                detailCoveragePercent: 100,
                elderlySocial: 0,
                elderlyHome: 0,
                elderlyBedridden: 0,
                elderlyUnspecified: 1,
                oskMember: 0,
                oskNonMember: 1,
                withChronicDisease: 0,
                missingDoctor1: 1,
                missingDoctor2: 0,
                missingDoctor3: 0,
                missingAnyDoctor: 1,
              },
              diseases: [],
              byUnit: [],
              byTambon: [],
            }),
          );
        }
        if (url.startsWith('/api/personal')) {
          listUrls.push(url);
          return Promise.resolve(
            jsonResponse({ records: [], total: 0, page: 1, pages: 0, pageSize: 50 }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      });
    });

    function renderPersonal(initialEntry: string) {
      const { router } = renderAtPath(initialEntry);
      const visited: string[] = [];
      router.subscribe((state) => {
        visited.push(decodeURIComponent(state.location.search));
      });
      return { router, visited, search: () => decodeURIComponent(router.state.location.search) };
    }

    /** For waits that also load a page's or tab's code, which is slow on a busy machine. */
    const LAZY_LOAD = { timeout: 15_000 };
    const filtersLoaded = () => screen.findByRole('option', { name: /ต\.บ้านกลาง/ }, LAZY_LOAD);

    it('searches without ever putting the text in the page URL', async () => {
      const user = userEvent.setup();
      const { visited, search } = renderPersonal('/personal?tambon=บ้านกลาง&page=3');

      await user.type(await screen.findByLabelText('ค้นหาข้อมูลประชากร'), '1234567890123');
      await user.click(screen.getByRole('button', { name: 'ค้นหา' }));

      await waitFor(() =>
        expect(listUrls.some((u) => u.includes('search=1234567890123'))).toBe(true),
      );
      // A new search starts from the first page and keeps the other filters
      await waitFor(() => expect(search()).toBe('?tambon=บ้านกลาง&tab=list'));

      await user.selectOptions(screen.getByLabelText('กรองตามสถานะการดึงรายละเอียด'), 'synced');
      await waitFor(() => expect(search()).toBe('?tambon=บ้านกลาง&tab=list&detailState=synced'));
      expect(listUrls.at(-1)).toContain('search=1234567890123');

      await user.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
      await waitFor(() => expect(search()).toBe('?tab=list'));
      await waitFor(() => expect(listUrls.at(-1)).not.toContain('search='));
      expect(screen.getByLabelText('ค้นหาข้อมูลประชากร')).toHaveValue('');
      expect(visited.join()).not.toMatch(/search|1234567890123/);
    });

    it('names a unit code of an old link that no service unit has', async () => {
      renderPersonal('/personal?hospcode=GA9999999');

      await filtersLoaded();
      expect(screen.getByLabelText('กรองตามสังกัดหน่วยบริการ')).toHaveDisplayValue('รหัส GA9999999');
      expect(listUrls.at(-1)).toContain('hospcode=GA9999999');
    });

    it('opens กลุ่มเปราะบาง first, and a list with exactly the people of a figure', async () => {
      const user = userEvent.setup();
      const { router, search } = renderPersonal('/personal');

      await user.click(
        await screen.findByRole('button', { name: /ยังมีหมอไม่ครบ 3\sคน 40\sคน/ }, LAZY_LOAD),
      );
      expect(new URLSearchParams(router.state.location.search)).toEqual(
        new URLSearchParams({
          elderlyGroup: 'homebound_or_bedridden',
          doctorGap: 'missing_any',
          detailState: 'synced',
          tab: 'list',
        }),
      );
      expect(screen.getByRole('tab', { name: /ทะเบียนรายชื่อ/ })).toHaveFocus();
      await waitFor(() => expect(listUrls.at(-1)).toContain('doctorGap=missing_any'));
      expect(listUrls.at(-1)).toContain('elderlyGroup=homebound_or_bedridden');
      expect(await screen.findByText(/ไม่พบผู้ที่ติดบ้านหรือติดเตียง/)).toBeInTheDocument();

      await act(() => router.navigate(-1));
      expect(search()).toBe('');
      expect(await screen.findByRole('tab', { name: /กลุ่มเปราะบาง/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    it('opens the older people without a group from ประชากรในทะเบียน', async () => {
      const user = userEvent.setup();
      const { router, search } = renderPersonal('/personal');

      await user.click(await screen.findByRole('tab', { name: /ประชากรในทะเบียน/ }, LAZY_LOAD));
      await waitFor(() => expect(search()).toBe('?tab=population'));
      await user.click(await screen.findByRole('button', { name: /ยังไม่ได้จัดกลุ่ม 60\sคน/ }));
      expect(new URLSearchParams(router.state.location.search)).toEqual(
        new URLSearchParams({
          elderlyGroup: 'aged60_without_group',
          detailState: 'synced',
          tab: 'list',
        }),
      );
      await waitFor(() => expect(listUrls.at(-1)).toContain('elderlyGroup=aged60_without_group'));

      await act(() => router.navigate(-1));
      expect(search()).toBe('?tab=population');
    });

    it('opens the people of an อสม. without their name in the URL, and comes back to the list', async () => {
      const user = userEvent.setup();
      const { router, visited, search } = renderPersonal('/personal?tab=doctors');

      await user.click(await screen.findByRole('button', { name: 'ระบุตัว อสม.' }, LAZY_LOAD));
      await waitFor(() => expect(search()).toBe('?tab=doctors&show=list'));
      await user.click(await screen.findByRole('button', { name: /ประชากรที่ นางดาว ตัวอย่าง/ }));
      const { key } = makeVolunteer();
      await waitFor(() => expect(listUrls.at(-1)).toContain(`volunteer=${key}`));
      expect(new URLSearchParams(router.state.location.search)).toEqual(
        new URLSearchParams({ volunteer: key, detailState: 'synced', tab: 'list' }),
      );
      expect(visited.join()).not.toContain('ดาว');

      await act(() => router.navigate(-1));
      expect(search()).toBe('?tab=doctors&show=list');
      expect(await screen.findByText('นางดาว ตัวอย่าง')).toBeInTheDocument();
    });

    it('searches the whole registry from another tab', async () => {
      const user = userEvent.setup();
      const { search } = renderPersonal('/personal?tab=vulnerable&tambon=บ้านกลาง');

      await user.type(await screen.findByLabelText('ค้นหาข้อมูลประชากร'), 'สมมุติ{Enter}');
      await waitFor(() => expect(search()).toBe('?tab=list'));
      await waitFor(() => expect(listUrls.at(-1)).toContain('search=สมมุติ'));
      expect(listUrls.at(-1)).not.toContain('tambon');
    });

    it('says why a list cannot be shown', async () => {
      const answer = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation((input, init) =>
        String(input).startsWith('/api/personal?')
          ? Promise.resolve(jsonResponse({ error: 'ตัวกรองไม่ถูกต้อง' }, 400))
          : answer(input, init),
      );
      renderPersonal('/personal?ageBand=wrong');
      const alert = await screen.findByRole('alert', {}, LAZY_LOAD);
      expect(alert).toHaveTextContent(/ลิงก์นี้มีตัวกรองที่ระบบไม่รู้จัก.*ลองใหม่/);
      expect(screen.queryByText(/ไม่พบผู้ที่/)).not.toBeInTheDocument();
    });

    it('shows how the registry loads, fails and waits for its details', async () => {
      const answer = fetchMock.getMockImplementation()!;
      const summary = makeRegistrySummary();
      const { activeCount } = summary.syncMeta;
      let fail: (() => void) | undefined;
      let attempts = 0;
      fetchMock.mockImplementation((input, init) => {
        if (String(input) !== '/api/personal/summary') return answer(input, init);
        attempts += 1;
        if (attempts > 1) {
          const syncMeta = { ...summary.syncMeta, detailSyncedCount: activeCount / 2 };
          return Promise.resolve(jsonResponse({ ...summary, syncMeta }));
        }
        return new Promise((resolve) => {
          fail = () => resolve(jsonResponse({ error: 'x' }, 500));
        });
      });
      const user = userEvent.setup();
      renderPersonal('/personal');

      const header = within(
        await screen.findByRole('region', { name: 'ภาพรวมของทะเบียน' }, LAZY_LOAD),
      );
      expect(header.getByRole('status')).toHaveTextContent('กำลังโหลดภาพรวมของทะเบียน');
      act(() => fail?.());
      expect(await header.findByRole('alert')).toHaveTextContent('โหลดภาพรวมของทะเบียนไม่สำเร็จ');
      await user.click(header.getByRole('button', { name: 'ลองใหม่' }));
      expect(await header.findByText(/ดึงรายละเอียดแล้ว 2,500 จาก 5,000 คน/)).toBeInTheDocument();
    });

    it('removes `search` from an old link without applying it', async () => {
      const { search } = renderPersonal('/personal?search=นางทดสอบ&tambon=บ้านกลาง');

      expect(await screen.findByLabelText('ค้นหาข้อมูลประชากร')).toHaveValue('');
      await waitFor(() => expect(search()).toBe('?tambon=บ้านกลาง'));
      await waitFor(() => expect(listUrls.length).toBeGreaterThan(0));
      expect(listUrls.join()).not.toContain('นางทดสอบ');
    });

    it('pushes tab changes and drill-downs, and replaces filter changes', async () => {
      const user = userEvent.setup();
      const { router, search } = renderPersonal('/personal?tab=list');

      await filtersLoaded();
      await user.selectOptions(screen.getByLabelText('กรองตามตำบล'), 'บ้านกลาง');
      await waitFor(() => expect(search()).toBe('?tab=list&tambon=บ้านกลาง'));
      await user.click(screen.getByRole('tab', { name: /3 หมอและกลุ่มโรค/ }));
      await waitFor(() => expect(search()).toBe('?tab=analytics&tambon=บ้านกลาง'));
      await user.click(await screen.findByRole('button', { name: /ขาดหมอคนที่ 1/ }, LAZY_LOAD));
      await waitFor(() => expect(search()).toBe('?doctorGap=missing_doctor1&tab=list'));

      await act(() => router.navigate(-1));
      expect(search()).toBe('?tab=analytics&tambon=บ้านกลาง');
      await act(() => router.navigate(-1));
      expect(search()).toBe('?tab=list&tambon=บ้านกลาง');
      expect(screen.getByLabelText('กรองตามตำบล')).toHaveValue('บ้านกลาง');
    }, 30_000);

    describe('when the next action arrives before the page has re-rendered (#59)', () => {
      const analyticsTab = () => screen.getByRole('tab', { name: /3 หมอและกลุ่มโรค/ });
      const tambonSelect = () => screen.getByLabelText('กรองตามตำบล');
      const detailSelect = () => screen.getByLabelText('กรองตามสถานะการดึงรายละเอียด');

      it('keeps the filter when a tab is clicked', async () => {
        const { search } = renderPersonal('/personal?tab=list');
        await filtersLoaded();

        await withUnflushedEvents(async () => {
          sendSelectChange(tambonSelect(), 'บ้านกลาง');
          await settleBeforeRender(() => search() === '?tab=list&tambon=บ้านกลาง');
          sendMouseDown(analyticsTab());
          await waitFor(() => expect(analyticsTab()).toHaveAttribute('aria-selected', 'true'));
        });

        expect(search()).toBe('?tab=analytics&tambon=บ้านกลาง');
      });

      it('keeps the first filter when a second one is changed', async () => {
        const { search } = renderPersonal('/personal?tab=list');
        await filtersLoaded();

        await withUnflushedEvents(async () => {
          sendSelectChange(tambonSelect(), 'บ้านกลาง');
          await settleBeforeRender(() => search() === '?tab=list&tambon=บ้านกลาง');
          sendSelectChange(detailSelect(), 'synced');
          await waitFor(() => expect(detailSelect()).toHaveValue('synced'));
        });

        expect(search()).toBe('?tab=list&tambon=บ้านกลาง&detailState=synced');
        expect(tambonSelect()).toHaveValue('บ้านกลาง');
      });

      it('starts the filtered list at page 1 when next page is clicked on the old list', async () => {
        const answer = fetchMock.getMockImplementation()!;
        fetchMock.mockImplementation((input, init) =>
          String(input).startsWith('/api/personal?')
            ? Promise.resolve(
                jsonResponse({ records: [], total: 200, page: 3, pages: 4, pageSize: 50 }),
              )
            : answer(input, init),
        );
        const { search } = renderPersonal('/personal?page=3');
        await filtersLoaded();
        const nextPage = (await screen.findAllByRole('button', { name: 'หน้าถัดไป' }))[0]!;

        await withUnflushedEvents(async () => {
          sendSelectChange(tambonSelect(), 'บ้านกลาง');
          await settleBeforeRender(() => search() === '?tambon=บ้านกลาง&tab=list');
          nextPage.click();
          await waitFor(() => expect(tambonSelect()).toHaveValue('บ้านกลาง'));
        });

        expect(search()).toBe('?tambon=บ้านกลาง&tab=list');
      });

      it('does not bring back a change that Back has already undone', async () => {
        const { router, search } = renderPersonal('/personal?tab=list');
        await filtersLoaded();

        await withUnflushedEvents(async () => {
          sendMouseDown(analyticsTab());
          await settleBeforeRender(() => search() === '?tab=analytics');
          void router.navigate(-1);
          await settleBeforeRender(() => search() === '?tab=list');
          // Long enough for React to render, so nothing is pending any more
          await new Promise((resolve) => setTimeout(resolve, 50));
          sendSelectChange(tambonSelect(), 'บ้านกลาง');
          await waitFor(() => expect(tambonSelect()).toHaveValue('บ้านกลาง'));
        });

        expect(search()).toBe('?tab=list&tambon=บ้านกลาง');
      });
    });

    it('checks the role when the page is opened, but not when a filter changes after idling', async () => {
      const answerAs = fetchMock.getMockImplementation()!;
      let role = 'ADMIN';
      let authChecks = 0;
      fetchMock.mockImplementation((input, init) => {
        if (!String(input).startsWith('/api/auth/me')) return answerAs(input, init);
        authChecks += 1;
        return Promise.resolve(
          jsonResponse({ authorized: true, email: 'officer@example.test', role, tambon: '' }),
        );
      });
      const user = userEvent.setup();
      const { router, search } = renderPersonal('/personal?tab=list');
      await filtersLoaded();
      expect(authChecks).toBe(1);

      const sixMinutesLater = Date.now() + 6 * 60 * 1000;
      vi.spyOn(Date, 'now').mockImplementation(() => sixMinutesLater);
      await user.selectOptions(screen.getByLabelText('กรองตามตำบล'), 'บ้านกลาง');
      await waitFor(() => expect(search()).toBe('?tab=list&tambon=บ้านกลาง'));
      expect(authChecks).toBe(1);

      role = 'STAFF';
      await act(() => router.navigate('/no-such-page'));
      await act(() => router.navigate('/personal'));
      expect(router.state.location.pathname).toBe('/');
    });
  });
});
