import { cloneElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { NcdsDashboard } from './ncds-dashboard';
import { makeCitizens, makeVolunteer } from './test-fixtures';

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

const plain = (text: string | null) => (text ?? '').replaceAll('\u2060', '');

describe('NcdsDashboard (#87, #88, #89)', () => {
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
    expect(plain(heading.textContent).replaceAll('\u00a0', '')).toContain(
      'อสม. 2 คน จาก 4 คน ยังไม่ได้เริ่มงานรายการใดเลย และอีก 1 คนคัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง',
    );
    expect(screen.getByText(/24 ธ\.ค\. 2569 เวลา 08\.04 น\. จากหน่วยบริการ 2 แห่ง/)).toBeVisible();
    expect(await screen.findByText(/มี 1 คนที่ปีนี้ยังไม่ได้เริ่มงาน/)).toBeVisible();
  });

  it('filters the list by the stage of the bar, by keyboard and pointer', async () => {
    const user = userEvent.setup();
    renderNcds();
    const bars = await screen.findByRole('group', { name: 'อสม. 4 คน จำแนกตามขั้นของงาน' });
    const bar = await within(bars).findByRole('button', {
      name: 'ยังไม่ได้เริ่มงานรายการใดเลย 2 คน คิดเป็นร้อยละ 50.0',
    });
    expect(within(bars).getAllByRole('button')).toHaveLength(6);
    expect(screen.getAllByText(/สอง ตัวอย่าง/).length).toBeGreaterThan(0);

    bar.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(bar).toHaveAttribute('aria-pressed', 'true'));
    expect(bar).toHaveFocus();
    expect(screen.queryByText(/สอง ตัวอย่าง/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/สี่ ตัวอย่าง/).length).toBeGreaterThan(0);
    expect(screen.getByRole('combobox', { name: 'ขั้นของงาน' })).toHaveValue('notStarted');

    // jsdom does not scroll
    const list = screen.getByRole('heading', { name: /^รายชื่อ อสม\./ });
    list.scrollIntoView = vi.fn();
    await user.click(screen.getByRole('button', { name: 'ไปที่รายชื่อ' }));
    expect(list.scrollIntoView).toHaveBeenCalled();
    expect(list).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'แสดงทุกขั้น' }));
    await waitFor(() => expect(bar).toHaveAttribute('aria-pressed', 'false'));
    expect(bars).toHaveFocus();
    expect(screen.getAllByText(/สอง ตัวอย่าง/).length).toBeGreaterThan(0);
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
    expect(screen.getByRole('heading', { name: /^รายชื่อ อสม\./ })).toBeVisible();
  });

  it('says that there is no data instead of drawing zeros', async () => {
    renderNcds({ units: ['99999'] });
    expect(await screen.findByRole('heading', { name: /ยังไม่มีข้อมูลของ อสม\./ })).toBeVisible();
    expect(screen.queryByRole('group', { name: /จำแนกตามขั้น/ })).not.toBeInTheDocument();
    expect(api.getNcdsLastYear).not.toHaveBeenCalled();
  });

  it('selects a unit in both views and opens its volunteers in the list (#88)', async () => {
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

    await user.click(within(section).getByRole('button', { name: 'ดูรายชื่อ อสม. ของหน่วยบริการนี้' }));
    expect(screen.getByRole('combobox', { name: 'หน่วยบริการ' })).toHaveValue('90001');
    expect(screen.getByRole('heading', { name: /^รายชื่อ อสม\./ })).toHaveFocus();
    expect(screen.getByText(/^พบ อสม\. 3 คน/)).toBeVisible();
    expect(screen.queryByText(/สี่ ตัวอย่าง/)).not.toBeInTheDocument();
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

    // The other volunteer has no unit, so the unit filter is offered and stays when cleared
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    await user.click(within(section).getByRole('button', { name: 'ดูรายชื่อ อสม. ของหน่วยบริการนี้' }));
    expect(screen.getByText(/^พบ อสม\. 1 คน/)).toBeVisible();
    const unitFilter = screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    await user.selectOptions(unitFilter, '');
    expect(screen.getByText(/^พบ อสม\. 2 คน/)).toBeVisible();
    expect(unitFilter).toBeInTheDocument();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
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

  it('does not carry the unit filter of the list over to another area (#88)', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = (tambons: string[]) => (
      <QueryClientProvider client={qc}>
        <NcdsDashboard tambons={tambons} budgetYear="2570" />
      </QueryClientProvider>
    );
    const { rerender } = render(page([]));
    const unitFilter = () => screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    await screen.findByRole('heading', { name: /^รายชื่อ อสม\./ });
    await user.selectOptions(unitFilter(), '90001');
    rerender(page(['บ้านหนุน']));
    rerender(page([]));
    expect(unitFilter()).toHaveValue('');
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

  it('lists the marks, citizens and next item of each volunteer (#89)', async () => {
    renderNcds();
    const row = await screen.findByRole('row', { name: /นายสาม ตัวอย่าง/ });
    expect(within(row).getAllByRole('img', { name: 'ทำแล้ว' })).toHaveLength(2);
    expect(within(row).getAllByRole('img', { name: 'ยังไม่ได้ทำ' })).toHaveLength(4);
    expect(within(row).getByRole('cell', { name: 'ไม่ระบุ' })).toBeVisible();
    expect(within(row).getByRole('cell', { name: 'ให้คำแนะนำ' })).toBeVisible();
    const stages = screen.getByRole('combobox', { name: 'ขั้นของงาน' });
    expect(within(stages).getAllByRole('option')).toHaveLength(7);
  });

  it('names no next item for a year that has ended (#89)', async () => {
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2569',
      updatedAt: '30/09/2569 08:04',
      lastStatus: 'ok',
      total: 1,
      records: [makeVolunteer('110000')],
    });
    renderNcds({ budgetYear: '2569' });
    expect(
      await screen.findByRole('heading', { name: 'รายชื่อ อสม. และผลงานในปีงบประมาณ 2569' }),
    ).toBeVisible();
    expect(screen.queryByText('งานที่ควรทำต่อ')).not.toBeInTheDocument();
    const stages = screen.getByRole('combobox', { name: 'ขั้นของงาน' });
    expect(stages).not.toHaveTextContent('ยัง');
    expect(stages).toHaveTextContent('ไม่ได้เริ่มงานรายการใดเลย');
  });

  it('says which filter to change when nobody is found, and changes it (#89)', async () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    renderNcds();
    const stage = await screen.findByRole('combobox', { name: 'ขั้นของงาน' });
    await user.selectOptions(stage, 'complete');
    expect(screen.getByText('พบ อสม. 0 คน ที่อยู่ในขั้น “ทำครบทั้ง 6 รายการแล้ว”')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'ดูทุกขั้นของงาน จะพบ 4 คน' }));
    expect(stage).toHaveValue('');
    expect(screen.getByRole('heading', { name: /^รายชื่อ อสม\./ })).toHaveFocus();
    expect(screen.getByText('พบ อสม. 4 คน')).toBeVisible();

    await user.type(screen.getByRole('searchbox', { name: 'ค้นหา' }), 'บ้านหนุน');
    expect(screen.getByText('พบ อสม. 1 คน ที่ตรงกับคำค้น “บ้านหนุน”')).toBeVisible();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  it('turns pages by keyboard and returns to the first when a filter changes (#89)', async () => {
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 45,
      records: Array.from({ length: 45 }, (_, i) =>
        makeVolunteer(i < 25 ? '000000' : '110000', {
          'ชื่อ-นามสกุล': `ลำดับ${String(i + 1).padStart(2, '0')} ตัวอย่าง`,
        }),
      ),
    });
    const user = userEvent.setup();
    renderNcds();
    const pager = await screen.findByRole('navigation', { name: 'หน้าของรายชื่อ อสม.' });
    const next = within(pager).getByRole('button', { name: 'หน้าถัดไป' });
    const list = screen.getByRole('table', { name: 'รายชื่อ อสม. และผลงานแต่ละรายการ' });
    expect(within(list).getAllByRole('row')).toHaveLength(21);

    next.focus();
    await user.keyboard('{Enter}{Enter}');
    expect(within(pager).getByText('หน้าที่ 3 จาก 3 หน้า')).toBeVisible();
    expect(within(list).getAllByRole('row')).toHaveLength(6);
    expect(next).toHaveAttribute('aria-disabled', 'true');
    expect(next).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(within(pager).getByText('หน้าที่ 3 จาก 3 หน้า')).toBeVisible();

    await user.selectOptions(screen.getByRole('combobox', { name: 'ขั้นของงาน' }), 'notStarted');
    expect(within(pager).getByText('หน้าที่ 1 จาก 2 หน้า')).toBeVisible();
  });

  it('shows ten cards per page with named marks on a narrow screen (#89)', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query === '(max-width: 1023px)',
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    vi.mocked(api.getNcdsJson).mockResolvedValue({
      budgetYear: '2570',
      updatedAt: '24/12/2569 08:04',
      lastStatus: 'ok',
      total: 12,
      records: Array.from({ length: 12 }, () => makeVolunteer('100000')),
    });
    renderNcds();
    const list = await screen.findByRole('region', { name: /^รายชื่อ อสม\./ });
    expect(within(list).queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getAllByText('นายสมชาย ตัวอย่าง')).toHaveLength(10);
    expect(within(list).getAllByRole('img', { name: 'คัดกรองตนเอง: ทำแล้ว' })).toHaveLength(10);
    expect(within(list).getByText('หน้าที่ 1 จาก 2 หน้า')).toBeVisible();
    // One unit and nobody without one: nothing to choose
    expect(within(list).queryByRole('combobox', { name: 'หน่วยบริการ' })).not.toBeInTheDocument();
  });
});
