import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from '@/lib/api';
import type { PersonalDoctorsResponse } from '@/types/api';
import { DoctorsTab } from './doctors-tab';
import { makeCombinations, makeDoctors, makeVolunteer, makeVolunteers } from './test-fixtures';
import { parseVolunteers, type VolunteerView } from './view';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const onOpenList = vi.fn();
let request: MockInstance<typeof api.getPersonalDoctors>;
let listRequest: MockInstance<typeof api.getPersonalVolunteers>;

/** Keeps the view as the URL of the page does. */
function Tab({ start }: { start: Partial<VolunteerView> }) {
  const [view, setView] = useState({ ...parseVolunteers(new URLSearchParams()), ...start });
  return (
    <DoctorsTab
      view={view}
      onViewChange={(change) => setView({ ...view, ...change })}
      onOpenList={onOpenList}
    />
  );
}

function renderTab(start: Partial<VolunteerView> = {}) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Tab start={start} />
    </QueryClientProvider>,
  );
}

async function open(
  data: PersonalDoctorsResponse = makeDoctors(),
  start: Partial<VolunteerView> = {},
) {
  request.mockResolvedValue(data);
  renderTab(start);
  await screen.findByRole('heading', { name: 'ประชากรที่มีหมอครบ 3 คน' });
}

const readRows = (element: HTMLElement) =>
  within(element)
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));

beforeEach(() => {
  request = vi.spyOn(api, 'getPersonalDoctors');
  listRequest = vi
    .spyOn(api, 'getPersonalVolunteers')
    .mockResolvedValue(makeVolunteers([makeVolunteer()]));
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('DoctorsTab', () => {
  it('opens the people without one doctor in one unit', async () => {
    await open();
    const table = screen.getByRole('table', { name: /ยังไม่มีหมอแต่ละคน/ });
    expect(within(table).getAllByRole('row')).toHaveLength(8);

    await userEvent.click(
      within(table).getByRole('button', {
        name: 'รพ.สอง ยังไม่มีหมอคนที่ 3 80% จำนวน 240 จาก 300 คน ดูรายชื่อ',
      }),
    );
    expect(onOpenList).toHaveBeenLastCalledWith({
      detailState: 'synced',
      hospcode: 'GA3',
      doctorGap: 'missing_doctor3',
    });

    // Few people: a count without a share. Nobody: nothing to open.
    const small = within(within(table).getByRole('row', { name: /สสช\.บ้านสี่/ }));
    expect(small.getAllByRole('button')).toHaveLength(1);
    expect(small.getByRole('button', { name: /คนที่ 3 จำนวน 4 จาก 5 คน/ })).toHaveTextContent(
      /^4 คน$/,
    );
  });

  it('has no chart of gaps when there are none', async () => {
    await open(makeDoctors({ combinations: makeCombinations({ 111: 1000 }) }));
    expect(screen.getByText('ประชากรในทะเบียน 1,000 คน มีหมอครบ 3 คนทุกคน')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /ยังไม่มีหมอแต่ละคน/ })).not.toBeInTheDocument();
  });

  it('gives the histograms in figures, says what is dark, and never rates a volunteer', async () => {
    await open();
    const people = readRows(
      screen.getByRole('table', { name: 'จำนวนประชากรในทะเบียนที่ อสม. หนึ่งคนดูแล' }),
    );
    expect(people[0]).toEqual(['1 ถึง 4 คน', '5']);
    expect(people.at(-1)).toEqual(['50 คนขึ้นไป', '2']);
    expect(
      readRows(screen.getByRole('table', { name: 'จำนวนหลังคาเรือนในทะเบียนที่ อสม. หนึ่งคนดูแล' })),
    ).toHaveLength(8);
    expect(screen.getByText('ดูแล 30 คนขึ้นไป (อสม. 8 คน)')).toBeInTheDocument();
    expect(screen.getByText('อย่างน้อยครึ่งหนึ่งดูแลไม่เกิน 9 หลังคาเรือน')).toBeInTheDocument();
    expect(screen.getByText(/^ไม่มีเกณฑ์ว่า.*เปรียบเทียบเท่านั้น/)).toBeInTheDocument();
    expect(listRequest).not.toHaveBeenCalled();
  });

  it('switches to the volunteers by name, each with the list of their people', async () => {
    await open();
    listRequest.mockResolvedValue(
      makeVolunteers([
        makeVolunteer(),
        makeVolunteer({
          key: 'b'.repeat(32),
          name: 'นายเมฆ ตัวอย่าง',
          unitKey: '',
          unitLabel: 'ยังระบุหน่วยบริการไม่ได้',
          villages: [
            { villageNo: 0, villageName: '', people: 3 },
            { villageNo: 2, villageName: 'บ้านสอง', people: 1 },
          ],
          people: 4,
          age: null,
        }),
      ]),
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'รายชื่อ อสม.' }));

    const list = await screen.findByRole('table', {
      name: 'รายชื่อ อสม. และจำนวนประชากรในทะเบียนที่ดูแล',
    });
    const [dao, mek] = readRows(list);
    expect(dao!.slice(0, 8)).toEqual([
      'นางดาว ตัวอย่างรพ.สต.บ้านหนึ่ง',
      'หมู่ที่ 5 บ้านตัวอย่าง ต.บ้านกลาง',
      '63',
      '72',
      '21',
      '12',
      '2',
      '1',
    ]);
    expect(mek!.slice(0, 3)).toEqual([
      'นายเมฆ ตัวอย่างยังระบุหน่วยบริการไม่ได้',
      'ไม่ระบุหมู่ ต.บ้านกลางและหมู่บ้านอื่นอีก 1 แห่ง',
      'ไม่ทราบอายุ',
    ]);
    expect(screen.queryByRole('table', { name: /หนึ่งคนดูแล/ })).not.toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: /ดูรายชื่อ ประชากรที่ นางดาว/ }));
    expect(onOpenList).toHaveBeenLastCalledWith({
      detailState: 'synced',
      volunteer: 'a'.repeat(32),
    });
  });

  it('filters and pages the volunteers', async () => {
    listRequest.mockResolvedValue(makeVolunteers([makeVolunteer()], { total: 120, pages: 3 }));
    await open(makeDoctors(), { show: 'list' });
    const user = userEvent.setup();
    expect(await screen.findByText('หน้าที่ 1 จาก 3 หน้า')).toBeInTheDocument();
    expect(listRequest).toHaveBeenLastCalledWith({ page: '1' });

    await user.click(screen.getByRole('button', { name: 'หน้าถัดไป' }));
    expect(listRequest).toHaveBeenLastCalledWith({ page: '2' });

    // A filter starts from the first page again
    const units = screen.getByRole('combobox', { name: 'หน่วยบริการ' });
    expect(within(units).queryByRole('option', { name: 'รพ.สต.บ้านเจ็ด' })).not.toBeInTheDocument();
    await user.selectOptions(units, 'รพ.สอง');
    expect(listRequest).toHaveBeenLastCalledWith({ page: '1', hospcode: 'GA3' });

    listRequest.mockResolvedValue(makeVolunteers([]));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'แสดง' }),
      'อสม. ที่ดูแลผู้ที่ติดบ้านหรือติดเตียงตั้งแต่ 2 คนขึ้นไป',
    );
    expect(listRequest).toHaveBeenLastCalledWith({
      page: '1',
      hospcode: 'GA3',
      load: 'dependents2',
    });
    expect(await screen.findByText(/ไม่พบ อสม\. ที่ตรงกับเงื่อนไข/)).toBeInTheDocument();
  });

  it('says why the volunteers cannot be shown, and tries again', async () => {
    listRequest.mockRejectedValue(new Error('ระบบขัดข้อง'));
    await open(makeDoctors(), { show: 'list' });
    expect(await screen.findByText('ระบบขัดข้อง')).toBeInTheDocument();
    listRequest.mockResolvedValue(makeVolunteers([makeVolunteer()]));
    await userEvent.click(screen.getByRole('button', { name: /ลองใหม่/ }));
    expect(await screen.findByText('นางดาว ตัวอย่าง')).toBeInTheDocument();
  });

  it('does not take an unknown load for all volunteers', async () => {
    listRequest.mockRejectedValue(new Error('load is invalid'));
    await open(makeDoctors(), { show: 'list', load: 'people3' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/เงื่อนไขที่ระบบไม่รู้จัก โปรดเลือก/);
    expect(listRequest).toHaveBeenLastCalledWith({ page: '1', load: 'people3' });
    expect(screen.getByRole('combobox', { name: 'แสดง' })).toHaveDisplayValue('เงื่อนไขที่ระบบไม่รู้จัก');
  });

  it('says how ages are matched also when none is known', async () => {
    const data = makeDoctors();
    await open({ ...data, volunteers: { ...data.volunteers, unknownAge: 40 } });
    expect(screen.getByText(/ไม่ทราบอายุของ อสม\. 40 คน/)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /ช่วงอายุ/ })).not.toBeInTheDocument();
  });

  it('leaves volunteers of unknown age out of the shares and says how many they are', async () => {
    await open();
    const units = screen.getByRole('list', { name: /ของ อสม\. ที่มีอายุ 60 ปีขึ้นไป/ });
    expect(
      within(units)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'รพ.สต.บ้านหนึ่ง6 จาก 12 คน 50.0%',
      'รพ.สอง3 จาก 12 คน 25.0%',
      'รพ.สต.บ้านสอง3 จาก 8 คน',
      'ยังระบุหน่วยบริการไม่ได้ไม่ทราบอายุ',
    ]);
    expect(screen.getByText(/ไม่ทราบอายุของ อสม\. 8 คน.*จึงไม่นับในสัดส่วน/)).toBeInTheDocument();
  });

  it('shows fifteen names of doctor 2 first', async () => {
    const [doctor] = makeDoctors().doctor2;
    await open(
      makeDoctors({
        doctor2: Array.from({ length: 17 }, (_, i) => ({
          ...doctor!,
          name: `หมอสอง สมมุติ ${i}`,
          people: 400 - i,
        })),
      }),
    );
    const bars = screen.getByRole('list', { name: /หมอคนที่ 2 แต่ละคนดูแล/ });
    expect(within(bars).getAllByRole('listitem')).toHaveLength(15);
    expect(within(bars).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('แสดงรายชื่อ 15 ชื่อแรก จากทั้งหมด 17 ชื่อ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'แสดงรายชื่อทั้งหมด' }));
    expect(within(bars).getAllByRole('listitem')).toHaveLength(17);
  });

  it('reads well for a registry without the names of doctors', async () => {
    const data = makeDoctors();
    await open({
      ...data,
      doctor2: [],
      doctor3: [],
      volunteers: { ...data.volunteers, total: 0, unknownAge: 0, units: [] },
    });
    expect(screen.getByText('ทะเบียนไม่มีชื่อหมอคนที่ 1 (อสม.)')).toBeInTheDocument();
    expect(screen.getByText('ทะเบียนไม่มีชื่อหมอคนที่ 2 และหมอคนที่ 3')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'มุมมองของ อสม.' })).not.toBeInTheDocument();
  });

  it('waits for the details of the registry', async () => {
    request.mockResolvedValue(makeDoctors({ people: 0 }));
    renderTab();
    expect(await screen.findByText(/ยังไม่มีรายละเอียดของประชากรในทะเบียน/)).toBeInTheDocument();
  });
});
