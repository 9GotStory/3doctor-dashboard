import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from '@/lib/api';
import type { PersonalCompletenessResponse } from '@/types/api';
import { CompletenessTab } from './completeness-tab';
import { makeCompleteness } from './test-fixtures';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const onOpenList = vi.fn();
let request: MockInstance<typeof api.getPersonalCompleteness>;

function renderTab(data: PersonalCompletenessResponse = makeCompleteness()) {
  request.mockResolvedValue(data);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CompletenessTab onOpenList={onOpenList} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  request = vi.spyOn(api, 'getPersonalCompleteness');
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('CompletenessTab', () => {
  it('gives each field its share and the count behind it', async () => {
    renderTab();
    const rows = within(
      await screen.findByRole('list', { name: 'ร้อยละของประชากรในทะเบียนที่มีข้อมูลในแต่ละช่อง' }),
    ).getAllByRole('listitem');
    expect(rows).toHaveLength(8);
    expect(rows.at(-1)).toHaveTextContent('เบอร์โทรศัพท์ที่ใช้ได้66 จาก 1,000 คน 6.6%');
  });

  it('opens the list from a cell by keyboard, and underlines only such cells', async () => {
    const user = userEvent.setup();
    renderTab();
    const cell = await screen.findByRole('button', {
      name: 'รพ.สอง ไม่มีหมอคนที่ 2 (รพ.สต.) 75% จำนวน 591 จาก 791 คน ดูรายชื่อ',
    });
    expect(within(cell).getByText('75%')).toHaveClass('underline');
    cell.focus();
    await user.keyboard('{Enter}');
    expect(onOpenList).toHaveBeenCalledWith({
      hospcode: 'GA3',
      detailState: 'synced',
      doctorGap: 'missing_doctor2',
    });

    const table = within(screen.getByRole('table', { name: /ยังไม่มีข้อมูลแต่ละช่อง/ }));
    for (const plain of [/^รพ\.สอง ไม่มีบันทึกโรคประจำตัว/, /^รพ\.สอง บ้านที่ไม่มีบันทึก/]) {
      expect(table.queryByRole('button', { name: plain })).not.toBeInTheDocument();
      expect(table.getByText(plain).parentElement?.querySelector('.underline')).toBeNull();
    }
    expect(
      table.getByText('รพ.สอง บ้านที่ไม่มีบันทึกสมาชิก อสค. 94% จำนวน 290 จาก 310 หลัง'),
    ).toBeInTheDocument();
  });

  it('counts people in a small unit, and says when nobody should have the field', async () => {
    renderTab();
    const small = within(await screen.findByRole('row', { name: /^สสช\.บ้านสี่/ }));
    expect(
      small.getByRole('button', { name: /ไม่มีหมอคนที่ 2 \(รพ\.สต\.\) 4 จาก 5 คน/ }),
    ).toBeInTheDocument();
    expect(small.getByText(/ยังไม่ได้จัดกลุ่ม ไม่มีผู้ที่มีอายุในช่วงนี้$/)).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /บ้านเจ็ด/ })).not.toBeInTheDocument();
  });

  it('keeps the cautions in the closed notes', async () => {
    renderTab();
    const note = await screen.findByText(/^ข้อมูลโรคประจำตัวใช้บอกความชุกของโรคไม่ได้|ใช้บอกความชุก/);
    expect(note.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText(/^ระบบเก็บเฉพาะสถานะล่าสุด/)).toBeInTheDocument();
  });
});
