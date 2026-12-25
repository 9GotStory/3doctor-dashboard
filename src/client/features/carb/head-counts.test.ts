import { describe, expect, it } from 'vitest';
import { CARB_COVERAGE_BANDS } from '@shared/index';
import { describeShares, SHARE_BANDS } from '@/features/report/coverage';
import { buildCoverage, buildYears, describeYears } from './head-counts';
import type { CarbTotal } from './progress';
import { makeHeadCounts, makeTotal } from './test-fixtures';

const describeIt = (total: CarbTotal, isRunning = true) =>
  describeYears(buildYears(total, '2570'), isRunning);

const lastYear = makeHeadCounts({ 0: 8, 14: 30, 22: 42 }, { from: 14, to: 22 });

describe('buildYears (#96)', () => {
  it('has columns for 1 to 26 and more, and leaves out those who counted for nobody', () => {
    const [now, last] = buildYears(makeTotal({ citizensLastYear: lastYear }), '2570');
    expect(now?.bins.map((bin) => bin.citizens)).toEqual(
      Array.from({ length: 26 }, (_, i) => i + 1),
    );
    expect(now).toMatchObject({ budgetYear: '2570', counted: 15, unstated: 0 });
    expect(last).toMatchObject({ budgetYear: '2569', counted: 72, unstated: 0 });
  });

  it('states apart those who are done without a head count', () => {
    const citizens = makeHeadCounts({ 0: 85, 7: 10 }, { from: 7, to: 7 });
    expect(describeIt(makeTotal({ citizens }))).toBe(
      'ปีนี้อย่างน้อยครึ่งหนึ่งของ อสม. ที่นับคาร์บให้ประชาชนและระบุจำนวนไว้ นับได้คนละ 7 คน',
    );
    expect(buildYears(makeTotal({ citizens }), '2570')[0]).toMatchObject({
      counted: 10,
      unstated: 5,
    });
  });

  it('leaves out a year before that does not know this area', () => {
    const total = makeTotal({ lastYear: null, citizensLastYear: makeHeadCounts({}) });
    expect(buildYears(total, '2570')).toHaveLength(1);
  });
});

describe('describeYears (#96)', () => {
  const half = 'อย่างน้อยครึ่งหนึ่งของ อสม. ที่นับคาร์บให้ประชาชน นับได้คนละ';

  it('gives the middle half of both years', () => {
    expect(describeIt(makeTotal({ citizensLastYear: lastYear }))).toBe(
      `ปีงบประมาณ 2569 ${half} 14 ถึง 22 คน ส่วนปีนี้${half} 7 คน`,
    );
    expect(describeIt(makeTotal(), false)).toBe(`ปีงบประมาณ 2570 ${half} 7 คน`);
  });

  it('covers one volunteer, nobody, and counts that no status states', () => {
    const stages = { notStarted: 99, selfOnly: 0, citizensOnly: 0, complete: 1 };
    const one = makeHeadCounts({ 0: 99, 8: 1 }, { from: 8, to: 8 });
    expect(describeIt(makeTotal({ stages, citizens: one }))).toBe(
      'ปีนี้มี อสม. 1 คนที่นับคาร์บให้ประชาชน และนับได้ 8 คน',
    );
    const none = makeHeadCounts({ 0: 99 });
    expect(describeIt(makeTotal({ stages, citizens: none }))).toBe(
      'ปีนี้ไม่มีตัวเลขว่า อสม. แต่ละคนนับคาร์บให้ประชาชนได้กี่คน',
    );
    const nobody = makeHeadCounts({ 0: 100 });
    const idle = { ...stages, notStarted: 100, complete: 0 };
    expect(describeIt(makeTotal({ stages: idle, citizens: nobody }))).toBe(
      'ปีนี้ยังไม่มี อสม. คนใดนับคาร์บให้ประชาชน',
    );
    expect(describeIt(makeTotal({ stages: idle, citizens: nobody }), false)).toBe(
      'ปีงบประมาณ 2570 ไม่มี อสม. คนใดนับคาร์บให้ประชาชน',
    );
  });
});

describe('buildCoverage (#96)', () => {
  const withCoverage = (coverage: number[]) => {
    const { care } = makeTotal();
    return makeTotal({ care: care && { ...care, coverage } });
  };

  it('has a name for every band of the Worker', () => {
    expect(SHARE_BANDS).toHaveLength(CARB_COVERAGE_BANDS.length);
  });

  it('names the bands and says how many cannot be compared', () => {
    const coverage = buildCoverage(withCoverage([5, 3, 2, 1, 1]));
    expect(coverage?.bands[4]).toEqual({ name: 'ร้อยละ 100 ขึ้นไป', volunteers: 1 });
    // 15 count for citizens
    expect(coverage?.leftOut).toBe(3);
    expect(buildCoverage(withCoverage([0, 0, 0, 0, 0]))).toBeNull();
    expect(buildCoverage(makeTotal({ care: null }))).toBeNull();
  });

  it('says how many reached half of the people in their care', () => {
    const say = (shares: number[], isRunning = true) =>
      describeShares(shares, 'นับคาร์บให้', isRunning);
    const reach = 'นับได้ตั้งแต่ครึ่งหนึ่งของจำนวนผู้ที่อยู่ในความดูแล';
    expect(say([5, 3, 2, 1, 1])).toBe(
      `ในกลุ่ม อสม. ที่นับคาร์บให้ประชาชนแล้วและมีข้อมูลให้เทียบ 12 คน มี 4 คนที่${reach}`,
    );
    expect(say([5, 3, 0, 0, 0])).toMatch(new RegExp(` ยังไม่มีผู้ใด${reach}$`));
    expect(say([5, 3, 0, 0, 0], false)).not.toContain('ยัง');
    expect(say([0, 0, 0, 0, 3])).toMatch(new RegExp(` ทุกคน${reach}$`));
    const one = 'อสม. 1 คนที่นับคาร์บให้ประชาชนแล้วและมีข้อมูลให้เทียบ';
    expect(say([0, 0, 0, 0, 1])).toBe(`${one} ${reach}`);
    expect(say([1, 0, 0, 0, 0])).toBe(`${one} ยังนับได้ไม่ถึงครึ่งหนึ่งของจำนวนผู้ที่อยู่ในความดูแล`);
  });
});
