import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { downloadExcel } from '@/lib/excel';
import { makeWait } from './test-fixtures';
import { downloadVillageSheet, downloadVolunteerSheet } from './work-sheets';

vi.mock('@/lib/excel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/excel')>()),
  downloadExcel: vi.fn(),
}));

const area = { budgetYear: '2570', tambons: ['บ้านกลาง'], units: [] };
const row = (name: string, unit_code?: string) => ({
  'ชื่อ-นามสกุล': name,
  ...(unit_code && { unit_code }),
});

afterEach(() => vi.clearAllMocks());

describe('work sheets', () => {
  it('collects every page', async () => {
    const wait = vi
      .spyOn(api, 'getElderlyWait')
      .mockResolvedValueOnce(makeWait({ records: [row('ก', '90001')], pages: 2 }))
      .mockResolvedValueOnce(makeWait({ records: [row('ข', '90001')], page: 2, pages: 2 }));
    await downloadVolunteerSheet(area, { unitCode: '90001', screenerHash: 'a'.repeat(32) });
    expect(wait.mock.calls.map(([query]) => [query.page, query.units])).toEqual([
      [1, ['90001']],
      [2, ['90001']],
    ]);
    expect(vi.mocked(downloadExcel).mock.lastCall?.[0]).toHaveLength(2);
  });

  it('keeps people of other units out of the sheet of those without a unit', async () => {
    vi.spyOn(api, 'getElderlyWait').mockResolvedValue(
      makeWait({ records: [row('ก', '90001'), row('ข')] }),
    );
    await downloadVillageSheet(area, { unitCode: '', tambon: 'บ้านกลาง', villageNo: 1 });
    expect(vi.mocked(downloadExcel).mock.lastCall?.[0]).toEqual([row('ข')]);
  });

  it('refuses to save an empty file', async () => {
    vi.spyOn(api, 'getElderlyWait').mockResolvedValue(makeWait({ records: [], pages: 0 }));
    await expect(
      downloadVillageSheet(area, { unitCode: '90001', tambon: 'บ้านกลาง', villageNo: 1 }),
    ).rejects.toThrow('ไม่พบรายชื่อ');
    expect(downloadExcel).not.toHaveBeenCalled();
  });
});
