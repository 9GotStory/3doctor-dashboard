import { cloneElement, type ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Completes the mock below before any test: on CI, lazy charts once got it without its exports
import 'recharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { CarbDashboard } from './carb-dashboard';
import { makeHeadCounts, makeSummary, makeTotal } from './test-fixtures';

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

type Props = Partial<Parameters<typeof CarbDashboard>[0]>;

function renderCarb(props: Props = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = (more: Props) => (
    <QueryClientProvider client={qc}>
      <CarbDashboard tambons={[]} budgetYear="2570" {...more} />
    </QueryClientProvider>
  );
  const { rerender } = render(page(props));
  return { show: (more: Props) => rerender(page(more)) };
}

const plain = (text: string | null) => (text ?? '').replaceAll('\u00a0', '');
const findPace = () => screen.findByRole('region', { name: 'ความคืบหน้าของงาน' });

describe('CarbDashboard (#94)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-24T05:00:00Z'), toFake: ['Date'] });
    vi.spyOn(api, 'getMe').mockResolvedValue({ authorized: false } as never);
    vi.spyOn(api, 'getCarbSummary').mockResolvedValue(makeSummary());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens with the day, one finding and the date of the data', async () => {
    renderCarb();
    const heading = await screen.findByRole('heading', { name: /ปีงบประมาณ 2570 ผ่านไปแล้ว 85/ });
    expect(plain(heading.textContent)).toContain('อสม. 80 จาก 100 คน ยังไม่เริ่มนับคาร์บ');
    expect(screen.getByText('ข้อมูลวันที่ 24 ธ.ค. 2569 เวลา 08.04 น.')).toBeVisible();
  });

  it('gives the five stages in figures', async () => {
    renderCarb();
    const table = await screen.findByRole('table', { name: 'อสม. 100 คน จำแนกตามขั้นของงาน' });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(5);
    expect(within(table).getByRole('row', { name: /อสม\. ใหม่ที่ยังไม่เริ่ม/ })).toHaveTextContent(
      '2020.0',
    );
  });

  it('puts the work beside time, last year and the population', async () => {
    renderCarb();
    const pace = await findPace();
    expect(
      await within(pace).findByRole('img', {
        name: /นับคาร์บให้ประชาชน ร้อยละ 15\.0 สิ้นปีงบประมาณ 2569 ทำได้ร้อยละ 90\.0/,
      }),
    ).toBeVisible();
    expect(within(pace).getByText('วันละ 1.1 คน')).toBeVisible();
    expect(within(pace).getByText('วันละ 3.3 คน')).toBeVisible();
    expect(within(pace).getByText('90 คน (7.5% ของประชากรในทะเบียน)')).toBeVisible();
    expect(within(pace).getByText(/2569 1,000 คน \(83\.3%/)).toBeVisible();
  });

  it('leaves the comparisons out when the year before is unknown', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({ total: makeTotal({ lastYear: null, yearOnYear: null }) }),
    );
    renderCarb();
    const pace = await findPace();
    expect(pace).not.toHaveTextContent('2569');
    expect(within(pace).queryByRole('heading', { name: /ผลงานเท่าปีก่อน/ })).toBeNull();
  });

  it('shows no rate and no "today" for a year that has ended', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(makeSummary({ budgetYear: '2569' }));
    renderCarb({ budgetYear: '2569' });
    const pace = await screen.findByRole('region', { name: 'ผลงานเมื่อสิ้นปี' });
    expect(pace).not.toHaveTextContent(/วันละ|วันนี้|ปีนี้|คืบหน้า/);
  });

  it('does not show a missing head count as zero', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({ total: makeTotal({ citizensCounted: 0, unstated: 15 }) }),
    );
    renderCarb();
    const pace = await findPace();
    expect(within(pace).getByText('ข้อมูลไม่ได้ระบุจำนวนประชาชน')).toBeVisible();
    expect(pace).not.toHaveTextContent(/\b0 คน|\b0\.0%/);
  });

  it('shows a share above 100% as it is', async () => {
    const total = makeTotal();
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({
        total: makeTotal({ care: total.care && { ...total.care, population: 60 } }),
      }),
    );
    renderCarb();
    const pace = await findPace();
    expect(within(pace).getByText(/^90 คน \(150\.0%/)).toBeVisible();
  });

  it('splits the volunteers and the people in care in text, with no names or buttons (#95)', async () => {
    const total = makeTotal();
    if (!total.care || !total.yearOnYear) throw new Error('Expected care and a comparison');
    const nobody = total.care.stages.complete;
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({
        total: makeTotal({
          yearOnYear: {
            ...total.yearOnYear,
            ownPace: {
              reached: 2,
              half: 3,
              under: 5,
              citizensCounted: 80,
              citizensCountedLastYear: 200,
            },
          },
          care: {
            ...total.care,
            stages: {
              notStarted: { ...nobody, volunteers: 78, people: 900, diabetes: 60 },
              selfOnly: nobody,
              citizensOnly: nobody,
              complete: {
                ...nobody,
                volunteers: 10,
                people: 300,
                diabetes: 40,
                peopleStated: 300,
                citizensReached: 90,
              },
            },
          },
        }),
      }),
    );
    renderCarb();
    const bottleneck = await screen.findByRole('region', { name: 'การนับคาร์บให้ประชาชน' });
    for (const text of [
      'นับแล้ว 15 คน (15.0%)',
      'อสม. ผู้ดูแลยังไม่นับ 900 คน (75.0%)',
      'ได้รับการนับแล้ว 90 คน (30.0%)',
      'อสม. 10 คนที่นับทั้งสองปี',
      'ไม่ถึงครึ่ง 5 คน (50.0%)',
    ]) {
      expect(bottleneck).toHaveTextContent(text);
    }
    expect(within(bottleneck).queryByRole('button')).toBeNull();
  });

  it('leaves out the panels that need a match, and says so once (#162)', async () => {
    renderCarb();
    await findPace();
    expect(screen.getAllByText(/ยังจับคู่ อสม\. ของพื้นที่นี้/)).toHaveLength(1);
    expect(screen.queryByText(/ในความดูแลของ อสม\. 0 คน/)).toBeNull();
  });

  it('draws the head counts of each year on their own, with the share of the people in care (#96)', async () => {
    const { care } = makeTotal();
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({
        total: makeTotal({
          citizensLastYear: makeHeadCounts({ 0: 8, 14: 30, 22: 40 }, { from: 14, to: 22 }),
          care: care && { ...care, coverage: [6, 4, 2, 0, 1] },
        }),
      }),
    );
    renderCarb();
    const section = await screen.findByRole('region', { name: 'จำนวนประชาชนที่ อสม. แต่ละคนนับให้' });
    expect(
      within(section).getByRole('heading', { name: 'ปีงบประมาณ 2570 (อสม. 15 คน)' }),
    ).toBeVisible();
    expect(
      within(section).getByRole('heading', { name: 'ปีงบประมาณ 2569 (อสม. 70 คน)' }),
    ).toBeVisible();
    const table = within(section).getByRole('table', { name: /จำแนกตามจำนวนประชาชน/ });
    expect(within(table).getByRole('row', { name: /^14 คน/ })).toHaveTextContent('14 คน030');
    expect(
      within(section).getByRole('heading', { name: 'สัดส่วนที่นับแล้วของผู้ที่อยู่ในความดูแล' }),
    ).toBeVisible();
  });

  it('has no list of volunteers, no search and no export (#96)', async () => {
    renderCarb();
    await findPace();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /excel/i })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /ชื่อ/ })).toBeNull();
  });

  const work = (notStarted: number, complete: number, citizensCounted: number) => ({
    volunteers: notStarted + complete,
    stages: { notStarted, selfOnly: 0, citizensOnly: 0, complete },
    citizensCounted,
    unstated: 0,
  });
  /** Unit A: 3 of 4 not started, 5 counted. Unit B: 1 of 4 not started, 130 counted of 100 people. */
  function makeTwoUnits() {
    const [unit] = makeSummary().units;
    const { care } = makeTotal();
    if (!unit || !care) throw new Error('Expected a unit with registry figures');
    const village = (villageNo: number, figures: ReturnType<typeof work>) => ({
      tambon: 'บ้านกลาง',
      villageNo,
      villageName: 'บ้านตัวอย่าง',
      population: 50,
      ...figures,
    });
    return makeSummary({
      units: [
        {
          ...unit,
          ...work(3, 1, 5),
          unitName: 'หน่วยเอ',
          care: { ...care, population: 100 },
          villages: [village(1, work(2, 0, 0)), village(2, work(0, 1, 5))],
          withoutVillage: work(1, 0, 0),
        },
        {
          ...unit,
          ...work(1, 3, 130),
          unitCode: '90002',
          unitName: 'หน่วยบี',
          care: { ...care, population: 100 },
          villages: [village(3, work(1, 3, 130))],
          withoutVillage: work(0, 0, 0),
        },
      ],
    });
  }
  const findUnits = () => screen.findByRole('region', { name: 'ผลงานรายหน่วยบริการ' });

  it('opens the card of a unit picked in either view, and keeps it when the view changes (#97)', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(makeTwoUnits());
    Element.prototype.scrollIntoView = vi.fn();
    renderCarb();
    const section = await findUnits();
    // The unit with the most idle volunteers comes first
    expect(within(section).getByRole('article', { name: 'ข้อมูลของ หน่วยเอ' })).toBeVisible();
    const villages = within(section).getByRole('table', { name: /จำแนกตามหมู่บ้าน/ });
    expect(within(villages).getByRole('row', { name: /^ยังระบุหมู่บ้านไม่ได้/ })).toBeVisible();

    within(section).getByRole('button', { name: 'หน่วยบี' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(within(section).getByRole('article', { name: 'ข้อมูลของ หน่วยบี' })).toBeVisible();

    await userEvent.click(within(section).getByRole('button', { name: 'เทียบกับประชากร' }));
    expect(within(section).getByRole('button', { name: 'หน่วยบี' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const reach = within(section).getByRole('table', { name: /เทียบกับประชากร/ });
    expect(within(reach).getByRole('row', { name: /^หน่วยบี/ })).toHaveTextContent(
      '130100ร้อยละ 130.00',
    );

    await userEvent.click(within(section).getByRole('button', { name: 'หน่วยเอ' }));
    expect(within(section).getByRole('article', { name: 'ข้อมูลของ หน่วยเอ' })).toBeVisible();
  });

  it('keeps the stages of the units when the registry is empty (#97)', async () => {
    const summary = makeTwoUnits();
    vi.mocked(api.getCarbSummary).mockResolvedValue({
      ...summary,
      careStatus: 'empty',
      units: summary.units.map((unit) => ({ ...unit, care: null, villages: [] })),
    });
    renderCarb();
    const section = await findUnits();
    expect(within(section).getByRole('table', { name: /จำแนกตามหน่วยบริการ/ })).toBeInTheDocument();
    expect(within(section).queryByText('0 แห่ง')).toBeNull();
    await userEvent.click(within(section).getByRole('button', { name: 'เทียบกับประชากร' }));
    expect(within(section).queryByRole('table', { name: /เทียบกับประชากร/ })).toBeNull();
    expect(within(section).getByText(/ฐานข้อมูล อสม\. ยังไม่มีข้อมูล/)).toBeVisible();
  });

  it('explains a registry without people instead of showing zero', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({ total: makeTotal({ care: null }), careStatus: 'empty' }),
    );
    renderCarb();
    const pace = await findPace();
    expect(within(pace).getByText(/ยังไม่มีข้อมูลของพื้นที่นี้/)).toBeVisible();
    expect(pace).not.toHaveTextContent('ประชากรในทะเบียน');
  });

  it('offers to load a failed registry again', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValueOnce(
      makeSummary({ total: makeTotal({ care: null }), careStatus: 'failed' }),
    );
    renderCarb();
    const pace = await findPace();
    await userEvent.click(within(pace).getByRole('button', { name: 'ลองใหม่' }));
    expect(await within(pace).findByText(/^90 คน \(7\.5%/)).toBeVisible();
    expect(pace).toHaveFocus();
  });

  it('asks the Worker for the area on view and keeps the page until it answers', async () => {
    const { show } = renderCarb();
    await findPace();
    vi.mocked(api.getCarbSummary).mockReturnValue(new Promise(() => {}));
    show({ units: ['90001'], tambons: ['บ้านกลาง'] });
    await waitFor(() =>
      expect(api.getCarbSummary).toHaveBeenLastCalledWith({
        budgetYear: '2570',
        tambons: ['บ้านกลาง'],
        units: ['90001'],
      }),
    );
    expect(await findPace()).toBeVisible();
    expect(screen.getByText('กำลังโหลดข้อมูล…')).toBeVisible();
  });

  it('says that there is no data, or that it cannot be read', async () => {
    vi.mocked(api.getCarbSummary).mockResolvedValue(
      makeSummary({ total: null, units: [], careStatus: null }),
    );
    const { show } = renderCarb();
    expect(await screen.findByRole('heading', { name: /ยังไม่มีข้อมูลของ อสม\./ })).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    vi.mocked(api.getCarbSummary).mockRejectedValue(new Error('ออฟไลน์'));
    show({ budgetYear: '2568' });
    expect(await screen.findByRole('alert')).toHaveTextContent('ออฟไลน์');
    expect(screen.getByRole('button', { name: 'ลองใหม่' })).toBeVisible();
  });
});
