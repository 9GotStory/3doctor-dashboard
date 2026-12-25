import { describe, expect, it } from 'vitest';
import { buildVerdict, getFiscalYearProgress } from './pace';

const at = (iso: string) => new Date(iso);

describe('getFiscalYearProgress (ADR-0016)', () => {
  it('counts today as elapsed, in Asia/Bangkok', () => {
    expect(getFiscalYearProgress('2570', at('2026-12-24T14:41:00+07:00'))).toMatchObject({
      elapsedDays: 85,
      totalDays: 365,
      todayLabel: '24 ธ.ค.',
    });
    // 1 October in Bangkok is still 30 September in UTC
    expect(getFiscalYearProgress('2570', at('2026-10-01T00:30:00+07:00')).elapsedDays).toBe(1);
  });

  it('uses 366 days when the fiscal year holds 29 February', () => {
    expect(getFiscalYearProgress('2571', at('2027-10-01T09:00:00+07:00')).totalDays).toBe(366);
  });

  it('treats a past fiscal year as fully elapsed, without a "today" position', () => {
    expect(getFiscalYearProgress('2569', at('2026-12-24T09:00:00+07:00'))).toMatchObject({
      elapsedPercent: 100,
      isRunning: false,
    });
    expect(getFiscalYearProgress('2570', at('2027-09-30T23:59:00+07:00')).isRunning).toBe(true);
    expect(getFiscalYearProgress('2570', at('2027-10-01T00:00:00+07:00')).isRunning).toBe(false);
  });

  it('places each month where it starts in the year', () => {
    const { months } = getFiscalYearProgress('2570', at('2026-12-24T09:00:00+07:00'));
    expect(months.map((m) => m.label)).toEqual([
      'ต.ค.',
      'พ.ย.',
      'ธ.ค.',
      'ม.ค.',
      'ก.พ.',
      'มี.ค.',
      'เม.ย.',
      'พ.ค.',
      'มิ.ย.',
      'ก.ค.',
      'ส.ค.',
      'ก.ย.',
    ]);
    expect(months[0]!.percent).toBe(0);
    expect(months[2]!.percent).toBeCloseTo((61 / 365) * 100);
  });
});

describe('buildVerdict', () => {
  const running = getFiscalYearProgress('2570', at('2026-12-24T09:00:00+07:00')); // 23.3%
  const past = getFiscalYearProgress('2569', at('2026-12-24T09:00:00+07:00'));
  const text = (parts: string[]) => parts.join('').replace(/\s+/g, ' ').trim();

  it('says when all three jobs are ahead, or all behind', () => {
    expect(text(buildVerdict({ elderly: 58, ncds: 40, carb: 30 }, running))).toBe(
      'ทั้งสามงานคืบหน้าเร็วกว่าเวลาที่ผ่านไป',
    );
    expect(text(buildVerdict({ elderly: 8, ncds: 4, carb: 3 }, running))).toBe(
      'ทั้งสามงานยังคืบหน้าช้ากว่าเวลาที่ผ่านไป',
    );
  });

  it('names the jobs on each side', () => {
    expect(text(buildVerdict({ elderly: 58.1, ncds: 19.3, carb: 10.3 }, running))).toBe(
      'งานคัดกรองผู้สูงอายุคืบหน้าเร็วกว่าเวลาที่ผ่านไป ส่วนงาน 5 บทบาท NCDs และงานนับคาร์บยังช้ากว่า',
    );
    expect(text(buildVerdict({ elderly: 58.1, ncds: 50, carb: 10.3 }, running))).toBe(
      'งานคัดกรองผู้สูงอายุ และงาน 5 บทบาท NCDs คืบหน้าเร็วกว่าเวลาที่ผ่านไป ส่วนงานนับคาร์บยังช้ากว่า',
    );
  });

  it('counts a job exactly at the elapsed share as keeping pace', () => {
    const p = running.elapsedPercent;
    expect(text(buildVerdict({ elderly: p, ncds: p, carb: p }, running))).toContain('เร็วกว่า');
  });

  it('leaves out jobs without data', () => {
    expect(text(buildVerdict({ elderly: 58, ncds: null, carb: null }, running))).toBe(
      'งานคัดกรองผู้สูงอายุคืบหน้าเร็วกว่าเวลาที่ผ่านไป',
    );
    expect(text(buildVerdict({ elderly: null, ncds: 4, carb: null }, running))).toBe(
      'งาน 5 บทบาท NCDs ยังคืบหน้าช้ากว่าเวลาที่ผ่านไป',
    );
    expect(text(buildVerdict({ elderly: null, ncds: null, carb: null }, running))).toBe(
      'ยังไม่มีข้อมูลของปีงบประมาณนี้',
    );
  });

  it('states the result of a past year without a pace verdict', () => {
    expect(text(buildVerdict({ elderly: 93.8, ncds: 97.6, carb: null }, past))).toBe(
      'งานคัดกรองผู้สูงอายุทำได้ร้อยละ 93.8 และงาน 5 บทบาท NCDs ทำได้ร้อยละ 97.6',
    );
  });
});
