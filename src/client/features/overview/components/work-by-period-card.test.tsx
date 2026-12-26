import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { JobWork } from '@/types/api';
import { WorkByPeriodCard } from './work-by-period-card';

const recharts = vi.hoisted(() => ({ loaded: false }));

// The mock factory runs only when something actually imports the charting library
vi.mock('recharts', async (importOriginal) => {
  recharts.loaded = true;
  return await importOriginal<typeof import('recharts')>();
});

const unit = (unitCode: string, added: number, remaining: number) => ({
  unitCode,
  unitName: `รพ.สต.หน่วย${unitCode}`,
  total: 100 + added,
  added,
  remaining,
});

const elderly: JobWork = {
  total: 230,
  since: '2026-12-24',
  until: '2026-12-26',
  days: [
    { date: '2026-12-25', added: 10 },
    { date: '2026-12-26', added: 20 },
  ],
  units: [unit('ก', 0, 45), unit('ข', 30, 5)],
};

function renderCard(props: { tambons?: string[] } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <WorkByPeriodCard
        budgetYear="2570"
        tambons={props.tambons ?? []}
        units={[]}
        isRunning={true}
      />
    </QueryClientProvider>,
  );
}

const open = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /ผลงานตามช่วงเวลา/ }));
  return user;
};

/** `keepWords` puts invisible joiners inside Thai compounds. */
const hasText = (text: string) => (_: string, node: Element | null) =>
  node?.children.length === 0 &&
  (node.textContent ?? '').replaceAll('\u2060', '').replaceAll('\u00a0', ' ') === text;

describe('WorkByPeriodCard (#166)', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getDashboardTrends').mockImplementation(async (params) => ({
      budgetYear: '2570',
      days: params?.days ?? 7,
      from: params?.days === 7 ? '2026-12-20' : '2026-10-01',
      to: '2026-12-26',
      jobs: { elderly, ncds: null, carb: { ...elderly, units: [unit('ก', 30, 45)] } },
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads its data and the charting library only after it is opened', async () => {
    renderCard();
    const toggle = screen.getByRole('button', { name: /ผลงานตามช่วงเวลา/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(api.getDashboardTrends).not.toHaveBeenCalled();
    expect(recharts.loaded).toBe(false);

    await open();

    expect(await screen.findByRole('table', { name: /รายวัน \(คน\)/ })).toHaveTextContent(
      '26 ธ.ค. 2569เพิ่ม 20 คน นับจากการซิงก์วันที่ 25 ธ.ค.',
    );
    await waitFor(() => expect(recharts.loaded).toBe(true));
    expect(api.getDashboardTrends).toHaveBeenCalledWith(expect.objectContaining({ days: 7 }));
  });

  it('changes the finding and the units with the period', async () => {
    renderCard();
    const user = await open();
    expect(await screen.findByText(hasText('7 วันที่ผ่านมา คัดกรองผู้สูงอายุเพิ่ม 30 คน'))).toBeVisible();
    expect(screen.getByText(hasText('หน่วยบริการที่ไม่มีผลงานเพิ่ม 1 จาก 2 แห่ง'))).toBeVisible();
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      expect.stringContaining('+30 คน'),
      expect.stringContaining('รอ 45 คน'),
    ]);

    await user.click(screen.getByRole('button', { name: 'ทั้งปี' }));
    expect(
      await screen.findByText(hasText('ตั้งแต่ต้นปีงบประมาณ คัดกรองผู้สูงอายุแล้ว 230 คน')),
    ).toBeVisible();
    expect(screen.getByRole('table', { name: /รายสัปดาห์/ })).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getByText('130 คน')).toBeVisible();
  });

  it('switches the job without a new request, and hides a list of one unit', async () => {
    renderCard();
    const user = await open();
    await screen.findByRole('list');

    await user.click(screen.getByRole('button', { name: 'นับคาร์บ' }));
    expect(screen.getByText(hasText('7 วันที่ผ่านมา มี อสม. เริ่มงานนับคาร์บเพิ่ม 30 คน'))).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '5 บทบาท NCDs' }));
    expect(screen.getByText(/ยังไม่มีข้อมูลรายวันของงานนี้/)).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(api.getDashboardTrends).toHaveBeenCalledTimes(1);
  });

  it('says that a tambon counts whole units', async () => {
    renderCard({ tambons: ['บ้านกลาง'] });
    await open();
    expect(await screen.findByText(/นับทั้งหน่วยบริการ/)).toBeVisible();
  });
});
