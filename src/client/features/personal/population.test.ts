import { describe, expect, it, vi } from 'vitest';
import {
  countChildren,
  describeAges,
  describeChildren,
  describeGroupGap,
  describeUnder60,
  describeUnitAges,
  getAgeRows,
  getAxisEnd,
  getGroupBands,
  getUnitAges,
} from './population';
import { makePopulation, makeUnitAges } from './test-fixtures';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const band = (from: number, male: number, female = 0) => ({ from, male, female, unstated: 0 });
const mixOf = (...units: Parameters<typeof makeUnitAges>[0][]) =>
  getUnitAges(makePopulation({ units: units.map((unit) => makeUnitAges(unit)) }));

describe('describeAges', () => {
  it('says that the share is one of the registry, over the people of known age', () => {
    expect(describeAges(makePopulation())).toBe(
      'ผู้ที่มีอายุ 60 ปีขึ้นไปมี 400 คน หรือร้อยละ 40.0 ของผู้ที่มีข้อมูลอายุในทะเบียน ช่วงอายุที่มีคนมากที่สุดคือ 40 ถึง 44 ปี สัดส่วนนี้คิดจากผู้ที่อยู่ในทะเบียน 3 หมอ ไม่ใช่จากประชากรทั้งอำเภอ',
    );
    expect(describeAges(makePopulation({ people: 1000, unknownAge: 0 }))).toContain(
      'ร้อยละ 40.0 ของทะเบียน',
    );
  });

  it('gives no share of a few people and names no band when two are largest', () => {
    expect(
      describeAges(
        makePopulation({ people: 9, unknownAge: 0, ageBands: [band(0, 4), band(60, 4)] }),
      ),
    ).toBe('ผู้ที่มีอายุ 60 ปีขึ้นไปมี 4 คน จำนวนนี้นับเฉพาะผู้ที่อยู่ในทะเบียน 3 หมอ ไม่ใช่ประชากรทั้งอำเภอ');
  });

  it('says when no age is known', () => {
    expect(describeAges(makePopulation({ people: 5, unknownAge: 5, ageBands: [band(0, 0)] }))).toBe(
      'ทะเบียนไม่มีปีเกิดที่ใช้ได้ จึงยังบอกโครงสร้างอายุไม่ได้',
    );
  });
});

describe('describeChildren', () => {
  it('says that young children are missing only when the figures show it', () => {
    expect(describeChildren(countChildren(makePopulation()))).toBe(
      'เด็กเล็กส่วนใหญ่น่าจะยังไม่มีชื่อในทะเบียน เพราะมีเด็กอายุต่ำกว่า 5 ปีเพียง 5 คน ขณะที่มีเด็กอายุ 5 ถึง 9 ปี 55 คน จึงไม่ควรใช้ทะเบียนนี้แทนจำนวนเด็กเล็กของอำเภอ',
    );
    expect(
      describeChildren(countChildren(makePopulation({ ageBands: [band(0, 0), band(5, 9)] }))),
    ).toContain('เพราะไม่มีเด็กอายุต่ำกว่า 5 ปีเลย ขณะที่');
    expect(
      describeChildren(countChildren(makePopulation({ ageBands: [band(0, 0), band(10, 500)] }))),
    ).toContain('ขณะที่มีเด็กอายุ 10 ถึง 14 ปี 500 คน');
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

describe('describeUnitAges', () => {
  it('gives the range, the unit without children and what the difference points to', () => {
    expect(describeUnitAges(getUnitAges(makePopulation()))).toBe(
      'ผู้ที่มีอายุ 60 ปีขึ้นไปมีสัดส่วนต่างกันไปในทะเบียนของแต่ละหน่วยบริการ ตั้งแต่ร้อยละ 20.0 ใน รพ.สต.บ้านหนึ่ง ถึงร้อยละ 60.0 ใน รพ.สต.บ้านสอง ส่วนทะเบียนของ รพ.สต.บ้านสอง ไม่มีเด็กอายุต่ำกว่า 15 ปี ความแตกต่างมากเช่นนี้น่าจะเกิดจากการขึ้นทะเบียนที่ไม่เท่ากัน มากกว่าโครงสร้างประชากรที่ต่างกันจริง จึงไม่ควรนำจำนวนคนในทะเบียนไปเทียบกันในฐานะจำนวนประชากรของหน่วยบริการ',
    );
  });

  it('blames uneven registration only for a large difference', () => {
    const text = describeUnitAges(
      mixOf(
        { people: 100, under15: 10, aged15To59: 50, aged60: 40 },
        { key: 'GA3', label: 'โรงพยาบาลสอง', people: 100, under15: 10, aged15To59: 60, aged60: 30 },
      ),
    );
    expect(text).not.toContain('น่าจะเกิดจาก');
    expect(text).toMatch(/ไม่ควรนำจำนวนคนในทะเบียนไปเทียบกัน/);
  });

  it('counts units with hardly any children when there are many', () => {
    const few = { people: 1000, under15: 5, aged15To59: 495, aged60: 500 };
    const everywhere = describeUnitAges(mixOf(few, { ...few, key: 'GA2' }));
    expect(everywhere).toMatch(
      /ร้อยละ 50\.0 เท่ากันในทะเบียนของหน่วยบริการ 2 แห่ง .*แทบไม่มีเด็กอายุต่ำกว่า 15 ปี/,
    );
    expect(everywhere).not.toContain('ความแตกต่าง');
    expect(
      describeUnitAges(mixOf(...['GA1', 'GA2', 'GA3', 'GA4'].map((key) => ({ ...few, key })))),
    ).toContain('ส่วนทะเบียนของหน่วยบริการ 4 แห่งแทบไม่มีเด็กอายุต่ำกว่า 15 ปี');
  });

  it('takes the gap in percentage points, not the ratio, for a large difference', () => {
    const between = (a: number, b: number) =>
      describeUnitAges(
        mixOf(
          { people: 1000, under15: 60, aged15To59: 940 - a, aged60: a },
          { key: 'GA2', people: 1000, under15: 60, aged15To59: 940 - b, aged60: b },
        ),
      );
    expect(between(10, 22)).not.toContain('ความแตกต่าง');
    expect(between(450, 890)).toContain('ความแตกต่างมากเช่นนี้');
    // One person in many is not the same as nobody
    expect(between(0, 0)).toContain('เท่ากัน');
    expect(between(0, 1)).not.toContain('เท่ากัน');
  });

  it('compares nothing with fewer than two units', () => {
    expect(describeUnitAges(mixOf({ people: 100, aged60: 100 }))).toMatch(/^มีหน่วยบริการไม่ถึง 2 แห่ง/);
  });
});

describe('describeGroupGap', () => {
  it('says who has no group yet and how far those aged 65 and over have come', () => {
    expect(describeGroupGap(makePopulation())).toBe(
      'ผู้สูงอายุในทะเบียน 60 คนยังไม่ได้จัดกลุ่ม ในจำนวนนี้ 50 คนมีอายุ 60 ถึง 64 ปี ขณะที่ผู้ที่มีอายุ 65 ปีขึ้นไปจัดกลุ่มแล้วร้อยละ 94.4 ผู้ที่เพิ่งเข้าสู่วัยสูงอายุจึงเป็นกลุ่มที่ยังไม่ได้จัดกลุ่มมากที่สุด',
    );
  });

  it('leaves the conclusion out when most of them are older', () => {
    const dependencyByBand = [
      { from: 60, social: 40, homebound: 0, bedridden: 0, none: 1 },
      { from: 80, social: 10, homebound: 0, bedridden: 0, none: 9 },
    ];
    expect(describeGroupGap(makePopulation({ dependencyByBand }))).toBe(
      'ผู้สูงอายุในทะเบียน 10 คนยังไม่ได้จัดกลุ่ม ในจำนวนนี้ 1 คนมีอายุ 60 ถึง 64 ปี',
    );
  });

  it('does not single out the newly old when the others are behind them in share', () => {
    const dependencyByBand = [
      { from: 60, social: 1000, homebound: 0, bedridden: 0, none: 51 },
      { from: 65, social: 1, homebound: 0, bedridden: 0, none: 49 },
    ];
    expect(describeGroupGap(makePopulation({ dependencyByBand }))).toBe(
      'ผู้สูงอายุในทะเบียน 100 คนยังไม่ได้จัดกลุ่ม ในจำนวนนี้ 51 คนมีอายุ 60 ถึง 64 ปี',
    );
  });

  it('does not say everybody of one person', () => {
    const one = { from: 60, social: 0, homebound: 0, bedridden: 0, none: 1 };
    const say = (...dependencyByBand: (typeof one)[]) =>
      describeGroupGap(makePopulation({ dependencyByBand }));
    expect(say(one)).toBe('ผู้สูงอายุในทะเบียน 1 คนยังไม่ได้จัดกลุ่ม ซึ่งมีอายุ 60 ถึง 64 ปี');
    expect(say({ ...one, from: 70, none: 2 })).toMatch(/ซึ่งทุกคนมีอายุ 65 ปีขึ้นไป$/);
    expect(say({ ...one, social: 1, none: 0 })).toBe('ผู้สูงอายุในทะเบียน 1 คนจัดกลุ่มแล้ว');
  });

  it('says when no age is known', () => {
    expect(
      describeGroupGap(makePopulation({ people: 5, unknownAge: 5, dependencyByBand: [] })),
    ).toBe('ทะเบียนไม่มีปีเกิดที่ใช้ได้ จึงยังบอกไม่ได้ว่าผู้ใดเป็นผู้สูงอายุ');
  });

  it('covers a district where everybody has a group, and one without older people', () => {
    const all = [{ from: 60, social: 40, homebound: 0, bedridden: 0, none: 0 }];
    expect(describeGroupGap(makePopulation({ dependencyByBand: all }))).toBe(
      'ผู้สูงอายุในทะเบียน 40 คนจัดกลุ่มแล้วทุกคน',
    );
    expect(describeGroupGap(makePopulation({ dependencyByBand: [] }))).toBe('ไม่พบผู้สูงอายุในทะเบียน');
  });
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
