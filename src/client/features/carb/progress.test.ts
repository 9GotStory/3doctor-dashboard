import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { computeDailyRate, formatRates } from '@/features/report/daily-rate';
import {
  buildHeadline,
  buildItemPace,
  buildStageRows,
  computeCarbRates,
  describeCitizensStatus,
  describeLastYear,
  type CarbTotal,
} from './progress';
import { makeTotal } from './test-fixtures';

// 85 of 365 days: 23.3% of the fiscal year
const NOW = new Date('2026-12-24T05:00:00Z');
const running = getFiscalYearProgress('2570', NOW);
const past = getFiscalYearProgress('2569', NOW);

describe('buildStageRows (#94)', () => {
  it('splits those who have not started into old and new names, and loses nobody', () => {
    const rows = buildStageRows(makeTotal(), true);
    expect(rows.map((r) => [r.name, r.count])).toEqual([
      ['อสม. เดิมที่ยังไม่เริ่ม', 60],
      ['อสม. ใหม่ที่ยังไม่เริ่ม', 20],
      ['นับเฉพาะของตนเอง', 5],
      ['นับให้ประชาชนเท่านั้น', 5],
      ['นับครบทั้ง 2 รายการ', 10],
    ]);
    expect(rows.reduce((sum, r) => sum + r.count, 0)).toBe(100);
    expect(new Set(rows.map((r) => r.short)).size).toBe(5);
  });

  it('keeps one bar for them when the year before is unknown', () => {
    const rows = buildStageRows(makeTotal({ yearOnYear: null }), true);
    expect(rows.map((r) => r.count)).toEqual([80, 5, 5, 10]);
    expect(rows[0]?.name).toBe('ยังไม่เริ่มนับคาร์บ');
  });

  it("does the same for an area that was not on last year's list", () => {
    expect(buildStageRows(makeTotal({ lastYear: null }), true)).toHaveLength(4);
  });

  it('says neither "yet" nor "this year" about a year that has ended', () => {
    for (const total of [makeTotal(), makeTotal({ yearOnYear: null })]) {
      for (const { name, short } of buildStageRows(total, false)) {
        expect(name + short).not.toMatch(/ยัง|ปีนี้/);
      }
    }
  });
});

describe('buildHeadline (#94)', () => {
  const stages = (
    notStarted: number,
    selfOnly: number,
    citizensOnly: number,
    complete: number,
  ) => ({
    volunteers: notStarted + selfOnly + citizensOnly + complete,
    stages: { notStarted, selfOnly, citizensOnly, complete },
  });

  it.each<[string, Partial<CarbTotal>, boolean, string]>([
    ['some have started', {}, true, 'อสม. 80 จาก 100 คน ยังไม่เริ่มนับคาร์บ'],
    [
      'nobody has started, no year before',
      { ...stages(4, 0, 0, 0), citizensCounted: 0, lastYear: null },
      true,
      'อสม. ทั้ง 4 คนยังไม่เริ่มนับคาร์บ',
    ],
    [
      'all have started',
      { ...stages(0, 3, 0, 1), citizensCounted: 2, lastYear: null },
      true,
      'อสม. ทั้ง 4 คนเริ่มนับคาร์บแล้ว',
    ],
    [
      'all have finished',
      { ...stages(0, 0, 0, 1), citizensCounted: 2, lastYear: null },
      true,
      'อสม. 1 คนนับคาร์บครบทั้ง 2 รายการแล้ว',
    ],
    ['a past year', { lastYear: null }, false, 'อสม. 10 จาก 100 คน นับคาร์บครบทั้ง 2 รายการ'],
    [
      'a past year without any result',
      { ...stages(1, 1, 0, 0), citizensCounted: 0, lastYear: null },
      false,
      'ไม่มี อสม. ที่นับคาร์บครบทั้ง 2 รายการ',
    ],
  ])('%s', (_, overrides, isRunning, expected) => {
    expect(buildHeadline(makeTotal(overrides), isRunning)).toBe(expected);
  });

  it('says that there is no data', () => {
    expect(buildHeadline(null, true)).toBe('ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก');
  });
});

describe('describeLastYear (#94)', () => {
  it('says what became of those who finished', () => {
    const { lastYear } = makeTotal();
    expect(lastYear && describeLastYear(lastYear, '2570', true)).toBe(
      'เมื่อสิ้นปีงบประมาณ 2569 อสม. 70 จาก 80 คน ทำครบทั้ง 2 รายการ ในจำนวนนี้ยังอยู่ในบัญชีของปีนี้ 60 คน และมี 45 คนที่ปีนี้ยังไม่เริ่มนับคาร์บ',
    );
  });
});

describe('item pace (#94)', () => {
  it('counts an item for everyone who did it, whatever else they did', () => {
    expect(buildItemPace(makeTotal())).toEqual([
      { name: 'นับคาร์บของตนเอง', short: 'ของตนเอง', done: 15, percent: 15, previousPercent: 95 },
      { name: 'นับคาร์บให้ประชาชน', short: 'ให้ประชาชน', done: 15, percent: 15, previousPercent: 90 },
    ]);
    expect(buildItemPace(makeTotal({ lastYear: null }))[0]?.previousPercent).toBeNull();
  });
});

describe('daily rate (#94)', () => {
  it('divides the rest of last year by the days left', () => {
    const { citizens, volunteers } = computeCarbRates(makeTotal(), running);
    expect(citizens).toEqual({ done: 90, goal: 1000, soFar: 90 / 85, needed: 910 / 280 });
    expect(volunteers).toEqual({ done: 15, goal: 72, soFar: 15 / 85, needed: 57 / 280 });
  });

  it('needs nothing more once last year is reached', () => {
    expect(computeDailyRate(1200, 1000, running)?.needed).toBe(0);
  });

  it('gives no rate without a year before, in a past year, or on the last day', () => {
    expect(computeCarbRates(makeTotal({ lastYear: null }), running)).toEqual({
      citizens: null,
      volunteers: null,
    });
    expect(computeDailyRate(10, 100, past)).toBeNull();
    const lastDay = getFiscalYearProgress('2570', new Date('2027-09-30T05:00:00Z'));
    expect(lastDay.isRunning).toBe(true);
    expect(computeDailyRate(10, 100, lastDay)).toBeNull();
  });

  it('leaves out a pair that says nothing', () => {
    // Only 60 on the list now: 72 is out of reach
    const shorter = makeTotal({
      volunteers: 60,
      stages: { notStarted: 0, selfOnly: 0, citizensOnly: 0, complete: 60 },
    });
    expect(computeCarbRates(shorter, running).volunteers).toBeNull();
    // Done without a head count: the number is missing, not 0
    const unstated = makeTotal({ citizensCounted: 0, unstated: 15 });
    expect(computeCarbRates(unstated, running).citizens).toBeNull();
  });

  it('puts both rates in one period and never rounds a small one to zero', () => {
    const words = (soFar: number, needed: number) =>
      Object.values(formatRates({ done: 0, goal: 0, soFar, needed })).join(' | ');
    expect(words(0, 1234.5)).toBe('0 คน | 1,235 คน | วันละ');
    expect(words(0.04, 9.94)).toBe('ไม่ถึง 0.1 คน | 9.9 คน | วันละ');
    expect(words(0.04, 0.2)).toBe('0.3 คน | 1.4 คน | สัปดาห์ละ');
  });
});

describe('describeCitizensStatus (#94)', () => {
  it('counts those with one citizen, and states apart those without a head count', () => {
    const [status, ...rest] = describeCitizensStatus(makeTotal(), true);
    expect(status).toContain('ปีนี้มี อสม. 3 คนที่นับให้ประชาชนเพียง 1 คน');
    expect(rest).toEqual([]);
    expect(describeCitizensStatus(makeTotal({ unstated: 2 }), true)[1]).toContain(
      'อสม. 2 คนนับคาร์บให้ประชาชนโดยไม่ได้ระบุจำนวน',
    );
  });
});
