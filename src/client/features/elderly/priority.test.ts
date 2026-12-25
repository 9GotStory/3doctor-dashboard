import { describe, expect, it } from 'vitest';
import {
  buildLastYearGroups,
  buildPriorityGroups,
  describePriority,
  estimateRisk,
  getOutcomeSteps,
} from './priority';
import { makeTotal, makeYearOnYear } from './test-fixtures';

const describeFor = (yearOnYear: ReturnType<typeof makeYearOnYear> | null, waiting = 40) =>
  describePriority({ yearOnYear, waiting }, true);

describe('the people of last year in this year', () => {
  it('has one bar per result, and a named step for each part', () => {
    const groups = buildLastYearGroups(makeYearOnYear());
    expect(groups.map((g) => [g.name, g.total])).toEqual([
      ['ปีก่อนพบความเสี่ยง', 200],
      ['ปีก่อนมีผลปกติ', 200],
      ['ไม่มีผลของปีก่อน', 60],
    ]);
    const keys = getOutcomeSteps(true).map((step) => step.key);
    expect(Object.keys(groups[0]!.stages)).toEqual(keys);
  });

  it('estimates from the screened people of the same group', () => {
    // 80 × 90/120 + 60 × 30/120 + 20 × 10/40
    expect(estimateRisk(makeYearOnYear())).toBe(80);
  });

  it('gives a large estimate in tens, and none from too few screened people', () => {
    const large = { risk: 100, normal: 100, waiting: 267, notListed: 0 };
    const none = { risk: 0, normal: 0, waiting: 0, notListed: 0 };
    expect(estimateRisk({ risk: large, normal: none, noResult: none })).toBe(130);
    const few = { risk: 10, normal: 19, waiting: 5 };
    expect(estimateRisk(makeYearOnYear({ noResult: few }))).toBeNull();
    // Nobody of that group is waiting, so it needs no estimate
    expect(estimateRisk(makeYearOnYear({ noResult: { ...few, waiting: 0 } }))).toBe(75);
  });
});

describe('describePriority', () => {
  it('compares who still waits, and says what may still be found', () => {
    expect(describeFor(makeYearOnYear())).toBe(
      'ผู้ที่ปีก่อนพบความเสี่ยงยังรอคัดกรอง 80 คน จาก 200 คน คิดเป็นร้อยละ 40.0 ซึ่งมากกว่าผู้ที่ปีก่อนมีผลปกติ (ร้อยละ 30.0) หากผู้ที่ยังรอคัดกรองมีผลในสัดส่วนเดียวกับผู้ที่คัดกรองแล้วซึ่งมีผลของปีก่อนแบบเดียวกัน คาดว่าจะพบความเสี่ยงอีกประมาณ 80 คน',
    );
  });

  it('calls close shares alike', () => {
    const normal = { risk: 30, normal: 80, waiting: 70, notListed: 20 };
    expect(describeFor(makeYearOnYear({ normal }))).toContain(
      'ซึ่งใกล้เคียงกับผู้ที่ปีก่อนมีผลปกติ (ร้อยละ 35.0)',
    );
  });

  it('words a scope with nobody on the list of last year', () => {
    const nobody = { risk: 0, normal: 0, waiting: 0, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk: nobody, normal: nobody }))).toBe(
      'ไม่มีผู้ใดในพื้นที่ที่เลือกมีผลการคัดกรองของปีก่อน จึงยังไม่ทราบว่าผู้ใดเคยพบความเสี่ยง',
    );
    expect(describeFor(null)).toBe('ยังไม่มีข้อมูลของปีก่อน จึงยังไม่ทราบว่าผู้ใดเคยพบความเสี่ยง');
  });

  it('words a scope with nobody at risk last year, and one with nobody waiting', () => {
    const nobody = { risk: 0, normal: 0, waiting: 0, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk: nobody }))).toMatch(/^ไม่มีผู้สูงอายุที่ปีก่อนพบความเสี่ยง/);
    expect(describeFor(makeYearOnYear(), 0)).toBe(
      'ผู้สูงอายุในบัญชีได้รับการคัดกรองครบทุกคนแล้ว จึงไม่มีผู้ที่ต้องคัดกรองก่อน',
    );
  });

  it('gives a small group in people only', () => {
    const risk = { risk: 2, normal: 1, waiting: 4, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk }))).toBe(
      'ผู้ที่ปีก่อนพบความเสี่ยงยังรอคัดกรอง 4 คน จาก 7 คน ทั้งนี้ยังมีผู้ที่คัดกรองแล้วน้อยเกินกว่าจะประมาณได้ว่าจะพบความเสี่ยงอีกกี่คน',
    );
  });

  it('does not write "about 0"', () => {
    const safe = { risk: 0, normal: 60, waiting: 20, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk: safe, normal: safe, noResult: safe }))).toMatch(
      /คาดว่าจะไม่พบความเสี่ยงเพิ่ม$/,
    );
  });

  it('expects nothing more of a year that has ended', () => {
    const text = describePriority({ yearOnYear: makeYearOnYear(), waiting: 40 }, false);
    expect(text).toMatch(/^ผู้ที่ปีก่อนพบความเสี่ยงไม่ได้รับการคัดกรอง 80 คน/);
    expect(text).not.toContain('คาดว่า');
  });
});

describe('buildPriorityGroups', () => {
  it('gives each group its people and a reason', () => {
    const groups = buildPriorityGroups(makeTotal(), 'failed', true);
    expect(groups.map((g) => [g.trait, g.people])).toEqual([
      ['riskLastYear', 12],
      ['aged80', 9],
      ['homebound', null],
    ]);
    expect(groups[0]!.reason).toContain('2 คนพบตั้งแต่ 3 ด้านขึ้นไป');
    expect(groups[1]!.reason).toContain('3 คนพบความเสี่ยงในปีก่อนด้วย');
    expect(groups[2]!.reason).toBe('โหลดฐานข้อมูล อสม. ไม่สำเร็จ');
  });

  it('never counts a missing year as nobody', () => {
    const priority = {
      riskLastYear: null,
      aged80: { people: 9, riskLastYear: null },
      homebound: 0,
      inAnyGroup: 9,
    };
    const [risk, aged] = buildPriorityGroups(makeTotal({ priority }), 'ok', true);
    expect(risk).toMatchObject({ people: null, reason: 'ยังไม่มีข้อมูลของปีก่อน' });
    expect(aged!.reason).toBe('เป็นกลุ่มที่มีอายุมากที่สุดในบัญชี');
  });
});
