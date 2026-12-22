import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  });

  afterEach(() => {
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
            unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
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
                unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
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
    renderAtPath('/personal');

    expect(await screen.findByRole('heading', { name: /ทะเบียนประชากร 3หมอ/ })).toBeInTheDocument();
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
    // ADMIN sees ข้อมูลประชากร link on Dashboard, does NOT see PDPA badge or Sync Console
    expect(await screen.findByRole('link', { name: /ข้อมูลประชากร/ })).toBeInTheDocument();
    expect(screen.queryByText(/^PDPA$/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Sync Console/ })).not.toBeInTheDocument();
  });
});
