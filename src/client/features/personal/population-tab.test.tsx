import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from '@/lib/api';
import type { PersonalPopulationResponse } from '@/types/api';
import { PopulationTab } from './population-tab';
import { makePopulation } from './test-fixtures';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const onOpenList = vi.fn();
let request: MockInstance<typeof api.getPersonalPopulation>;

function renderTab() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PopulationTab onOpenList={onOpenList} />
    </QueryClientProvider>,
  );
}

async function open(data: PersonalPopulationResponse = makePopulation()) {
  request.mockResolvedValue(data);
  renderTab();
  await screen.findByRole('heading', { name: 'โครงสร้างอายุของประชากรในทะเบียน' });
}

const readRows = (element: HTMLElement) =>
  within(element)
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));

beforeEach(() => {
  request = vi.spyOn(api, 'getPersonalPopulation');
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('PopulationTab', () => {
  it('gives the pyramid in figures, with those of no stated sex', async () => {
    await open();
    const rows = readRows(screen.getByRole('table', { name: /จำแนกตามช่วงอายุและเพศ/ }));
    expect(rows).toHaveLength(19);
    expect(rows[0]).toEqual(['90 ปีขึ้นไป', '4', '6', '0']);
    expect(rows[10]).toEqual(['40 ถึง 44 ปี', '170', '170', '1']);
    expect(rows.at(-1)).toEqual(['0 ถึง 4 ปี', '2', '3', '0']);
  });

  it('counts those aged 60, 80 and those who reach 60 within five years', async () => {
    await open();
    const facts = within(screen.getByRole('region', { name: 'โครงสร้างอายุของประชากรในทะเบียน' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(facts.slice(-3)).toEqual([
      '400 คนอายุ 60 ปีขึ้นไป (40.0%)',
      '40 คนอายุ 80 ปีขึ้นไป',
      '199 คนอายุ 55 ถึง 59 ปี',
    ]);
  });

  it('labels every unit, also one without children, one of a few people and one without ages', async () => {
    await open();
    const units = within(screen.getByRole('list', { name: /จำแนกตามหน่วยบริการ/ }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(units).toEqual([
      'รพ.สต.บ้านสองอายุ 60 ปีขึ้นไป 60.0% อายุ 15 ถึง 59 ปี 40.0% อายุต่ำกว่า 15 ปี 0.0%',
      'รพ.สองอายุ 60 ปีขึ้นไป 20.4% อายุ 15 ถึง 59 ปี 64.3% อายุต่ำกว่า 15 ปี 15.3%',
      'รพ.สต.บ้านหนึ่งอายุ 60 ปีขึ้นไป 20.0% อายุ 15 ถึง 59 ปี 70.0% อายุต่ำกว่า 15 ปี 10.0%',
      'สสช.บ้านสี่ทราบอายุ 4 คน',
      'ยังระบุหน่วยบริการไม่ได้ไม่มีข้อมูลอายุ',
    ]);
    expect(screen.getByText(/^กลุ่มที่มีไม่ถึง 10 รายแสดงเฉพาะจำนวน/)).toBeInTheDocument();
  });

  it('opens the list of older people without a group', async () => {
    await open();
    const rows = readRows(screen.getByRole('table', { name: /จำแนกตามอายุและการจัดกลุ่ม/ }));
    expect(rows).toHaveLength(15);
    expect(rows[0]).toEqual(['60', '34', '10']);
    await userEvent.click(screen.getByRole('button', { name: /60 คน รายชื่อผู้สูงอายุที่ยังไม่ได้จัดกลุ่ม$/ }));
    expect(onOpenList).toHaveBeenLastCalledWith({
      detailState: 'synced',
      elderlyGroup: 'aged60_without_group',
    });
  });

  it('gives the groups of an age band as shares, and only a count for a few people', async () => {
    const { dependencyByBand } = makePopulation();
    await open(
      makePopulation({
        dependencyByBand: [
          ...dependencyByBand.slice(0, 4),
          { from: 80, social: 3, homebound: 1, bedridden: 0, none: 0 },
        ],
      }),
    );
    expect(
      within(screen.getByRole('list', { name: 'อายุ 60 ถึง 69 ปี' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['ติดสังคม 160 คน (94.1%)', 'ติดบ้าน 8 คน (4.7%)', 'ติดเตียง 2 คน (1.2%)']);
    expect(screen.queryByRole('list', { name: 'อายุ 80 ปีขึ้นไป' })).not.toBeInTheDocument();
    expect(screen.getByText('จัดกลุ่มแล้ว 4 คน', { exact: false })).toBeInTheDocument();
  });

  it('has no list to open when everybody has a group', async () => {
    await open(
      makePopulation({
        dependencyByBand: [{ from: 60, social: 40, homebound: 0, bedridden: 0, none: 0 }],
      }),
    );
    expect(screen.getByRole('heading', { name: 'ผู้สูงอายุที่จัดกลุ่มแล้ว 40 คน' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the note on people under 60 when nobody is older', async () => {
    await open(makePopulation({ dependencyByBand: [] }));
    expect(screen.getByText('ไม่พบผู้สูงอายุในทะเบียน')).toBeInTheDocument();
    expect(screen.getByText(/^ผู้ที่มีอายุต่ำกว่า 60 ปีในทะเบียน 12 คน/)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /การจัดกลุ่ม/ })).not.toBeInTheDocument();
  });

  it('says so when no age is known', async () => {
    await open(
      makePopulation({ people: 5, unknownAge: 5, ageBands: [], units: [], dependencyByBand: [] }),
    );
    expect(screen.getByText('ทะเบียนไม่มีปีเกิดที่ใช้ได้')).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่ทราบจำนวนผู้สูงอายุ$/)).toBeInTheDocument();
  });

  it('states in the notes how ages count and who is left out', async () => {
    await open();
    for (const text of [
      /อายุนับจากปี พ\.ศ\. 2569 ลบด้วยปีเกิด จึงอาจต่างจากหน้าคัดกรองผู้สูงอายุ 1 ปี/,
      /ไม่มีปีเกิดที่ใช้ได้ 4 คน/,
      /ไม่ระบุเพศ 1 คน/,
      /ไม่รวมผู้ที่ไม่มีบ้านเลขที่ จำนวน 6 คน มีบ้านเลขที่เป็น 0 หรือ 999 จำนวน 3 คน และไม่ระบุหมู่ จำนวน 1 คน/,
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('says that it loads, that it failed and that there is nothing yet', async () => {
    request.mockRejectedValueOnce(new Error('ระบบไม่ตอบ'));
    request.mockResolvedValueOnce(makePopulation({ people: 0 }));
    renderTab();
    expect(screen.getByRole('status')).toHaveTextContent('กำลังโหลดข้อมูลประชากรในทะเบียน');
    expect(await screen.findByRole('alert')).toHaveTextContent('ระบบไม่ตอบ');
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByText(/ยังไม่มีรายละเอียดของประชากรในทะเบียน/)).toBeInTheDocument();
  });
});
