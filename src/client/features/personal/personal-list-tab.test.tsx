import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadWorkbook } from '@/lib/excel';
import { createAppRoutes } from '@/router';
import type { PersonalListResponse, PersonalTotalsResponse } from '@/types/api';
import { makePeople, makePerson, makeRegistrySummary } from './test-fixtures';

vi.mock('@/lib/excel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/excel')>()),
  downloadWorkbook: vi.fn(),
}));

const LAZY_LOAD = { timeout: 15_000 };
const NAME = 'นางทดสอบ สมมุติ';

const totals: PersonalTotalsResponse = {
  total: 12,
  hospcodes: [{ hospcode: 'GA1', unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง', count: 11 }],
  unassignedHospcodeCount: 1,
  villages: [
    { tambon: 'บ้านกลาง', villageNo: 1, villageName: 'บ้านตัวอย่าง', unitKey: 'GA1', count: 11 },
    { tambon: 'บ้านกลาง', villageNo: 0, villageName: '', unitKey: '', count: 1 },
  ],
};

describe('ทะเบียนรายชื่อ', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const urls: string[] = [];
  let answer: (url: URL) => PersonalListResponse;

  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  beforeEach(() => {
    urls.length = 0;
    answer = () => makePeople([makePerson()], { total: 120, pages: 3 });
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(downloadWorkbook).mockReset().mockResolvedValue();
    fetchMock.mockImplementation((input) => {
      const url = new URL(String(input), 'http://localhost');
      const path = decodeURIComponent(url.pathname + url.search).replaceAll('+', ' ');
      if (url.pathname === '/api/auth/me') {
        return json({ authorized: true, email: 'a@example.test', role: 'ADMIN', tambon: '' });
      }
      if (url.pathname === '/api/personal/summary') {
        return json(
          makeRegistrySummary({
            tambons: [
              { value: 'บ้านกลาง', count: 4000 },
              { value: 'หัวเมือง', count: 1000 },
            ],
            oskStatuses: [
              { value: 'ไม่เป็นสมาชิก', count: 9 },
              { value: 'เป็นสมาชิก', count: 1 },
            ],
          }),
        );
      }
      urls.push(path);
      if (url.pathname === '/api/personal/totals') return json(totals);
      if (url.pathname === '/api/personal') return json(answer(url));
      if (url.pathname === '/api/personal/900001') {
        return json({
          ...makePerson(),
          hospcode: '',
          unitFromVillage: true,
          cid: '1234567890123',
          birthDay: '14',
          birthMonth: '04',
          birthYearBe: '2506',
          telephone: '0812345678',
          address: '10/1',
          moo: '04',
          soi: '',
          road: '',
          amphoe: 'สอง',
          changwat: 'แพร่',
          listStatus: '',
          doctor1Tel: '',
          doctor1Cid: '',
          doctor2Name: '',
          doctor2Tel: '',
          doctor3Name: '',
          doctor3Tel: '',
          oskStatus: '',
          diseases: [],
          listSyncedAt: '',
          detailSyncedAt: '2026-12-21T09:05:00.000Z',
        });
      }
      return json({}, 404);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  async function open(query = '') {
    const queryClient = new QueryClient({
      // As the app has it
      defaultOptions: { queries: { retry: 1, retryDelay: 1, refetchOnWindowFocus: true } },
    });
    const router = createMemoryRouter(createAppRoutes(queryClient), {
      initialEntries: [`/personal?tab=list${query}`],
    });
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole('option', { name: 'รพ.สต.บ้านหนึ่ง' }, LAZY_LOAD);
    return {
      user: userEvent.setup(),
      search: () => decodeURIComponent(router.state.location.search).replaceAll('+', ' '),
    };
  }

  const choice = (name: string) => screen.getByRole('combobox', { name });
  const hiddenChoice = (name: string) => screen.getByRole('combobox', { name, hidden: true });

  it('shows who somebody is, where they live and who looks after them', async () => {
    answer = () =>
      makePeople([
        makePerson({ unitFromVillage: true, missingDoctors: [2] }),
        makePerson({ personalId: '900002', firstName: 'ย้าย', isActive: false }),
      ]);
    await open();

    const buttons = await screen.findAllByRole('button', { name: /ดูรายละเอียด/ });
    const [first, second] = buttons.map((button) => button.closest('tr, li'));
    expect(first).toHaveTextContent(NAME);
    expect(first).toHaveTextContent('1-2345-6789X-XX-X');
    expect(first).toHaveTextContent(/หญิง 63\s*ปี/);
    expect(first).toHaveTextContent('หมู่ที่ 1 บ้านตัวอย่าง ต.บ้านกลาง');
    expect(first).toHaveTextContent('รพ.สต.บ้านหนึ่ง (จัดตามหมู่บ้าน)');
    expect(first).toHaveTextContent('ติดสังคม');
    expect(first).toHaveTextContent(/ยังไม่มีหมอคน\u2060ที่\s2/);
    expect(first).toHaveTextContent('นายอสม ตัวอย่าง');
    expect(second).toHaveTextContent(/ไม่พบในระบบ 3\s*หมอแล้ว/);
    expect(second).not.toHaveTextContent('จัดตามหมู่บ้าน');
  });

  it('offers the villages of the chosen unit, and drops the village with the unit', async () => {
    const { user, search } = await open('&page=2');
    expect(choice('หมู่บ้าน')).toBeDisabled();

    await user.selectOptions(choice('หน่วยบริการ'), 'GA1');
    // A new filter starts from the first page
    await waitFor(() => expect(search()).toBe('?tab=list&hospcode=GA1'));
    expect(
      within(choice('หมู่บ้าน'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['ทุกหมู่บ้าน', 'หมู่ที่ 1 บ้านตัวอย่าง', 'หมู่ที่ 2 บ้านสอง']);

    await user.selectOptions(choice('หมู่บ้าน'), 'บ้านกลาง|2');
    await waitFor(() => expect(urls.at(-1)).toContain('village=บ้านกลาง|2'));
    await user.selectOptions(choice('ตำบล'), 'หัวเมือง');
    await waitFor(() => expect(search()).toBe('?tab=list&hospcode=GA1&tambon=หัวเมือง'));
    await user.selectOptions(choice('ตำบล'), '');
    await user.selectOptions(choice('หมู่บ้าน'), 'บ้านกลาง|1');
    await user.selectOptions(choice('หน่วยบริการ'), '');
    await waitFor(() => expect(search()).toBe('?tab=list'));
  });

  it('names the village of a link without a unit, which can be removed', async () => {
    const { user, search } = await open('&village=บ้านกลาง|2');
    expect(choice('หมู่บ้าน')).toHaveDisplayValue('หมู่ที่ 2 บ้านสอง ต.บ้านกลาง');
    await user.selectOptions(choice('หมู่บ้าน'), '');
    await waitFor(() => expect(search()).toBe('?tab=list'));
    expect(choice('หมู่บ้าน')).toBeDisabled();
    expect(choice('หน่วยบริการ')).toHaveFocus();
  });

  it('names several filters in one sentence, also a hidden one, and clears them all', async () => {
    const { user, search } = await open(
      '&elderlyGroup=homebound_or_bedridden&disease=โรคเบาหวาน&detailState=synced',
    );
    expect(await screen.findByText(/^พบ 120\s*คนที่ติดบ้านหรือติดเตียง/)).toHaveTextContent(
      /มีบันทึกโรคเบา\u2060หวาน และดึงรายละเอียดแล้ว$/,
    );
    expect(screen.getByText(/^ตัวกรองเพิ่มเติม/)).toHaveTextContent('ตัวกรองเพิ่มเติม (ใช้อยู่ 2 ข้อ)');

    await user.click(screen.getByRole('checkbox', { name: 'อยู่คนเดียวตามทะเบียน' }));
    await user.click(screen.getByRole('checkbox', { name: 'เป็นสมาชิก อสค.' }));
    await waitFor(() => expect(urls.at(-1)).toMatch(/oskStatus=เป็นสมาชิก.*livingAlone=1/));

    const box = within(screen.getByRole('search', { name: 'ค้นหาในรายชื่อ' })).getByRole('searchbox');
    await user.type(box, 'ยังไม่ได้ค้นหา');
    await user.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }));
    expect(box).toHaveValue('');
    await waitFor(() => expect(search()).toBe('?tab=list'));
    expect(choice('หน่วยบริการ')).toHaveFocus();
    expect(await screen.findByText(/^รายชื่อทั้งหมด 120\s*คน/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ล้างตัวกรอง' })).not.toBeInTheDocument();
    expect(screen.getByText(/^ตัวกรองเพิ่มเติม/)).toHaveTextContent(/^ตัวกรองเพิ่มเติม$/);
  });

  it('keeps every filter of the page before it', async () => {
    const { user } = await open('&oskStatus=ไม่เป็นสมาชิก&activeState=inactive&status=x');
    expect(hiddenChoice('สถานะ อสค.')).toHaveValue('ไม่เป็นสมาชิก');
    expect(screen.getByRole('checkbox', { name: 'เป็นสมาชิก อสค.' })).not.toBeChecked();
    expect(hiddenChoice('การพบในระบบ 3 หมอ')).toHaveValue('inactive');
    // A value that nobody has now still shows
    expect(hiddenChoice('สถานะในระบบ 3 หมอ')).toHaveDisplayValue('x');
    await user.selectOptions(hiddenChoice('โรคประจำตัวที่บันทึกไว้'), 'โรคเบาหวาน');
    await waitFor(() => expect(urls.at(-1)).toContain('disease=โรคเบาหวาน'));
  });

  it('can let go of an อสม. that a figure has chosen', async () => {
    const { user, search } = await open(`&volunteer=${'a'.repeat(32)}`);
    await user.click(screen.getByText(/^ตัวกรองเพิ่มเติม/));
    await user.click(screen.getByRole('checkbox', { name: 'อยู่ในความดูแลของ อสม. คนที่เลือก' }));
    await waitFor(() => expect(search()).toBe('?tab=list'));
    expect(screen.getByText(/^ตัวกรองเพิ่มเติม/)).toHaveFocus();
  });

  it('searches from the list without the text in the URL', async () => {
    const { user, search } = await open('&hospcode=GA1&page=3');
    const box = within(screen.getByRole('search', { name: 'ค้นหาในรายชื่อ' }));
    await user.type(box.getByRole('searchbox'), 'สมมุติ');
    expect(urls.join()).not.toContain('search=');
    await user.click(box.getByRole('button', { name: 'ค้นหา' }));
    await waitFor(() => expect(urls.at(-1)).toContain('search=สมมุติ'));
    expect(urls.at(-1)).toContain('page=1');
    expect(search()).toBe('?tab=list&hospcode=GA1');
    // One search on the page, whichever box it came from
    expect(screen.getByLabelText('ค้นหาข้อมูลประชากร')).toHaveValue('สมมุติ');
  });

  it('says what homeWithoutOsk means when it is the only filter', async () => {
    await open('&homeWithoutOsk=1');
    expect(
      await screen.findByText(/^พบ 120\s*คนที่อยู่ในบ้านที่มีผู้ติดบ้านหรือติดเตียงแต่ไม่มีบันทึก/),
    ).toBeInTheDocument();
  });

  it('marks somebody whose details wait to be fetched again', async () => {
    answer = () => makePeople([makePerson({ detailSynced: false })]);
    await open();
    const button = await screen.findByRole('button', { name: `ดูรายละเอียด ของ ${NAME}` });
    expect(button.closest('tr, li')).toHaveTextContent('รอดึงรายละเอียด');
  });

  it('keeps the focus on the page when a failed list loads again', async () => {
    answer = () => {
      throw new Error('ใช้งานไม่ได้ชั่วคราว');
    };
    const { user } = await open();
    const retry = await screen.findByRole('button', { name: 'ลองใหม่' });
    answer = () => makePeople([makePerson()], { total: 120, pages: 3 });
    await user.click(retry);
    expect(await screen.findByText(/^รายชื่อทั้งหมด 120\s*คน/)).toHaveFocus();
  });

  it('says what to do when nobody fits', async () => {
    answer = () => makePeople([]);
    await open('&tambon=หัวเมือง');
    expect(await screen.findByText('ไม่พบผู้ที่อยู่ใน ต.หัวเมือง')).toBeInTheDocument();
    expect(screen.getByText('โปรดเลิกใช้ตัวกรองบางข้อ หรือตรวจสอบคำค้น')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ดาวน์โหลดสรุปยอด/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('downloads totals of the current filters without a name or an ID', async () => {
    const { user } = await open('&hospcode=GA1');
    const box = within(screen.getByRole('search', { name: 'ค้นหาในรายชื่อ' }));
    await user.type(box.getByRole('searchbox'), '1234567890123{Enter}');
    await waitFor(() => expect(urls.at(-1)).toContain('search='));
    await screen.findByText(/ตรงกับคำค้น/);
    await user.click(screen.getByRole('button', { name: 'ดาวน์โหลดสรุปยอดเป็น Excel' }));
    await waitFor(() => expect(downloadWorkbook).toHaveBeenCalledTimes(1));

    expect(urls.at(-1)).toMatch(/^\/api\/personal\/totals\?.*hospcode=GA1.*search=1234567890123/);
    const [sheets, file] = vi.mocked(downloadWorkbook).mock.calls[0]!;
    expect(file).toMatch(/^personal_list_summary_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(sheets.map((sheet) => sheet.name)).toEqual(['รายหน่วยบริการ', 'รายหมู่บ้าน', 'เงื่อนไข']);
    expect(sheets[0]!.records.at(-1)).toEqual({
      ลำดับ: 2,
      รหัสหน่วยบริการ: '-',
      หน่วยบริการ: 'ยังระบุหน่วยบริการไม่ได้',
      'ประชากรในทะเบียน (คน)': 1,
    });
    expect(sheets[1]!.records[0]).toMatchObject({ หมู่ที่: 1, หน่วยบริการ: 'รพ.สต.บ้านหนึ่ง' });
    expect(JSON.stringify(sheets)).not.toMatch(/1234567890123|1-2345|ทดสอบ|0812345678/);
    expect(JSON.stringify(sheets)).toContain('ไฟล์นี้ไม่บันทึกคำค้น');
  });

  it('asks for a detail once each time it opens, also after coming back to the window', async () => {
    const { user } = await open();
    const button = await screen.findByRole('button', { name: `ดูรายละเอียด ของ ${NAME}` });
    await user.click(button);
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('1234567890123')).toBeInTheDocument();
    expect(dialog.getByText('63 ปี')).toBeInTheDocument();
    expect(dialog.getByText('รพ.สต.บ้านหนึ่ง (GA1)')).toBeInTheDocument();
    expect(dialog.getByText('จัดตามหมู่บ้าน เพราะทะเบียนไม่มีรหัสหน่วยบริการ')).toBeInTheDocument();
    expect(dialog.getByText(/หมู่ที่ 4 ต\.บ้านกลาง/)).toBeInTheDocument();

    const requests = () => urls.filter((url) => url === '/api/personal/900001').length;
    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(requests()).toBe(1);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await user.click(button);
    await waitFor(() => expect(requests()).toBe(2));
  });

  it('does not ask for a detail again by itself after a failure', async () => {
    const fallback = fetchMock.getMockImplementation()!;
    let requests = 0;
    fetchMock.mockImplementation((input, init) => {
      if (!String(input).includes('/api/personal/900001')) return fallback(input, init);
      requests += 1;
      return json({ error: { code: 'INTERNAL_ERROR', message: 'ใช้งานไม่ได้ชั่วคราว' } }, 500);
    });
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: `ดูรายละเอียด ของ ${NAME}` }));
    expect(await screen.findByText(/ใช้งานไม่ได้ชั่วคราว/)).toBeInTheDocument();
    expect(requests).toBe(1);
  });
});
