import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { OverviewTrendChart } from './overview-trend-chart';

const recharts = vi.hoisted(() => ({ loaded: false }));

// The mock factory runs only when something actually imports the charting library
vi.mock('recharts', async (importOriginal) => {
  recharts.loaded = true;
  return await importOriginal<typeof import('recharts')>();
});

function renderTrendChart() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <OverviewTrendChart budgetYear="2570" tambons={[]} units={[]} />
    </QueryClientProvider>,
  );
}

describe('OverviewTrendChart on-demand charting library', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getDashboardTrends').mockResolvedValue({
      budgetYear: '2570',
      days: 30,
      points: [
        {
          date: '2026-12-22',
          ncdsAvgPercent: 60,
          ncdsTotal: 10,
          carbAvgPercent: 70,
          carbTotal: 12,
          elderlyCoveragePercent: 40,
          elderlyScreened: 20,
          elderlyNormal: 18,
          elderlyRisk: 2,
          elderlyWait: 30,
          elderlyRiskPercent: 10,
        },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the card header immediately and loads the charting library only after expanding', async () => {
    renderTrendChart();

    const toggle = screen.getByRole('button', { name: /แนวโน้มความก้าวหน้าตามเวลา/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(recharts.loaded).toBe(false);

    await userEvent.setup().click(toggle);

    expect(
      await screen.findByRole('img', { name: /กราฟเส้นแนวโน้มความก้าวหน้าตามเวลา จำนวน 1 วัน/ }),
    ).toBeInTheDocument();
    expect(recharts.loaded).toBe(true);
  });

  it('describes a job without data as "ไม่มีข้อมูล", not 0% (#78)', async () => {
    vi.mocked(api.getDashboardTrends).mockResolvedValue({
      budgetYear: '2568',
      days: 30,
      points: [
        {
          date: '2026-12-22',
          ncdsAvgPercent: null,
          ncdsTotal: 0,
          carbAvgPercent: null,
          carbTotal: 0,
          elderlyCoveragePercent: 40,
          elderlyScreened: 20,
          elderlyNormal: 18,
          elderlyRisk: 2,
          elderlyWait: 30,
          elderlyRiskPercent: 10,
        },
      ],
    });
    renderTrendChart();
    await userEvent.setup().click(screen.getByRole('button', { name: /แนวโน้มความก้าวหน้าตามเวลา/ }));

    expect(
      await screen.findByRole('img', {
        name: /NCDs ไม่มีข้อมูล, นับคาร์บ ไม่มีข้อมูล, คัดกรองผู้สูงอายุ 40%/,
      }),
    ).toBeInTheDocument();
  });
});
