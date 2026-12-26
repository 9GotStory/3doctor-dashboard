import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from '@/lib/api';
import { downloadExcel } from '@/lib/excel';
import type { PersonalVulnerableResponse } from '@/types/api';
import { makeCounts, makeVulnerable } from './test-fixtures';
import { parsePlace, type PlaceView } from './view';
import { VulnerableTab } from './vulnerable-tab';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

vi.mock('@/lib/excel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/excel')>()),
  downloadExcel: vi.fn(),
}));

const onOpenList = vi.fn();
const history = vi.fn();
let request: MockInstance<typeof api.getPersonalVulnerable>;

/** Stands in for the page, which keeps the view in the URL. */
function Harness() {
  const [place, setPlace] = useState<PlaceView>(parsePlace(new URLSearchParams()));
  return (
    <VulnerableTab
      place={place}
      onPlaceChange={(change, step) => {
        history(step);
        setPlace((old) => ({ ...old, ...change }));
      }}
      onOpenList={onOpenList}
    />
  );
}

async function open(data: PersonalVulnerableResponse = makeVulnerable()) {
  request.mockResolvedValue(data);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Harness />
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: 'ผู้ที่ติดบ้านหรือติดเตียงมีผู้ดูแลครบหรือไม่' });
  return userEvent.setup();
}

beforeEach(() => {
  request = vi.spyOn(api, 'getPersonalVulnerable');
});

afterEach(() => {
  vi.clearAllMocks();
});

const DEPENDENT = { detailState: 'synced', elderlyGroup: 'homebound_or_bedridden' };

describe('VulnerableTab', () => {
  it('opens a list for each number that a button shows', async () => {
    const user = await open();
    const links: Array<[string, Record<string, string>]> = [
      ['ดูรายชื่อผู้ที่ยังมีหมอไม่ครบ 3 คน 40 คน', { ...DEPENDENT, doctorGap: 'missing_any' }],
      ['ดูรายชื่อผู้ที่อยู่คนเดียวตามทะเบียน 25 คน', { ...DEPENDENT, livingAlone: '1' }],
      ['ดูรายชื่อทั้งหมด 100 คน', DEPENDENT],
      ['ดูรายชื่อผู้ที่อยู่ในบ้านซึ่งไม่มีบันทึกสมาชิก อสค. 64 คน', { ...DEPENDENT, homeWithoutOsk: '1' }],
      [
        'ดูรายชื่อผู้ที่มีอายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียน 30 คน',
        { detailState: 'synced', ageBand: '80-up', livingAlone: '1' },
      ],
      [
        'ดูรายชื่อผู้สูงอายุที่อยู่คนเดียวตามทะเบียนทั้งหมด 300 คน',
        { detailState: 'synced', ageBand: '60-up', livingAlone: '1' },
      ],
    ];
    for (const [name, filters] of links) {
      await user.click(screen.getByRole('button', { name }));
      expect(onOpenList, name).toHaveBeenLastCalledWith(filters);
    }
  });

  it('gives what they have as shares and head counts', async () => {
    await open();
    const rows = within(
      screen.getByRole('list', { name: 'ผู้ที่ติดบ้านหรือติดเตียง 100 คนมีสิ่งต่อไปนี้กี่คน' }),
    ).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'มีหมอคนที่ 1 (อสม.)ร้อยละ 99.0 99 คน',
      'มีผู้อื่นในบ้านตามทะเบียนร้อยละ 70.0 70 คน',
      'มีหมอครบ 3 คนร้อยละ 60.0 60 คน',
      'มีบันทึกโรคประจำตัวร้อยละ 32.0 32 คน',
      'มีเบอร์โทรศัพท์ที่ใช้ได้ร้อยละ 6.0 6 คน',
    ]);
  });

  it('gives head counts only for fewer than ten people', async () => {
    await open(makeVulnerable({ district: makeCounts({ people: 50, homebound: 9 }) }));
    const list = screen.getByRole('list', { name: /9 คนมีสิ่งต่อไปนี้กี่คน/ });
    expect(list).not.toHaveTextContent('ร้อยละ');
  });

  it('goes from a unit to its villages and to a list', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: /^รพ\.สต\.บ้านหนึ่ง/ }));
    expect(history).toHaveBeenLastCalledWith('push');
    const unit = screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    expect(unit).toHaveValue('GA1');
    expect(unit).toHaveFocus();

    const villages = () =>
      within(screen.getByRole('list', { name: /จำแนกตามหมู่บ้าน/ })).getAllByRole('listitem');
    expect(villages()).toHaveLength(15);
    await user.click(screen.getByRole('button', { name: 'แสดงหมู่บ้านทั้งหมด' }));
    expect(villages()).toHaveLength(17);
    // Nobody can be listed by a missing หมู่
    expect(within(villages().at(-1)!).queryByRole('button')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^หมู่ที่ 1 บ้านตัวอย่าง/ }));
    expect(onOpenList).toHaveBeenLastCalledWith({ ...DEPENDENT, village: 'บ้านกลาง|1' });
    await user.click(
      screen.getByRole('button', {
        name: 'ดูรายชื่อผู้ที่ติดบ้านหรือติดเตียงของ รพ.สต.บ้านหนึ่ง 50 คน',
      }),
    );
    expect(onOpenList).toHaveBeenLastCalledWith({ ...DEPENDENT, hospcode: 'GA1' });
  });

  it('opens the list of a unit whose people are in no village', async () => {
    const user = await open();
    await user.selectOptions(screen.getByRole('combobox', { name: 'กลุ่มที่แสดง' }), 'incomplete');
    await user.click(screen.getByRole('button', { name: /^รพ\.สอง/ }));
    expect(onOpenList).toHaveBeenLastCalledWith({
      ...DEPENDENT,
      doctorGap: 'missing_any',
      hospcode: 'GA3',
    });
    expect(screen.getByText(/ผู้ที่ติดบ้านหรือติดเตียงซึ่งยังมีหมอไม่ครบ 3 คนมี 40 คน/)).toBeInTheDocument();
  });

  it('keeps the list of a unit whose people are in no village, also in the view of villages', async () => {
    const user = await open();
    await user.selectOptions(screen.getByRole('combobox', { name: 'กลุ่มที่แสดง' }), 'incomplete');
    await user.click(screen.getByRole('button', { name: 'รายหมู่บ้าน' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'หน่วยบริการ' }), 'GA3');
    expect(screen.getByText(/^3 คนมีที่อยู่ในทะเบียนไม่ตรงกับหมู่บ้านใด/)).toBeInTheDocument();
    expect(screen.queryByText(/ในพื้นที่ที่เลือก/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^ดูรายชื่อ.*ของ รพ\.สอง 3 คน$/ }));
    expect(onOpenList).toHaveBeenLastCalledWith({
      ...DEPENDENT,
      doctorGap: 'missing_any',
      hospcode: 'GA3',
    });
  });

  it('names the group without a unit when a measure finds nobody in it', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'รายหมู่บ้าน' }));
    const unit = screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    await user.selectOptions(unit, '__UNASSIGNED__');
    await user.selectOptions(screen.getByRole('combobox', { name: 'กลุ่มที่แสดง' }), 'noOsk');
    expect(unit).toHaveDisplayValue('ยังระบุหน่วยบริการไม่ได้');
    expect(screen.getByText(/^ไม่พบ.*ในพื้นที่ที่เลือก$/)).toBeInTheDocument();
  });

  it('gives the totals per unit and per tambon, with a file that holds nothing else', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'ตารางสรุป' }));
    const names = () =>
      screen.queryAllByRole('button', { name: /^ดูรายชื่อ ของ/ }).map((button) => button.textContent);
    expect(names()).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'ดูรายชื่อ ของ รพ.สอง' }));
    expect(onOpenList).toHaveBeenLastCalledWith({ detailState: 'synced', hospcode: 'GA3' });

    await user.type(screen.getByRole('searchbox', { name: 'ค้นหา' }), 'รพ.สต.');
    expect(names()).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'ดาวน์โหลดสรุปยอดเป็น Excel' }));
    await waitFor(() => expect(downloadExcel).toHaveBeenCalledOnce());
    const [rows, file] = vi.mocked(downloadExcel).mock.calls[0]!;
    expect(file).toMatch(/^personal_summary_unit_\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0]!)).toEqual([
      'ลำดับ',
      'รหัสหน่วยบริการ',
      'หน่วยบริการ',
      'ประชากรในทะเบียน (คน)',
      'อายุ 60 ปีขึ้นไป (คน)',
      'ติดเตียง (คน)',
      'ติดบ้าน (คน)',
      'ติดบ้านหรือติดเตียงและมีหมอไม่ครบ (คน)',
      'อายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียน (คน)',
      'สมาชิก อสค. (คน)',
      'ยังไม่มีหมอคนที่ 1 (คน)',
      'ยังไม่มีหมอคนที่ 2 (คน)',
      'ยังไม่มีหมอคนที่ 3 (คน)',
    ]);

    await user.click(screen.getByRole('button', { name: 'รายตำบล' }));
    // The search belongs to the table of before, and a missing tambon has no list
    expect(names()).toEqual(['ดูรายชื่อ ของ ต.บ้านกลาง', 'ดูรายชื่อ ของ ต.หัวเมือง']);
    await user.click(screen.getByRole('button', { name: 'ดูรายชื่อ ของ ต.หัวเมือง' }));
    expect(onOpenList).toHaveBeenLastCalledWith({ detailState: 'synced', tambon: 'หัวเมือง' });
    await user.type(screen.getByRole('searchbox', { name: 'ค้นหา' }), 'ไม่มีตำบลนี้');
    expect(screen.getByText('ไม่พบตำบลที่ตรงกับคำค้น')).toBeInTheDocument();
  });

  it('always shows what living alone means', async () => {
    await open();
    expect(
      screen.getByText(/“อยู่คนเดียวตามทะเบียน” หมายถึงไม่มีผู้อื่นในทะเบียน 3 หมอ.*ไม่ใช่ข้อสรุป/),
    ).toHaveTextContent('ไม่รวมผู้สูงอายุ 50 คน');
  });

  it('says that it loads, that it failed and that there is nothing yet', async () => {
    request.mockRejectedValueOnce(new Error('ระบบไม่ตอบ'));
    request.mockResolvedValueOnce(makeVulnerable({ district: makeCounts() }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Harness />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('กำลังโหลดข้อมูลกลุ่มเปราะบาง');
    expect(await screen.findByRole('alert')).toHaveTextContent('ระบบไม่ตอบ');
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }));
    expect(await screen.findByText(/ยังไม่มีรายละเอียดของประชากรในทะเบียน/)).toBeInTheDocument();
  });
});
