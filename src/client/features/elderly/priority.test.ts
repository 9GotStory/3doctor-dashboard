import { describe, expect, it } from 'vitest';
import {
  buildLastYearGroups,
  buildPriorityGroups,
  describeEstimate,
  estimateRisk,
  getOutcomeSteps,
} from './priority';
import { makeRegistry, makeTotal, makeYearOnYear } from './test-fixtures';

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

describe('describeEstimate', () => {
  const describeFor = (yearOnYear: ReturnType<typeof makeYearOnYear> | null, waiting = 40) =>
    describeEstimate({ yearOnYear, waiting }, true);

  it('says what may still be found', () => {
    expect(describeFor(makeYearOnYear())).toBe('คาดว่าจะพบความเสี่ยงในผู้รอคัดกรองอีกประมาณ 80 คน');
  });

  it('expects nothing without last year, people waiting or enough screened people', () => {
    const nobody = { risk: 0, normal: 0, waiting: 0, notListed: 0 };
    expect(describeFor(null)).toBeNull();
    expect(describeFor(makeYearOnYear({ risk: nobody, normal: nobody }))).toBeNull();
    expect(describeFor(makeYearOnYear(), 0)).toBeNull();
    const few = { risk: 2, normal: 1, waiting: 4, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk: few }))).toBeNull();
  });

  it('does not write "about 0", and expects nothing of a year that has ended', () => {
    const safe = { risk: 0, normal: 60, waiting: 20, notListed: 0 };
    expect(describeFor(makeYearOnYear({ risk: safe, normal: safe, noResult: safe }))).toBeNull();
    expect(describeEstimate({ yearOnYear: makeYearOnYear(), waiting: 40 }, false)).toBeNull();
  });
});

describe('buildPriorityGroups', () => {
  it('gives each group its people and what the count does not say', () => {
    const groups = buildPriorityGroups(makeTotal(), 'failed');
    expect(groups.map((g) => [g.trait, g.people, g.detail])).toEqual([
      ['riskLastYear', 12, 'ในจำนวนนี้ 2 คนพบตั้งแต่ 3 ด้านขึ้นไป'],
      ['aged80', 9, 'ในจำนวนนี้ 3 คนพบความเสี่ยงในปีก่อนด้วย'],
      ['homebound', null, 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ'],
    ]);
    const [, , homebound] = buildPriorityGroups(makeTotal({ registry: makeRegistry() }), 'ok');
    expect(homebound!.detail).toBe('ติดบ้าน 7 คน และติดเตียง 2 คน');
  });

  it('never counts a missing year as nobody', () => {
    const priority = {
      riskLastYear: null,
      aged80: { people: 9, riskLastYear: null },
      homebound: 0,
      inAnyGroup: 9,
    };
    const [risk, aged] = buildPriorityGroups(makeTotal({ priority }), 'ok');
    expect(risk).toMatchObject({ people: null, detail: 'ไม่มีข้อมูลของปีก่อน' });
    expect(aged!.detail).toBeNull();
  });
});
