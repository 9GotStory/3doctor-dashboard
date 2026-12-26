import { describe, expect, it } from 'vitest';
import { buildNotes } from './notes';
import { getFiscalYearProgress } from './pace';
import { makeUnitRow } from './test-fixtures';
import type { DashboardOverviewResponse } from '@/types/api';

const NOW = new Date('2026-12-24T09:00:00+07:00');
const unmapped = { ...makeUnitRow('', { elderlyWait: 7, ncdsTotal: 2 }), isUnmapped: true };
const notesOf = (budgetYear: string, units: DashboardOverviewResponse['units']) =>
  buildNotes(
    {
      units,
      totals: { villageCount: 85, ncdsTotal: 1200, carbTotal: 1200 },
    } as DashboardOverviewResponse,
    getFiscalYearProgress(budgetYear, NOW),
  ).join('\n');

describe('buildNotes of the Overview tab (#162)', () => {
  it('keeps the cautions about pace, averages and rows without a unit', () => {
    const notes = notesOf('2570', [unmapped]);
    expect(notes).toContain('ไม่ใช่เป้าหมายที่ทางการกำหนด');
    expect(notes).toContain('โดยถือว่างานกระจายเท่ากันตลอดปี');
    expect(notes).toContain('ค่าเฉลี่ยของ 6 รายการ');
    expect(notes).toContain('85 หมู่บ้าน และ อสม. 1,200 คน');
    expect(notes).toContain('ผู้สูงอายุที่รอคัดกรอง 7 คน และ อสม. ในงาน NCDs 2 คน ที่ยังไม่ทราบหน่วยบริการ');
  });

  it('leaves out what only explains several units when one is on view (#173)', () => {
    const several = notesOf('2570', [makeUnitRow('A', {}), makeUnitRow('B', {})]);
    const one = notesOf('2570', [makeUnitRow('A', {}), unmapped]);
    expect(several).toMatch(/รอคัดกรองมากที่สุด[^]*สสอ\.สอง/);
    expect(one).not.toMatch(/รอคัดกรองมากที่สุด|สสอ\.สอง/);
    expect(one).toContain('ที่ยังไม่ทราบหน่วยบริการ');
    expect(notesOf('2569', [makeUnitRow('A', {}), unmapped])).toContain('ผู้สูงอายุที่ไม่ได้คัดกรอง 7 คน');
  });

  it('says nothing of today in a past year, or of rows that all have a unit', () => {
    expect(notesOf('2569', [])).not.toMatch(/วันนี้|ยังไม่ทราบ/);
  });
});
