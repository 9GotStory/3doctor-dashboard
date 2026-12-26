import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { VolunteersStartedResponse } from '@/types/api';
import { VolunteerStartSection } from './volunteer-start-section';

const unit = (
  unitCode: string,
  none: number,
  waiting: number,
): VolunteersStartedResponse['units'][number] => ({
  unitCode,
  unitName: `รพ.สต.หน่วย${unitCode}`,
  volunteers: [none, 2, 3, 5],
  waiting: [waiting, 10, 0, 0],
  waitingUnmatched: 1,
});

const response = (
  units: VolunteersStartedResponse['units'],
  budgetYear = '2570',
): VolunteersStartedResponse => ({
  budgetYear,
  total: { volunteers: [30, 20, 10, 40], waiting: [70, 15, 5, 0], waitingUnmatched: 10 },
  units,
});

function renderSection() {
  const onOpenVolunteers = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <VolunteerStartSection
        budgetYear="2570"
        tambons={[]}
        units={[]}
        onOpenVolunteers={onOpenVolunteers}
      />
    </QueryClientProvider>,
  );
  return onOpenVolunteers;
}

/** Without the invisible joiners of `keepWords`. */
const textOf = (element: Element) =>
  (element.textContent ?? '').replaceAll('\u2060', '').replaceAll('\u00a0', ' ');

const section = () => screen.getByRole('region', { name: 'การเริ่มงานของ อสม.' });

describe('VolunteerStartSection (#168)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00+07:00') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives the finding, and both bars in figures', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(response([unit('ก', 1, 1)]));
    renderSection();
    await screen.findByRole('button');
    expect(textOf(section())).toContain(
      'อสม. 30 จาก 100 คน ยังไม่เริ่มทั้ง 3 งาน และดูแลร้อยละ 70.0 ของผู้สูงอายุที่รอคัดกรอง',
    );
    const [volunteers, waiting] = within(section()).getAllByRole('list');
    expect(within(volunteers!).getAllByRole('listitem').map(textOf)).toEqual([
      'ยังไม่เริ่ม 30 คน (30.0%)',
      'เริ่มแล้ว 1 งาน 20 คน (20.0%)',
      'เริ่มแล้ว 2 งาน 10 คน (10.0%)',
      'เริ่มครบ 3 งาน 40 คน (40.0%)',
    ]);
    expect(within(waiting!).getAllByRole('listitem').map(textOf)).toEqual([
      'อยู่กับ อสม. ที่ยังไม่เริ่ม 70 คน (70.0%)',
      'อยู่กับ อสม. ที่เริ่มแล้ว 1 งาน 15 คน (15.0%)',
      'อยู่กับ อสม. ที่เริ่มแล้ว 2 งาน 5 คน (5.0%)',
      'จับคู่ อสม. ไม่ได้ 10 คน (10.0%)',
    ]);
  });

  it('lists 8 units, most people waiting first, and opens the อสม. of one', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(
      response(Array.from({ length: 10 }, (_, i) => unit(String(i), 4, i + 1))),
    );
    const onOpenVolunteers = renderSection();

    const more = await screen.findByRole('button', { name: 'แสดงอีก 2 แห่ง' });
    const rows = () => screen.getAllByRole('button', { name: /^รพ\.สต\./ });
    expect(rows()).toHaveLength(8);
    expect(rows()[0]).toHaveAccessibleName(
      /หน่วย9 ?ผู้สูงอายุที่รอคัดกรองอยู่กับ อสม\. ที่ยังไม่เริ่มทั้ง 3 งาน ?10 จาก 21.คน ?อสม\. ที่ยังไม่เริ่มทั้ง 3 งาน ?4 จาก 14.คน$/,
    );
    await user.click(more);
    expect(rows()).toHaveLength(10);

    await user.click(rows()[0]!);
    await user.click(
      screen.getByRole('button', { name: 'รายชื่อ อสม. ที่ยังไม่เริ่มคัดกรองผู้สูงอายุ ของ รพ.สต.หน่วย9' }),
    );
    expect(onOpenVolunteers).toHaveBeenCalledExactlyOnceWith('9');
  });

  it('has no list with one unit on view, and the words of a year that has ended', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(response([unit('ก', 30, 70)], '2569'));
    const onOpenVolunteers = renderSection();
    const button = await screen.findByRole('button', { name: /^รายชื่อ อสม. ที่ไม่ได้เริ่มคัดกรอง/ });
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    expect(textOf(section())).not.toMatch(/ยังไม่เริ่ม|ที่รอคัดกรอง/);
    await user.click(button);
    expect(onOpenVolunteers).toHaveBeenCalledWith('ก');
  });

  it('offers no list of อสม. when nobody waits with those who have started none', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(response([unit('ก', 3, 0)]));
    renderSection();
    await waitFor(() => expect(textOf(section())).toContain('อสม. 30 จาก 100 คน'));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says why there is nothing to compare', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
      budgetYear: '2570',
      total: null,
      units: [],
    });
    renderSection();
    await waitFor(() => expect(textOf(section())).toContain('มีข้อมูลไม่ครบทั้ง 3 งาน'));
  });

  it('can load again after a failure', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'getVolunteersStarted')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(response([unit('ก', 30, 70)]));
    renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent('ไม่สำเร็จ');
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    await waitFor(() => expect(textOf(section())).toContain('อสม. 30 จาก 100 คน'));
  });
});
