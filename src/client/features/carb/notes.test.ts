import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import type { CarbSummaryResponse } from '@/types/api';
import { buildNotes } from './notes';
import { makeHeadCounts, makeSummary, makeTotal } from './test-fixtures';

const running = getFiscalYearProgress('2570', new Date('2026-12-24T05:00:00Z'));
const ended = getFiscalYearProgress('2569', new Date('2026-12-24T05:00:00Z'));
const notesOf = (data: CarbSummaryResponse, year = running) =>
  buildNotes(data, year, [], []).join('\n');

describe('buildNotes of the CARB tab (#162)', () => {
  it('says what the today line, the population and the units leave open', () => {
    const notes = notesOf(makeSummary());
    expect(notes).toContain('ไม่ใช่เป้าหมายที่ทางการกำหนด');
    expect(notes).toContain('ในจำนวนนี้ยังอยู่ในบัญชีของปีนี้ 60 คน และมี 45 คนที่ปีนี้ยังไม่เริ่มนับคาร์บ');
    expect(notes).toContain('24 ธ.ค. 2569 เวลา 03.20 น. นับทุกวัย');
    expect(notes).toContain('สัดส่วนจึงเกิน 100% ได้');
    expect(notes).toContain('ยังจับคู่ อสม. ของพื้นที่นี้กับทะเบียน 3 หมอไม่ได้');
    expect(notes).toContain('อสม. 100 คนยังไม่ทราบหน่วยบริการ');
  });

  it('names work without a head count, in both years', () => {
    const notes = notesOf(
      makeSummary({
        total: makeTotal({
          unstated: 4,
          // 72 were done last year, and two of them state no head count
          citizensLastYear: makeHeadCounts({ 0: 8, 14: 30, 22: 40 }),
        }),
      }),
    );
    expect(notes).toContain('อสม. 4 คนนับคาร์บให้ประชาชนโดยไม่ได้ระบุจำนวน');
    expect(notes).toContain('ปีงบประมาณ 2569 มี อสม. 2 คนที่ไม่ได้ระบุจำนวนประชาชน');
    expect(notes).toContain('ไม่ควรเทียบความสูงของแท่งข้ามปี');
  });

  it('speaks of no pace for a year that has ended, and dates the registry', () => {
    const notes = notesOf(makeSummary({ budgetYear: '2569' }), ended);
    expect(notes).not.toMatch(/เส้นวันนี้|อัตราต่อวัน|ปีนี้/);
    expect(notes).toContain('ทะเบียน 3 หมอเป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณที่เลือก');
  });

  it('leaves out what does not apply, and is empty without data', () => {
    const notes = notesOf(
      makeSummary({ total: makeTotal({ care: null, lastYear: null, yearOnYear: null }) }),
    );
    expect(notes).toContain('ไม่มีข้อมูลของปีงบประมาณ 2569 ให้เทียบ');
    expect(notes).not.toMatch(/ทะเบียน|อสม\. เดิม/);
    expect(notesOf(makeSummary({ total: null, units: [] }))).toBe('');
  });
});
