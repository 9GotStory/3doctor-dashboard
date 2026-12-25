import { describe, expect, it } from 'vitest';
import { makeSummary, makeTotal } from './test-fixtures';
import {
  buildReach,
  buildUnitPoints,
  buildUnits,
  countEmptyVillages,
  describeUnits,
  describeVillages,
  groupByVillage,
  sortByNotStarted,
  type CarbUnit,
} from './units';

const work = (notStarted: number, complete: number, citizensCounted: number, unstated = 0) => ({
  volunteers: notStarted + complete,
  stages: { notStarted, selfOnly: 0, citizensOnly: 0, complete },
  citizensCounted,
  unstated,
});
const village = (villageNo: number, figures: ReturnType<typeof work>, tambon = 'บ้านกลาง') => ({
  tambon,
  villageNo,
  villageName: `บ้าน${villageNo}`,
  population: 100,
  ...figures,
});

function makeUnit(
  name: string,
  figures: ReturnType<typeof work>,
  { population = 200, ...overrides }: Partial<CarbUnit> & { population?: number } = {},
): CarbUnit {
  const { care } = makeTotal();
  const { units } = buildUnits(
    makeSummary()
      .units.slice(0, 1)
      .map((unit) => ({ ...unit, ...figures, unitName: name })),
    [],
  );
  const [unit] = units;
  if (!unit || !care) throw new Error('Expected a unit');
  return {
    ...unit,
    code: name,
    lastYear: null,
    care: { ...care, population },
    villages: [],
    withoutVillage: work(0, 0, 0),
    ...overrides,
  };
}
const lastYear = (citizensCounted: number): CarbUnit['lastYear'] => ({
  volunteers: 10,
  itemsDone: [10, 10],
  citizensCounted,
  complete: 10,
  completeStillListed: 10,
  completeNotStarted: 0,
});

describe('buildUnits (#97)', () => {
  it('keeps units with volunteers, and says what it leaves out', () => {
    const [unit, unknown] = makeSummary().units;
    if (!unit || !unknown) throw new Error('Expected two units');
    const built = buildUnits(
      [unit, { ...unit, ...work(0, 0, 0), unitCode: '90002', unitName: 'โรงพยาบาลสอง' }, unknown],
      [
        {
          code: '90001',
          name: '',
          tambon: 'บ้านกลาง',
          coveredTambons: ['บ้านกลาง', 'บ้านหนุน'],
          villageCount: 2,
        },
      ],
    );
    expect(built.units).toHaveLength(1);
    expect(built.units[0]).toMatchObject({ code: '90001', tambons: ['บ้านกลาง', 'บ้านหนุน'] });
    expect(built).toMatchObject({ withoutUnit: 100, withoutVolunteers: ['รพ.สอง'] });
  });
});

describe('order of the units (#97)', () => {
  it('puts the largest share not started first, and the lowest reach first', () => {
    const units = [
      makeUnit('ก', work(1, 3, 150)),
      makeUnit('ข', work(3, 1, 300), { lastYear: lastYear(100) }),
      makeUnit('ค', work(2, 2, 0, 2)),
      makeUnit('ง', work(2, 2, 10), { care: null }),
    ];
    expect(sortByNotStarted(units).map((u) => u.name)).toEqual(['ข', 'ค', 'ง', 'ก']);
    expect(buildReach(units).map((u) => [u.name, u.percent, u.previousPercent])).toEqual([
      ['ก', 75, null],
      ['ข', 150, 50],
      // Neither a missing head count nor a missing population is 0%
      ['ค', null, null],
      ['ง', null, null],
    ]);
  });
});

describe('describeUnits (#97)', () => {
  const many = (counts: number[]) => counts.map((n, i) => makeUnit(`${i}`, work(1, 1, n)));

  it('gives the share of the five highest units, and the units and villages without anyone', () => {
    const units = many([40, 20, 10, 10, 10, 5, 5, 0]);
    units[0] = makeUnit('0', work(1, 1, 40), {
      villages: [village(1, work(1, 0, 0)), village(2, work(0, 1, 40))],
    });
    expect(describeUnits(units, true)).toBe(
      'หน่วยบริการ 5 แห่งที่นับคาร์บให้ประชาชนได้มากที่สุด นับได้รวมกันร้อยละ 90.0 ของประชาชนที่ได้รับการนับคาร์บแล้ว หน่วยบริการ 1 แห่ง จาก 8 แห่ง ยังไม่มีประชาชนได้รับการนับคาร์บ หมู่บ้าน 1 แห่ง จาก 2 แห่ง ยังไม่มีประชาชนได้รับการนับคาร์บ',
    );
  });

  it('is worded for a few units, for no work, and for a year that has ended', () => {
    expect(describeUnits(many([4, 0]), true)).toBe(
      'หน่วยบริการ 1 แห่ง จาก 2 แห่ง ยังไม่มีประชาชนได้รับการนับคาร์บ',
    );
    expect(describeUnits(many([4, 2]), false)).toBe('ทุกหน่วยบริการมีประชาชนได้รับการนับคาร์บ');
    expect(describeUnits(many([0, 0]), true)).toBe('ยังไม่มีหน่วยบริการใดนับคาร์บให้ประชาชน');
  });

  it('does not take a missing head count for nobody', () => {
    const units = [makeUnit('ก', work(1, 1, 0, 1)), makeUnit('ข', work(1, 1, 0, 1))];
    expect(describeUnits(units, true)).toBe('ทุกหน่วยบริการมีประชาชนได้รับการนับคาร์บแล้ว');
  });
});

describe('villages of a unit (#97)', () => {
  const unit = makeUnit('ก', work(6, 2, 9), {
    villages: [village(3, work(1, 1, 5)), village(1, work(4, 0, 0)), village(2, work(0, 0, 0))],
    withoutVillage: work(1, 1, 4),
  });

  it('has a bar per village with volunteers, and the unknown one last', () => {
    const { groups, withoutVolunteers } = groupByVillage(unit);
    expect(groups.map((g) => g.name)).toEqual(['หมู่ที่ 1 บ้าน1', 'หมู่ที่ 3 บ้าน3', 'ยังระบุหมู่บ้านไม่ได้']);
    expect(withoutVolunteers).toEqual(['หมู่ที่ 2 บ้าน2']);
  });

  it('names the villages with nobody counted, and says whose work it cannot place', () => {
    expect(countEmptyVillages(unit)).toBe(2);
    expect(describeVillages(unit, true)).toBe(
      'หมู่บ้าน 2 แห่ง จาก 3 แห่ง ยังไม่มีประชาชนได้รับการนับคาร์บ ได้แก่ หมู่ที่ 1 บ้าน1 และหมู่ที่ 2 บ้าน2 โดยไม่รวมผลงานของ อสม. ที่ยังระบุหมู่บ้านไม่ได้',
    );
    const done = makeUnit('ก', work(0, 2, 9), {
      villages: [village(1, work(0, 1, 5)), village(1, work(0, 1, 4), 'บ้านหนุน')],
    });
    expect(describeVillages(done, false)).toBe('ทุกหมู่บ้านมีประชาชนได้รับการนับคาร์บ');
    expect(groupByVillage(done).groups[0]?.name).toContain('ต.บ้านกลาง');
  });

  it('does not know the empty villages without the registry', () => {
    expect(countEmptyVillages(makeUnit('ก', work(1, 0, 0)))).toBeNull();
  });
});

describe('buildUnitPoints (#97)', () => {
  it('says where the idle volunteers are, and compares with the population and last year', () => {
    const { care } = makeTotal();
    const unit = makeUnit('ก', work(5, 2, 50), {
      lastYear: lastYear(100),
      care: care && {
        ...care,
        population: 200,
        stages: {
          ...care.stages,
          notStarted: { ...care.stages.notStarted, volunteersWithDiabetes: 3, diabetes: 8 },
        },
      },
      villages: [village(1, work(4, 0, 0)), village(2, work(1, 2, 50))],
    });
    expect(buildUnitPoints(unit, '2570', true)).toEqual([
      'อสม. 5 คน จาก 7 คน ยังไม่ได้เริ่มนับคาร์บ หมู่บ้านที่มีจำนวนมากที่สุดคือ หมู่ที่ 1 บ้าน1 จำนวน 4 คน',
      'ประชาชนได้รับการนับคาร์บแล้ว 50 คน คิดเป็นร้อยละ 25.0 ของประชากรในทะเบียน 3 หมอ 200 คน',
      'ตลอดปีงบประมาณ 2569 นับได้ 100 คน ปีนี้นับได้ร้อยละ 50.0 ของจำนวนนั้น',
      'อสม. ที่ยังไม่ได้เริ่มนับคาร์บ 3 คน มีผู้ป่วยเบาหวานในความดูแลรวม 8 คน',
    ]);
  });

  it('covers a unit with nobody counted', () => {
    expect(
      buildUnitPoints(makeUnit('ก', work(5, 0, 0), { lastYear: lastYear(100) }), '2570', true),
    ).toEqual([
      'ยังไม่มี อสม. คนใดเริ่มนับคาร์บ',
      'ยังไม่มีประชาชนได้รับการนับคาร์บ ขณะที่ตลอดปีงบประมาณ 2569 นับได้ 100 คน',
    ]);
  });

  it('covers a unit above 100% of its population', () => {
    const unit = makeUnit('ก', work(0, 5, 230), { lastYear: lastYear(100) });
    expect(buildUnitPoints(unit, '2570', false)).toEqual([
      'อสม. ทุกคนทำครบทั้ง 2 รายการแล้ว',
      'ประชาชนได้รับการนับคาร์บ 230 คน คิดเป็นร้อยละ 115.0 ของประชากรในทะเบียน 3 หมอ 200 คน ทั้งนี้ทะเบียนยังไม่ครบทุกคน สัดส่วนจึงเกินร้อยละ 100 ได้',
      'ตลอดปีงบประมาณ 2569 นับได้ 100 คน ปีงบประมาณ 2570 นับได้มากกว่า 130 คน',
    ]);
  });

  it('says when the head counts are missing', () => {
    expect(buildUnitPoints(makeUnit('ก', work(1, 2, 0, 2)), '2570', true)[1]).toBe(
      'อสม. 2 คนนับคาร์บให้ประชาชนแล้ว แต่ข้อมูลไม่ได้ระบุว่านับได้กี่คน',
    );
  });
});
