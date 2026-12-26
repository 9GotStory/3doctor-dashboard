import { NCDS_STATUS_COLUMNS, countByCitizensScreened, type VolunteerCare } from '@shared/index';
import { describe, expect, it } from 'vitest';
import type { CareByRecord } from './care';
import { buildNotes } from './notes';
import { makeCare, makeCitizens, makeVolunteer } from './test-fixtures';
import type { NcdsRecord } from './types';
import { summarizeUnits } from './units';

const screened = (count: number) => ({
  [NCDS_STATUS_COLUMNS[1]]: `ดำเนินการสำเร็จ (${count} คน)`,
});
const LAST_YEAR = {
  budgetYear: '2569',
  total: 4,
  itemsDone: [4, 4, 3, 3, 2, 2],
  citizens: makeCitizens({ 10: 2 }, 2),
  complete: 2,
  completeStillListed: 2,
  completeNotStarted: 1,
};

function notesOf(
  entries: Array<[NcdsRecord, VolunteerCare | null]>,
  overrides: Partial<Parameters<typeof buildNotes>[0]> = {},
) {
  const records = entries.map(([record]) => record);
  return buildNotes({
    records,
    ...summarizeUnits(records),
    citizens: countByCitizensScreened(records),
    lastYear: null,
    careOf: new Map(entries) as CareByRecord,
    isCareEmpty: false,
    registryUpdatedAt: '24/12/2569 03:20:11',
    budgetYear: '2570',
    isRunning: true,
    ...overrides,
  }).join('\n');
}

describe('buildNotes of the NCDs tab (#162)', () => {
  it('keeps every caution about the people in care', () => {
    const notes = notesOf([
      [makeVolunteer('010000', screened(4)), makeCare({ oskMembers: 1 })],
      [makeVolunteer('010000'), makeCare()],
      [makeVolunteer('000000', { unit_code: '90002', สังกัดหน่วยบริการ: 'รพ.สต.ข' }), null],
    ]);
    expect(notes).toContain('หมอคนที่ 1 ในทะเบียน 3 หมอ');
    expect(notes).toContain('ข้อมูลวันที่ 24 ธ.ค. 2569 เวลา 03.20 น.');
    expect(notes).toContain('ได้ 2 จาก 3 คน อีก 1 คนจึงไม่อยู่ในการเทียบ');
    expect(notes).toContain('ผู้ที่มีอายุ 35 ปีขึ้นไป');
    expect(notes).toContain('เกินร้อยละ 100 ได้');
    expect(notes).toContain('ไม่รวม อสม. 1 คนที่ข้อมูลไม่ได้ระบุจำนวนประชาชน');
    expect(notes).toContain('ไม่รวม อสม. 2 คนที่ข้อมูลไม่พอให้เทียบ');
    expect(notes).toContain('อาจสร้าง อสค. แล้ว แต่ยังไม่ได้บันทึกในระบบ 3 หมอ');
    expect(notes).toContain('กลุ่มที่มี อสม. ไม่ถึง 10 คน');
    expect(notes).toContain('ไม่มีกราฟรายหมู่บ้านของ รพ.สต.ข');
  });

  it('tells last year, a missing year and a year still loading apart', () => {
    const entries: Parameters<typeof notesOf>[0] = [[makeVolunteer('000000'), makeCare()]];
    const loaded = notesOf(entries, { lastYear: LAST_YEAR });
    expect(loaded).toContain('มี 1 คนที่ปีนี้ยังไม่เริ่มงาน');
    expect(loaded).toContain('ปีงบประมาณ 2569 มี อสม. 2 คนที่คัดกรองประชาชนแล้ว แต่ข้อมูลไม่ได้ระบุ');
    expect(notesOf(entries)).toContain('ไม่มีข้อมูลของปีงบประมาณ 2569 ให้เทียบ');
    expect(notesOf(entries, { lastYear: undefined })).not.toContain('2569 ให้เทียบ');
  });

  it('says why the panels about the people in care are missing', () => {
    const entries: Parameters<typeof notesOf>[0] = [[makeVolunteer('000000'), null]];
    expect(notesOf(entries)).toContain('ยังจับคู่ อสม. ของพื้นที่นี้กับฐานข้อมูล อสม. ไม่ได้');
    expect(notesOf(entries, { careOf: null, isCareEmpty: true })).toContain(
      'ฐานข้อมูล อสม. ยังไม่มีข้อมูลของพื้นที่นี้',
    );
    // A failed load is on the page itself
    expect(notesOf(entries, { careOf: null })).not.toMatch(/ไม่แสดง|จับคู่/);
  });

  it('names those whose sex or unit is unknown', () => {
    const notes = notesOf([
      [makeVolunteer('000000', { คำนำหน้า: 'ส.ต.' }), null],
      [makeVolunteer('000000', { unit_code: undefined }), null],
    ]);
    expect(notes).toContain('ไม่รวม อสม. 1 คนที่คำนำหน้าชื่อไม่ได้บอกเพศ');
    expect(notes).toContain('อสม. 1 คนยังไม่ทราบหน่วยบริการ');
  });

  it('speaks of no pace for a year that has ended, and is empty without data', () => {
    const notes = notesOf([[makeVolunteer('000000'), makeCare()]], {
      budgetYear: '2569',
      isRunning: false,
    });
    expect(notes).not.toMatch(/เส้นวันนี้|ปีนี้|ยังไม่เริ่ม/);
    expect(notes).toContain('ฐานข้อมูล อสม. เป็นข้อมูลปัจจุบัน');
    expect(notesOf([])).toBe('');
  });
});
