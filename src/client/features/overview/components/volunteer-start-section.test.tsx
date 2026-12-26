import { useState, type ComponentProps } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { UnitVolunteersResponse, VolunteersStartedResponse } from '@/types/api';
import { makeUnitRow } from '../test-fixtures';
import type { VolunteerListView } from '../volunteer-start';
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

const ONLY_UNIT = makeUnitRow('ก', { coveredTambons: ['บ้านกลาง'] });

const onOpenPeople = vi.fn();

/** Stands in for the page, which keeps the filter of the list while another tab is open. */
function Harness(props: Omit<ComponentProps<typeof VolunteerStartSection>, 'list'>) {
  const [view, onChange] = useState<VolunteerListView | null>(null);
  return <VolunteerStartSection {...props} list={{ view, onChange, onOpenPeople }} />;
}

function renderSection(only?: typeof ONLY_UNIT) {
  const onOpenVolunteers = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Harness
        budgetYear="2570"
        tambons={[]}
        units={[]}
        onlyUnit={only}
        ready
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
    await screen.findByRole('button', { name: /หน่วยก/ });
    expect(textOf(section())).toContain(
      'อสม. 30 จาก 100 คน ยังไม่เริ่มทั้ง 3 งาน และดูแลร้อยละ 70.0 ของผู้สูงอายุที่รอคัดกรอง',
    );
    const volunteers = screen.getByRole('list', { name: /^อสม\./ });
    const waiting = screen.getByRole('list', { name: /^ผู้.*คน$/ });
    expect(within(volunteers).getAllByRole('listitem').map(textOf)).toEqual([
      'ยังไม่เริ่ม 30 คน (30.0%)',
      'เริ่มแล้ว 1 งาน 20 คน (20.0%)',
      'เริ่มแล้ว 2 งาน 10 คน (10.0%)',
      'เริ่มครบ 3 งาน 40 คน (40.0%)',
    ]);
    expect(within(waiting).getAllByRole('listitem').map(textOf)).toEqual([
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

type Volunteer = NonNullable<UnitVolunteersResponse['volunteers']>[number];

const volunteer = (name: string, figures: Partial<Volunteer> = {}): Volunteer => ({
  name,
  people: 1,
  sharedBy: 1,
  village: { tambon: 'บ้านกลาง', villageNo: 1, villageName: 'บ้านหนึ่ง' },
  ncdsDone: 0,
  carbDone: 0,
  screened: 0,
  waiting: 0,
  screenerHash: null,
  ...figures,
});

describe('VolunteerStartSection of one service unit (#174, ADR-0026)', () => {
  const mockList = (
    volunteers: UnitVolunteersResponse['volunteers'],
    more: Partial<UnitVolunteersResponse> = {},
  ) =>
    vi.spyOn(api, 'getUnitVolunteers').mockResolvedValue({
      budgetYear: '2570',
      unitCode: 'ก',
      volunteers,
      waitingUnmatched: 0,
      registryStatus: 'ok',
      ...more,
    });
  const table = () => screen.findByRole('list', { name: 'รายชื่อ อสม. และงานทั้ง 3' });
  const rowsOf = (list: HTMLElement) =>
    within(list)
      .getAllByRole('listitem')
      .map((row) => textOf(row).replaceAll(/\s+/g, ' '));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00+07:00') });
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(response([unit('ก', 30, 70)])); // A narrow screen, where the list is one card per อสม.
    // A narrow screen, where the list is one card per อสม.
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media) =>
        ({
          matches: false,
          media,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('draws the bars of the unit, and lists its อสม. in place of the units', async () => {
    mockList([volunteer('นางหนึ่ง ทดสอบ', { ncdsDone: 3, carbDone: 1, screened: 4, waiting: 6 })]);
    renderSection(ONLY_UNIT);
    const [row] = rowsOf(await table());
    expect(row).toContain('นางหนึ่ง ทดสอบ');
    expect(row).toContain('หมู่ 1 บ้านหนึ่ง');
    expect(row).not.toContain('ต.บ้านกลาง');
    expect(row).toContain('3 จาก 6');
    expect(row).toContain('1 จาก 2');
    expect(row).toContain('4 จาก 10 คน');
    // 30 of the unit and not of the 100 with rows of no unit
    expect(textOf(section())).toContain('อสม. 30 จาก 40 คน');
    expect(screen.queryByRole('button', { name: /^รพ\.สต\.|ดาวน์โหลด|รายชื่อ อสม/ })).toBeNull();
    expect(api.getUnitVolunteers).toHaveBeenCalledExactlyOnceWith({
      budgetYear: '2570',
      unitCode: 'ก',
      tambons: [],
    });
  });

  it('opens the people waiting with an อสม., and has no link without any (#175)', async () => {
    const user = userEvent.setup();
    const screenerHash = 'b'.repeat(32);
    mockList([
      volunteer('นางหนึ่ง ทดสอบ', { waiting: 6, screenerHash }),
      volunteer('นางสอง ทดสอบ', { screened: 2 }),
    ]);
    renderSection(ONLY_UNIT);
    const links = within(await table()).getAllByRole('button');
    expect(links.map(textOf)).toEqual(['นางหนึ่ง ทดสอบ ดูรายชื่อผู้สูงอายุที่รอคัดกรอง']);
    await user.click(links[0]!);
    expect(onOpenPeople).toHaveBeenCalledExactlyOnceWith('ก', screenerHash);
  });

  it('gives the tambon of a village where the unit covers several, and leaves gaps empty', async () => {
    mockList([volunteer('นางหนึ่ง ทดสอบ'), volunteer('นางสอง ทดสอบ', { village: null })]);
    renderSection({ ...ONLY_UNIT, coveredTambons: ['บ้านกลาง', 'บ้านหนุน'] });
    const rows = rowsOf(await table());
    expect(rows[0]).toContain('ต.บ้านกลาง หมู่ 1 บ้านหนึ่ง');
    expect(rows[1]).toContain('ยังระบุหมู่บ้านไม่ได้');
    expect(rows[1]).toContain('ไม่มีผู้สูงอายุในบัญชี');
  });

  it('says that the work under a shared name cannot be told apart', async () => {
    mockList([volunteer('นางซ้ำ ทดสอบ', { people: 2, sharedBy: 2, screened: 3, village: null })], {
      waitingUnmatched: 5,
    });
    renderSection(ONLY_UNIT);
    const [row] = rowsOf(await table());
    expect(row).toContain('ชื่อซ้ำ 2 คน แยกผลงานไม่ได้');
    // Those waiting under the name are in the line below, so no total is given here
    expect(row).toContain('คัดกรองแล้ว 3 คน');
    expect(textOf(section())).toContain('ผู้สูงอายุที่รอคัดกรอง 5 คนจับคู่กับ อสม. ไม่ได้');
    expect(screen.getByRole('button', { name: 'ทุกคน 2' })).toBeInTheDocument();
  });

  it('filters by the jobs started, and searches by name or village', async () => {
    const user = userEvent.setup();
    mockList([
      volunteer('นางหนึ่ง ทดสอบ'),
      volunteer('นางสอง ทดสอบ', { ncdsDone: 1 }),
      volunteer('นางสาม ทดสอบ', {
        ncdsDone: 1,
        screened: 1,
        village: { tambon: 'บ้านกลาง', villageNo: 9, villageName: 'บ้านเก้า' },
      }),
    ]);
    renderSection(ONLY_UNIT);
    await table();
    const chips = within(screen.getByRole('group', { name: 'จำนวนงานที่เริ่มแล้ว' }));
    expect(chips.getAllByRole('button').map(textOf)).toEqual([
      'ทุกคน 3',
      'ยังไม่เริ่ม 1',
      'เริ่มแล้ว 1 งาน 1',
      'เริ่มแล้ว 2 งาน 1',
    ]);
    await user.click(chips.getByRole('button', { name: /^เริ่มแล้ว 1 งาน/ }));
    expect(rowsOf(await table())).toEqual([expect.stringContaining('นางสอง')]);

    const search = screen.getByRole('searchbox', { name: 'ค้นหา' });
    await user.type(search, 'บ้านเก้า');
    expect(screen.getByText(/ไม่พบ อสม\. ที่ตรงกับเงื่อนไข/)).toBeInTheDocument();
    await user.click(chips.getByRole('button', { name: /^ทุกคน/ }));
    expect(rowsOf(await table())).toEqual([expect.stringContaining('นางสาม')]);
    await user.clear(search);
    await user.type(search, 'นางหนึ่ง');
    expect(rowsOf(await table())).toEqual([expect.stringContaining('นางหนึ่ง')]);
  });

  it('shows 10 อสม. at a time on a narrow screen', async () => {
    const user = userEvent.setup();
    mockList(Array.from({ length: 11 }, (_, i) => volunteer(`นางที่${i + 1} ทดสอบ`)));
    renderSection(ONLY_UNIT);
    expect(rowsOf(await table())).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    expect(rowsOf(await table())).toEqual([expect.stringContaining('นางที่11')]);
  });

  it('shows one sentence in place of the list for a year without all three jobs', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue({
      budgetYear: '2569',
      total: null,
      units: [],
    });
    const list = mockList(null);
    renderSection(ONLY_UNIT);
    await waitFor(() =>
      expect(textOf(section())).toContain('มีข้อมูลไม่ครบทั้ง 3 งาน จึงไม่แสดงรายชื่อ อสม.'),
    );
    expect(list).not.toHaveBeenCalled();
  });

  it('states who waits where the unit has no อสม. in the area', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(
      response([
        {
          ...unit('ก', 0, 0),
          volunteers: [0, 0, 0, 0],
          waiting: [0, 0, 0, 0],
          waitingUnmatched: 4,
        },
      ]),
    );
    renderSection(ONLY_UNIT);
    await waitFor(() =>
      expect(textOf(section())).toContain(
        'ไม่มี อสม. ในพื้นที่ที่เลือก ผู้สูงอายุที่รอคัดกรอง 4 คนจับคู่กับ อสม. ไม่ได้',
      ),
    );
  });

  it('speaks of a past year as ended', async () => {
    vi.spyOn(api, 'getVolunteersStarted').mockResolvedValue(response([unit('ก', 30, 70)], '2569'));
    mockList([volunteer('นางหนึ่ง ทดสอบ')], { budgetYear: '2569', waitingUnmatched: 1 });
    renderSection(ONLY_UNIT);
    await table();
    expect(textOf(section())).toContain('ผู้สูงอายุที่ไม่ได้คัดกรอง 1 คนจับคู่กับ อสม. ไม่ได้');
    expect(textOf(section())).not.toMatch(/ยังไม่เริ่ม|รอคัดกรอง/);
  });

  it('keeps the bars when the list fails, and can load it again', async () => {
    const user = userEvent.setup();
    mockList([volunteer('นางหนึ่ง ทดสอบ')]).mockRejectedValueOnce(new Error('offline'));
    renderSection(ONLY_UNIT);
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดรายชื่อ อสม. ไม่สำเร็จ');
    expect(textOf(section())).toContain('อสม. 30 จาก 40 คน');
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(rowsOf(await table())).toHaveLength(1);
    expect(section()).toHaveFocus();
  });

  it('says so when the villages could not be read', async () => {
    mockList([volunteer('นางหนึ่ง ทดสอบ', { village: null })], { registryStatus: 'failed' });
    renderSection(ONLY_UNIT);
    await table();
    expect(textOf(section())).toContain('โหลดฐานข้อมูล อสม. ไม่สำเร็จ');
  });
});
