import { describe, expect, it } from 'vitest';
import type { CarbStage } from '@shared/index';
import {
  buildFollowUpGroups,
  describeBottleneck,
  describeDiabetes,
  describeFollowUp,
  summarizeReach,
} from './follow-up';
import type { CarbTotal } from './progress';
import { makeTotal } from './test-fixtures';

type Care = NonNullable<CarbTotal['care']>;
type StageCare = Care['stages'][CarbStage];

const NOBODY: StageCare = {
  volunteers: 0,
  people: 0,
  diabetes: 0,
  volunteersWithDiabetes: 0,
  citizensCounted: 0,
  reached: 0,
};
const makeCare = (stages: Partial<Record<CarbStage, Partial<StageCare>>>): Care => ({
  population: 1200,
  stages: {
    notStarted: { ...NOBODY, ...stages.notStarted },
    selfOnly: { ...NOBODY, ...stages.selfOnly },
    citizensOnly: { ...NOBODY, ...stages.citizensOnly },
    complete: { ...NOBODY, ...stages.complete },
  },
  coverage: [0, 0, 0, 0, 0],
});

/** 15 of 100 have started; `waiting` people are with the others. */
const withPeople = (waiting: number, started: number, reached: number) =>
  makeTotal({
    care: makeCare({
      notStarted: { volunteers: 80, people: waiting },
      complete: { volunteers: 15, people: started, reached },
    }),
  });

describe('describeBottleneck (#95)', () => {
  const describeIt = (total: CarbTotal, isRunning = true) =>
    describeBottleneck(total, summarizeReach(total), isRunning);

  it.each([
    [
      'starting',
      withPeople(900, 300, 100),
      'ผู้ที่ยังไม่ได้รับการนับคาร์บส่วนใหญ่ (ร้อยละ 81.8) อยู่กับ อสม. ที่ยังไม่ได้เริ่มนับให้ประชาชน ส่วน อสม. ที่เริ่มแล้ว 15 คน นับได้ร้อยละ 33.3 ของผู้ที่อยู่ในความดูแลของตน',
    ],
    [
      'depth',
      withPeople(100, 1000, 100),
      'ผู้ที่ยังไม่ได้รับการนับคาร์บส่วนใหญ่ (ร้อยละ 90.0) อยู่กับ อสม. ที่เริ่มแล้วแต่ยังนับได้ไม่ครบ ส่วน อสม. ที่เริ่มแล้ว 15 คน นับได้ร้อยละ 10.0 ของผู้ที่อยู่ในความดูแลของตน',
    ],
    [
      'both alike',
      withPeople(200, 300, 100),
      'ผู้ที่ยังไม่ได้รับการนับคาร์บอยู่กับ อสม. ที่ยังไม่ได้เริ่มนับให้ประชาชน และ อสม. ที่เริ่มแล้วแต่ยังนับได้ไม่ครบ ในจำนวนใกล้เคียงกัน ส่วน อสม. ที่เริ่มแล้ว 15 คน นับได้ร้อยละ 33.3 ของผู้ที่อยู่ในความดูแลของตน',
    ],
  ])('names %s from the figures', (_, total, expected) => {
    expect(describeIt(total)).toBe(expected);
  });

  it('says neither "yet" for a year that has ended nor a verdict it cannot support', () => {
    expect(describeIt(withPeople(900, 300, 100), false)).not.toContain('ยัง');
    const plain = 'อสม. 15 คน จาก 100 คน นับคาร์บให้ประชาชนแล้ว';
    expect(describeIt(makeTotal({ care: null }))).toBe(plain);
    // Done without a head count: how many were reached is unknown, not 0
    expect(describeIt({ ...withPeople(900, 300, 0), citizensCounted: 0, unstated: 15 })).toBe(
      plain,
    );
  });

  it('covers nobody and everybody having started', () => {
    const stages = { notStarted: 100, selfOnly: 0, citizensOnly: 0, complete: 0 };
    expect(describeIt(makeTotal({ stages }))).toBe('ยังไม่มี อสม. คนใดนับคาร์บให้ประชาชน');
    expect(
      describeIt({
        ...withPeople(0, 300, 150),
        stages: { ...stages, notStarted: 0, complete: 100 },
      }),
    ).toBe('อสม. ทุกคนนับคาร์บให้ประชาชนแล้ว โดยนับได้ร้อยละ 50.0 ของผู้ที่อยู่ในความดูแลของตน');
  });
});

const withReturning = (shortfall: number) => {
  const { yearOnYear } = makeTotal();
  if (!yearOnYear) throw new Error('Expected a comparison');
  const known = { volunteers: 4, citizensCounted: 0, citizensCountedLastYear: 50, shortfall };
  return makeTotal({
    yearOnYear: { ...yearOnYear, returning: { ...yearOnYear.returning, selfOnly: known } },
  });
};

describe('buildFollowUpGroups (#95)', () => {
  it('lists the three groups by readiness, with what is known of each', () => {
    expect(
      buildFollowUpGroups(withReturning(50), true).map((g) => [g.key, g.count, g.note]),
    ).toEqual([
      ['selfOnly', 5, 'ปีก่อน อสม. 4 คนในกลุ่มนี้นับคาร์บให้ประชาชนรวม 50 คน'],
      ['listedBefore', 60, null],
      ['new', 20, 'กลุ่มนี้ไม่มีผลงานของปีก่อนให้เทียบ'],
    ]);
  });

  it('keeps those who have not started together when the year before is unknown', () => {
    const groups = buildFollowUpGroups(makeTotal({ lastYear: null, yearOnYear: null }), true);
    expect(groups.map((g) => [g.key, g.count, g.note])).toEqual([
      ['selfOnly', 5, null],
      ['notStarted', 80, null],
    ]);
  });
});

describe('describeFollowUp (#95)', () => {
  const lead = 'อสม. ที่ยังไม่ได้นับคาร์บให้ประชาชนมี 85 คน จาก 100 คน';

  it('says what repeating their own last year would add, in a running year only', () => {
    expect(describeFollowUp(withReturning(50), true)).toBe(
      `${lead} หาก อสม. ที่เทียบกับปีก่อนได้ทุกคนทำได้อย่างน้อยเท่ากับที่ตนเองเคยทำ จะมีประชาชนได้รับการนับคาร์บเพิ่มอีก 50 คน`,
    );
    expect(describeFollowUp(withReturning(0), true)).toBe(lead);
    expect(describeFollowUp(withReturning(50), false)).toBe(lead.replace('ยัง', ''));
  });
});

describe('describeDiabetes (#95)', () => {
  /** 100 of 1,000 people in care are with those who have started. */
  const withDiabetes = (started: number, waiting: number) =>
    makeCare({
      notStarted: { people: 900, diabetes: waiting, volunteersWithDiabetes: waiting && 7 },
      complete: { people: 100, diabetes: started, volunteersWithDiabetes: started && 3 },
    });
  const others = (n: number) => `อสม. ที่ยังไม่ได้นับคาร์บให้ประชาชน 7 คน มีผู้ป่วยเบาหวานในความดูแลรวม ${n} คน`;

  it.each([
    [30, 70, /ร้อยละ 30\.0 .*ซึ่งสูงกว่าผู้ที่อยู่ในความดูแลทั้งหมด \(ร้อยละ 10\.0\)/],
    [2, 98, /ร้อยละ 2\.0 .*ซึ่งต่ำกว่า/],
    [12, 88, /ใกล้เคียงกับ.*จึงไม่พบว่างานเริ่มจากผู้ป่วยเบาหวานก่อน/],
    [3, 7, /3 คน จาก 10 คน .*น้อยเกินกว่าจะเทียบสัดส่วน/],
  ])('compares %i with and %i without a start', (started, waiting, expected) => {
    const text = describeDiabetes(withDiabetes(started, waiting), true);
    expect(text).toMatch(expected);
    expect(text).toContain(others(waiting));
  });

  it('compares nothing when everyone is on one side or nobody has diabetes', () => {
    const idle = makeCare({
      notStarted: { people: 900, diabetes: 40, volunteersWithDiabetes: 7 },
    });
    expect(describeDiabetes(idle, true)).toBe(others(40));
    const done = makeCare({ complete: { people: 900, diabetes: 40, volunteersWithDiabetes: 7 } });
    expect(describeDiabetes(done, true)).toBe('ผู้ป่วยเบาหวานทั้ง 40 คน อยู่กับ อสม. ที่นับคาร์บให้ประชาชนแล้ว');
    expect(describeDiabetes(withDiabetes(0, 0), true)).toMatch(/^ไม่มีผู้ป่วยเบาหวาน/);
  });
});
