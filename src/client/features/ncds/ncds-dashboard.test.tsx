import { cloneElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { NcdsDashboard } from './ncds-dashboard';
import { makeCare, makeCitizens, makeVolunteer } from './test-fixtures';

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

const LAST_YEAR = {
  budgetYear: '2570',
  lastYear: {
    budgetYear: '2569',
    total: 4,
    itemsDone: [4, 4, 3, 3, 2, 2],
    citizens: makeCitizens({ 10: 3, 12: 1 }),
    complete: 2,
    completeStillListed: 2,
    completeNotStarted: 1,
  },
};

function renderNcds(props: Partial<Parameters<typeof NcdsDashboard>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NcdsDashboard tambons={[]} budgetYear="2570" {...props} />
    </QueryClientProvider>,
  );
}

const plain = (text: string | null) => (text ?? '').replaceAll('\u00a0', '');

describe('NcdsDashboard (#87, #88, #89, #90)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T05:00:00Z'), toFake: ['Date'] });
    vi.spyOn(api, 'getMe').mockResolvedValue({ authorized: false } as never);
    vi.spyOn(api, 'getNcdsLastYear').mockResolvedValue(LAST_YEAR);
    vi.spyOn(api, 'getNcdsJson').mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 4,
      records: [
        makeVolunteer('000000', { 'ชื่อ-นามสกุล': 'หนึ่ง ตัวอย่าง' }),
        makeVolunteer('010000', { 'ชื่อ-นามสกุล': 'สอง ตัวอย่าง' }),
        makeVolunteer('110000', { 'ชื่อ-นามสกุล': 'สาม ตัวอย่าง' }),
        makeVolunteer('000000', {
          'ชื่อ-นามสกุล': 'สี่ ตัวอย่าง',
          unit_code: '90002',
          ตำบล: 'บ้านหนุน',
          สังกัดหน่วยบริการ: 'รพ.สต.ตัวอย่างสอง',
        }),
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens with the day, the computed headline, the units, the data date and last year', async () => {
    renderNcds();
    const heading = await screen.findByRole('heading', { name: /ปีงบประมาณ 2570 ผ่านไปแล้ว 85/ });
    expect(plain(heading.textContent)).toContain(
      'อสม. 2 คน จาก 4 คน ยังไม่ได้เริ่มงานรายการใดเลย และอีก 1 คนคัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง',
    );
    expect(screen.getByText(/24 ธ\.ค\. 2569 เวลา 08\.04 น\. จากหน่วยบริการ 2 แห่ง/)).toBeVisible();
    expect(await screen.findByText(/มี 1 คนที่ปีนี้ยังไม่ได้เริ่มงาน/)).toBeVisible();
  });

  it('gives the stages in figures, and shows no volunteer by name (#87, #89)', async () => {
    renderNcds();
    const table = await screen.findByRole('table', { name: 'อสม. 4 คน จำแนกตามขั้นของงาน' });
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      'ยังไม่ได้เริ่มงานรายการใดเลย250.0',
      'คัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง125.0',
      'คัดกรองตนเองแล้ว แต่ยังไม่ได้คัดกรองประชาชน00.0',
      'คัดกรองทั้งตนเองและประชาชนแล้ว แต่ยังไม่ได้ให้คำแนะนำ125.0',
      'ทำ 3 รายการแรกแล้ว แต่ยังทำไม่ครบทั้ง 6 รายการ00.0',
      'ทำครบทั้ง 6 รายการแล้ว00.0',
    ]);
    expect(document.body).not.toHaveTextContent(/(หนึ่ง|สอง|สาม|สี่) ตัวอย่าง/);
    expect(document.body).not.toHaveTextContent('ควรทำต่อ');
    expect(screen.queryByRole('button', { name: /Excel/ })).not.toBeInTheDocument();
  });

  it('describes every item of the pace chart in words', async () => {
    renderNcds();
    const chart = await screen.findByRole('img', { name: /สัดส่วน อสม\. ที่ทำแต่ละรายการแล้ว/ });
    await waitFor(() =>
      expect(chart).toHaveAccessibleName(
        expect.stringContaining('คัดกรองประชาชน ร้อยละ 50.0 สิ้นปีงบประมาณ 2569 ทำได้ร้อยละ 100.0'),
      ),
    );
    expect(chart).toHaveAccessibleName(expect.stringContaining('ร่วมรณรงค์ ร้อยละ 0.0'));
  });

  it('counts only the area on view and asks for last year of the same area', async () => {
    renderNcds({ units: ['90002'], tambons: ['บ้านหนุน'] });
    expect(
      await screen.findByRole('heading', { name: /อสม\. 1 คนยังไม่ได้เริ่มงานรายการใดเลย/ }),
    ).toBeVisible();
    await waitFor(() =>
      expect(api.getNcdsLastYear).toHaveBeenCalledWith({
        budgetYear: '2570',
        tambons: ['บ้านหนุน'],
        units: ['90002'],
      }),
    );
  });

  it('keeps the page when last year is missing or cannot be read', async () => {
    vi.mocked(api.getNcdsLastYear).mockResolvedValue({ budgetYear: '2570', lastYear: null });
    const { unmount } = renderNcds();
    expect(await screen.findByText('ไม่มีข้อมูลของปีงบประมาณ 2569 ให้เทียบ')).toBeVisible();
    expect(screen.queryByText('ผลงานเมื่อสิ้นปีงบประมาณ 2569')).not.toBeInTheDocument();
    unmount();

    vi.mocked(api.getNcdsLastYear).mockRejectedValue(new Error('offline'));
    renderNcds();
    expect(await screen.findByText(/โหลดผลงานของปีงบประมาณ 2569 ไม่สำเร็จ/)).toBeVisible();
    expect(screen.getByRole('region', { name: 'ควรติดตามหน่วยบริการใดในเรื่องใด' })).toBeVisible();
  });

  it('says that there is no data instead of drawing zeros', async () => {
    renderNcds({ units: ['99999'] });
    expect(await screen.findByRole('heading', { name: /ยังไม่มีข้อมูลของ อสม\./ })).toBeVisible();
    expect(screen.queryByRole('table', { name: /จำแนกตามขั้น/ })).not.toBeInTheDocument();
    expect(api.getNcdsLastYear).not.toHaveBeenCalled();
  });

  it('selects a unit in both views (#88)', async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const user = userEvent.setup();
    renderNcds();
    const section = await screen.findByRole('region', { name: 'ควรติดตามหน่วยบริการใดในเรื่องใด' });

    // The unit where most have not started is open first
    expect(within(section).getByRole('button', { name: 'รพ.สต.ตัวอย่างสอง' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(section).getByText('ยังไม่มี อสม. คนใดเริ่มงาน')).toBeVisible();

    await user.click(within(section).getByRole('button', { name: 'รพ.สต.ตัวอย่างหนึ่ง' }));
    expect(within(section).getByRole('heading', { name: 'รพ.สต.ตัวอย่างหนึ่ง' })).toBeVisible();

    await user.click(within(section).getByRole('button', { name: 'แยกตาม 6 รายการ' }));
    const table = within(section).getByRole('table');
    expect(within(table).getByRole('button', { name: 'รพ.สต.ตัวอย่างหนึ่ง' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const row = within(table).getByRole('row', { name: /ตัวอย่างหนึ่ง/ });
    expect(
      within(row)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['33', '67', '0', '0', '0', '0']);
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  it('shows only the card when one unit is in view, and names volunteers without a unit (#88)', async () => {
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 2,
      records: [makeVolunteer('110000'), makeVolunteer('000000', { unit_code: undefined })],
    });
    renderNcds();
    const section = await screen.findByRole('region', { name: 'ควรติดตามหน่วยบริการนี้ในเรื่องใด' });
    expect(within(section).getByText('อสม. ทุกคนเริ่มงานแล้ว')).toBeVisible();
    expect(within(section).getByText(/มี อสม\. 1 คนที่ยังระบุหน่วยบริการไม่ได้/)).toBeVisible();
    expect(within(section).queryByRole('group', { name: 'มุมมอง' })).not.toBeInTheDocument();
  });

  it('keeps the note when no volunteer in view has a unit (#88)', async () => {
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 1,
      records: [makeVolunteer('000000', { unit_code: undefined })],
    });
    renderNcds();
    expect(await screen.findByText(/มี อสม\. 1 คนที่ยังระบุหน่วยบริการไม่ได้/)).toBeVisible();
  });

  it('puts citizens screened this year beside the year before (#89)', async () => {
    renderNcds();
    const section = await screen.findByRole('region', { name: /แต่ละคนคัด/ });
    expect(
      await within(section).findByText(
        (_, el) =>
          plain(el?.textContent ?? '').startsWith(
            'ในปีงบประมาณ 2569 อสม. ส่วนใหญ่คัดกรองประชาชนได้คนละ 10 คน ส่วนปีนี้มี อสม. 2 คน',
          ),
        { selector: 'p' },
      ),
    ).toBeVisible();
    // The fixture states no head counts, which must not pass for zero
    expect(within(section).getByText(/ปีงบประมาณ 2570 มี อสม\. 2 คนที่.*ไม่ได้ระบุจำนวน/)).toBeVisible();
    const row = within(section).getByRole('row', { name: /^10 คน/ });
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['0', '3']);
  });

  it('names the stages of a year that has ended without "yet" (#89)', async () => {
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2569',
      updatedAt: '30/09/2569 08:04',
      lastStatus: 'ok',
      total: 1,
      records: [makeVolunteer('110000')],
    });
    renderNcds({ budgetYear: '2569' });
    const table = await screen.findByRole('table', { name: /จำแนกตามขั้นของงาน/ });
    expect(table).not.toHaveTextContent('ยัง');
    expect(table).toHaveTextContent('ไม่ได้เริ่มงานรายการใดเลย');
  });

  describe('ฐานข้อมูล อสม. (#90, ADR-0017)', () => {
    const NO_RELATED = { volunteers: 0, done: 0 };
    const TOTALS = {
      volunteers: 0,
      unmatched: 0,
      people: 0,
      aged35To59: 0,
      aged60Plus: 0,
      chronicDisease: 0,
      homebound: 0,
      oskMembers: 0,
      adviceForChronicDisease: NO_RELATED,
      homeVisitForHomebound: NO_RELATED,
      oskBuiltWithMembers: NO_RELATED,
    };
    const respond = (careStatus: 'ok' | 'empty' | 'failed') => ({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 3,
      careStatus,
      care:
        careStatus === 'ok'
          ? {
              registryUpdatedAt: '24/12/2569 03:20:11',
              totals: TOTALS,
              units: [],
              volunteers: [
                makeCare({ chronicDisease: 2 }),
                makeCare({
                  chronicDisease: 1,
                  village: { tambon: 'บ้านหนุน', villageNo: 2, villageName: 'บ้านหนุนใต้' },
                }),
                null,
              ],
            }
          : null,
      records: [
        makeVolunteer('000000', { 'ชื่อ-นามสกุล': 'หนึ่ง ตัวอย่าง' }),
        makeVolunteer('101000', { unit_code: '90002', สังกัดหน่วยบริการ: 'รพ.สต.ตัวอย่างสอง' }),
        makeVolunteer('000000', { 'ชื่อ-นามสกุล': 'สาม ตัวอย่าง', คำนำหน้า: 'นาง' }),
      ],
    });

    it('compares work with the people in care and keeps unmatched volunteers in the totals', async () => {
      vi.mocked(api.getNcdsJson).mockResolvedValue(respond('ok'));
      renderNcds();
      const pace = await screen.findByRole('region', { name: /คืบหน้าทันกับเวลา/ });
      expect(within(pace).getByText('อสม. 1 คน จาก 2 คน คิดเป็นร้อยละ 50.0')).toBeVisible();
      expect(screen.getByRole('heading', { name: /อสม\. 2 คน จาก 3 คน/ })).toBeVisible();
      expect(screen.getByText(/กับฐานข้อมูลนี้ได้ 2 คน จาก 3 คน ส่วนอีก 1 คนยังจับคู่ไม่ได้/)).toBeVisible();

      const units = screen.getByRole('region', { name: 'ควรติดตามหน่วยบริการใดในเรื่องใด' });
      const villages = within(units).getByRole('table', { name: /จำแนกตามหมู่บ้าน/ });
      expect(
        within(villages)
          .getAllByRole('rowheader')
          .map((cell) => cell.textContent),
      ).toEqual(['หมู่ที่ 3 บ้านต้นผึ้ง', 'ยังระบุหมู่บ้านไม่ได้']);
      expect(document.body).not.toHaveTextContent(/(หนึ่ง|สาม|สมชาย) ตัวอย่าง/);
    });

    it('follows the area on view', async () => {
      vi.mocked(api.getNcdsJson).mockResolvedValue(respond('ok'));
      renderNcds({ units: ['90002'] });
      const pace = await screen.findByRole('region', { name: /คืบหน้าทันกับเวลา/ });
      expect(within(pace).getByText('อสม. 1 คน จาก 1 คน คิดเป็นร้อยละ 100.0')).toBeVisible();
      expect(screen.getByRole('table', { name: /จำแนกตามหมู่บ้าน/ })).toHaveTextContent(
        'หมู่ที่ 2 บ้านหนุนใต้',
      );
    });

    it('explains an empty registry in every panel and shows no zero', async () => {
      vi.mocked(api.getNcdsJson).mockResolvedValue(respond('empty'));
      renderNcds();
      expect(await screen.findAllByText(/ยังไม่มีข้อมูลของพื้นที่นี้/)).toHaveLength(4);
      expect(screen.queryByText(/ไม่มีผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล/)).not.toBeInTheDocument();
      expect(screen.getByText(/ฐานข้อมูล อสม\. ในหน้านี้หมายถึง/)).not.toHaveTextContent('จับคู่');
      // The split by sex needs no registry
      expect(screen.getByRole('table', { name: /จำแนกตามเพศ/ })).toBeInTheDocument();
    });

    it('offers to load the registry again and moves the focus to its section', async () => {
      vi.mocked(api.getNcdsJson)
        .mockResolvedValueOnce(respond('failed'))
        .mockResolvedValueOnce(respond('ok'));
      const user = userEvent.setup();
      renderNcds();
      const pace = await screen.findByRole('region', { name: /คืบหน้าทันกับเวลา/ });
      await user.click(within(pace).getByRole('button', { name: 'ลองใหม่' }));
      expect(await within(pace).findByText('อสม. 1 คน จาก 2 คน คิดเป็นร้อยละ 50.0')).toBeVisible();
      expect(screen.queryByText(/โหลดฐานข้อมูล อสม\. ไม่สำเร็จ/)).not.toBeInTheDocument();
      await waitFor(() => expect(pace).toHaveFocus());
    });

    it('keeps the page when loading the registry again fails', async () => {
      vi.mocked(api.getNcdsJson)
        .mockResolvedValueOnce(respond('failed'))
        .mockRejectedValue(new Error('ออฟไลน์'));
      const user = userEvent.setup();
      renderNcds();
      const pace = await screen.findByRole('region', { name: /คืบหน้าทันกับเวลา/ });
      const calls = vi.mocked(api.getNcdsJson).mock.calls.length;
      await user.click(within(pace).getByRole('button', { name: 'ลองใหม่' }));
      await waitFor(() =>
        expect(vi.mocked(api.getNcdsJson).mock.calls.length).toBeGreaterThan(calls),
      );
      expect(await within(pace).findByRole('button', { name: 'ลองใหม่' })).toHaveFocus();
      expect(screen.queryByText('ออฟไลน์')).not.toBeInTheDocument();
    });

    it('says so when nobody on view is in the registry', async () => {
      const response = respond('ok');
      response.care!.volunteers = [];
      vi.mocked(api.getNcdsJson).mockResolvedValue(response);
      renderNcds();
      expect(await screen.findAllByText(/ยังจับคู่ อสม\. ของพื้นที่นี้/)).toHaveLength(4);
    });
  });
});
