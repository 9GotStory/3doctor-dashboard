import { describe, expect, it, vi } from 'vitest';
import {
  countChildren,
  countOlder,
  describeChildren,
  describeNewlyOld,
  describeUnder60,
  getAgeRows,
  getAxisEnd,
  getGroupBands,
  getUnitAges,
  isUnevenlyRegistered,
} from './population';
import { makePopulation, makeUnitAges } from './test-fixtures';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const band = (from: number, male: number, female = 0) => ({ from, male, female, unstated: 0 });
const mixOf = (...units: Parameters<typeof makeUnitAges>[0][]) =>
  getUnitAges(makePopulation({ units: units.map((unit) => makeUnitAges(unit)) }));

it('counts older people over those of known age, without a share of a few', () => {
  expect(countOlder(makePopulation())).toEqual({ known: 1000, aged60: 400, percent: 40 });
  const few = makePopulation({ people: 9, unknownAge: 0, ageBands: [band(0, 4), band(60, 4)] });
  expect(countOlder(few)).toEqual({ known: 9, aged60: 4, percent: null });
});

describe('describeChildren', () => {
  it('says that young children are missing only when the figures show it', () => {
    expect(describeChildren(countChildren(makePopulation()))).toBe(
      'เด็กเล็กส่วนใหญ่น่าจะยังไม่มีชื่อในทะเบียน เพราะมีเด็กอายุต่ำกว่า 5 ปีเพียง 5 คน แต่มีเด็กอายุ 5 ถึง 9 ปี 55 คน จึงไม่ควรใช้แทนจำนวนเด็กเล็กของอำเภอ',
    );
    expect(
      describeChildren(countChildren(makePopulation({ ageBands: [band(0, 0), band(5, 9)] }))),
    ).toContain('เพราะไม่มีเด็กอายุต่ำกว่า 5 ปีเลย แต่มี');
    expect(
      describeChildren(countChildren(makePopulation({ ageBands: [band(0, 0), band(10, 500)] }))),
    ).toContain('แต่มีเด็กอายุ 10 ถึง 14 ปี 500 คน');
    expect(
      describeChildren(countChildren(makePopulation({ ageBands: [band(0, 50), band(5, 55)] }))),
    ).toBe('ทะเบียนอาจมีเด็กไม่ครบทุกคน จึงไม่ควรใช้แทนจำนวนเด็กของอำเภอ');
  });
});

describe('getAgeRows', () => {
  it('starts with the oldest and puts men on the left', () => {
    const rows = getAgeRows(makePopulation());
    expect(rows[0]).toMatchObject({ name: '90 ขึ้นไป', longName: '90 ปีขึ้นไป', left: -4, female: 6 });
    expect(rows.at(-1)).toMatchObject({ name: '0–4', longName: '0 ถึง 4 ปี', isAged60: false });
    expect(rows.filter((row) => row.isAged60)).toHaveLength(7);
  });

  it('ends the axis at a round number whose half is round too', () => {
    expect([0, 1, 7, 170, 2033, 9999].map(getAxisEnd)).toEqual([2, 2, 8, 200, 2400, 10000]);
  });
});

describe('getUnitAges', () => {
  it('splits the people of known age into 100%, from the largest share aged 60 and over', () => {
    const units = getUnitAges(makePopulation());
    expect(units.map((unit) => unit.name)).toEqual([
      'รพ.สต.บ้านสอง',
      'รพ.สอง',
      'รพ.สต.บ้านหนึ่ง',
      'สสช.บ้านสี่',
      'ยังระบุหน่วยบริการไม่ได้',
    ]);
    // Two people of unknown age are not in the base
    expect(units[0]).toMatchObject({
      known: 500,
      shares: { aged60: 60, aged15To59: 40, under15: 0 },
    });
    for (const { shares } of units.slice(0, 3)) {
      expect(shares!.aged60 + shares!.aged15To59 + shares!.under15).toBeCloseTo(100, 10);
    }
    // Under ten people a share says little
    expect(units[3]).toMatchObject({ known: 4, shares: null });
  });
});

describe('isUnevenlyRegistered', () => {
  const between = (a: number, b: number, under15 = [60, 60]) =>
    isUnevenlyRegistered(
      mixOf(
        ...[a, b].map((aged60, i) => ({
          key: `GA${i}`,
          people: 1000,
          under15: under15[i]!,
          aged15To59: 1000 - under15[i]! - aged60,
          aged60,
        })),
      ),
    );

  it('takes the gap in percentage points, not the ratio, for a large difference', () => {
    expect(isUnevenlyRegistered(getUnitAges(makePopulation()))).toBe(true);
    expect(between(10, 22)).toBe(false);
    expect(between(400, 300)).toBe(false);
    expect(between(450, 890)).toBe(true);
  });

  it('minds a unit without children only when another has them', () => {
    expect(between(500, 500, [5, 5])).toBe(false);
    expect(between(500, 500, [5, 60])).toBe(true);
  });

  it('compares nothing with fewer than two units', () => {
    expect(isUnevenlyRegistered(mixOf({ people: 100, aged60: 100 }))).toBe(false);
  });
});

it('says that most people without a group are the newly old only when they are', () => {
  expect(describeNewlyOld(makePopulation())).toBe(
    'ผู้สูงอายุที่ยังไม่ได้จัดกลุ่มส่วนใหญ่เพิ่งเข้าสู่วัยสูงอายุ โดย 50 จาก 60 คนมีอายุ 60 ถึง 64 ปี',
  );
  const none = (young: number, old: number) =>
    describeNewlyOld(
      makePopulation({
        dependencyByBand: [
          { from: 60, social: 40, homebound: 0, bedridden: 0, none: young },
          { from: 80, social: 10, homebound: 0, bedridden: 0, none: old },
        ],
      }),
    );
  expect(none(1, 9)).toBe('');
  expect(none(0, 0)).toBe('');
});

it('joins the groups of older people into three age bands', () => {
  expect(getGroupBands(makePopulation())).toEqual([
    { name: 'อายุ 60 ถึง 69 ปี', social: 160, homebound: 8, bedridden: 2, people: 170 },
    { name: 'อายุ 70 ถึง 79 ปี', social: 120, homebound: 12, bedridden: 3, people: 135 },
    { name: 'อายุ 80 ปีขึ้นไป', social: 24, homebound: 8, bedridden: 3, people: 35 },
  ]);
});

it('says who under 60 carries a group', () => {
  expect(describeUnder60({ people: 12, dependents: 3 })).toBe(
    'ผู้ที่มีอายุต่ำกว่า 60 ปีในทะเบียน 12 คนมีบันทึกว่าอยู่ในกลุ่มของผู้สูงอายุ ในจำนวนนี้ 3 คนเป็นผู้ที่ติดบ้านหรือติดเตียง ซึ่งอาจเป็นผู้พิการหรือผู้ป่วยที่ต้องการการดูแลเช่นเดียวกัน',
  );
  expect(describeUnder60({ people: 12, dependents: 0 })).toMatch(/ โดยไม่มีผู้ที่ติดบ้านหรือติดเตียง$/);
  expect(describeUnder60({ people: 0, dependents: 0 })).toBe('');
});
