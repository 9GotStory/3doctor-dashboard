import { describe, expect, it } from 'vitest';
import { buildNotes } from './notes';
import { makeRegistry, makeSummary, makeTotal } from './test-fixtures';

const quality = {
  repeatedScreened: 0,
  repeatedWaiting: 0,
  onBothLists: 0,
  withoutUnit: 0,
  riskWithoutDimension: 0,
  withoutDimensionResult: 0,
};

describe('notes about the data (ADR-0020)', () => {
  it('counts only the defects that exist', () => {
    const clean = buildNotes(makeTotal(), makeSummary()).join('\n');
    expect(clean).not.toMatch(/ซ้ำ|ระบุหน่วยบริการไม่ได้|ไม่ทราบผล/);
    const notes = buildNotes(
      makeTotal({ quality: { ...quality, repeatedWaiting: 3, onBothLists: 2, withoutUnit: 5 } }),
      makeSummary(),
    ).join('\n');
    expect(notes).toContain('บัญชีรอคัดกรองมีชื่อซ้ำ 3 รายการ มี 2 คนที่อยู่ในทั้งสองบัญชี ยอดรวม 100 คน');
    expect(notes).toContain('ผู้ที่คัดกรองแล้ว 5 คนยังระบุหน่วยบริการไม่ได้');
  });

  it('says how age is counted and when both sources were refreshed', () => {
    const notes = buildNotes(makeTotal({ registry: makeRegistry() }), makeSummary()).join('\n');
    expect(notes).toContain('อายุนับจากปี พ.ศ. 2569');
    expect(notes).toContain('ปรับปรุงล่าสุดเมื่อ 24 ธ.ค. 2569 เวลา 08.04 น.');
    expect(notes).toContain('ปรับปรุงล่าสุดเมื่อ 24 ธ.ค. 2569 เวลา 03.20 น.');
    expect(notes).toContain('ผู้สูงอายุ 5 คนยังเทียบกับฐานข้อมูลนี้ไม่ได้');
  });

  it('says so when the registry is missing', () => {
    const notes = buildNotes(makeTotal(), makeSummary({ registryStatus: 'failed' })).join('\n');
    expect(notes).toContain('โหลดฐานข้อมูล อสม. ไม่สำเร็จ จึงไม่ทราบกลุ่มศักยภาพ');
  });
});
