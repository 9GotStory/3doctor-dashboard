import { cloneElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { NcdsDashboard } from './ncds-dashboard';
import { makeVolunteer } from './test-fixtures';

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

describe('NcdsDashboard (#87, #88)', () => {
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
    const list = screen.getByRole('heading', { name: 'รายชื่อ อสม.' });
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
    expect(screen.getByRole('heading', { name: 'รายชื่อ อสม.' })).toBeVisible();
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
    expect(screen.getByRole('heading', { name: 'รายชื่อ อสม.' })).toHaveFocus();
    expect(screen.getByText('3 รายการ')).toBeVisible();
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
    expect(screen.queryByRole('combobox', { name: 'หน่วยบริการ' })).not.toBeInTheDocument();

    // Once the card has filtered the list, the filter is there to undo it
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    await user.click(within(section).getByRole('button', { name: 'ดูรายชื่อ อสม. ของหน่วยบริการนี้' }));
    expect(screen.getByText('1 รายการ')).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'หน่วยบริการ' }), '');
    expect(screen.getByText('2 รายการ')).toBeVisible();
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
    await screen.findByRole('heading', { name: 'รายชื่อ อสม.' });
    await user.selectOptions(unitFilter(), '90001');
    rerender(page(['บ้านหนุน']));
    rerender(page([]));
    expect(unitFilter()).toHaveValue('');
  });
});
