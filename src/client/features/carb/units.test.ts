import { describe, expect, it } from 'vitest';
import { makeSummary, makeTotal } from './test-fixtures';
import {
  buildReach,
  buildUnits,
  countEmptyVillages,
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

type SummaryUnit = Parameters<typeof buildUnits>[0][number];

function makeUnit(
  name: string,
  figures: ReturnType<typeof work>,
  {
    population = 200,
    tambonFilter = [],
    ...overrides
  }: Partial<SummaryUnit> & { population?: number; tambonFilter?: string[] } = {},
): CarbUnit {
  const { care } = makeTotal();
  const [base] = makeSummary().units;
  if (!base || !care) throw new Error('Expected a unit');
  const [unit] = buildUnits(
    [
      {
        ...base,
        ...figures,
        unitCode: name,
        unitName: name,
        lastYear: null,
        care: { ...care, population },
        villages: [],
        withoutVillage: work(0, 0, 0),
        ...overrides,
      },
    ],
    [],
    tambonFilter,
  ).units;
  if (!unit) throw new Error('Expected a unit');
  return unit;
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
      [],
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

  it('counts the villages with nobody counted, and names a tambon when there are two', () => {
    expect(countEmptyVillages(unit)).toBe(2);
    const done = makeUnit('ก', work(0, 2, 9), {
      villages: [village(1, work(0, 1, 5)), village(1, work(0, 1, 4), 'บ้านหนุน')],
    });
    expect(groupByVillage(done).groups[0]?.name).toContain('ต.บ้านกลาง');
  });

  it('does not know the empty villages without the registry or without a match', () => {
    expect(countEmptyVillages(makeUnit('ก', work(1, 0, 0)))).toBeNull();
    const unmatched = makeUnit('ก', work(1, 2, 9), {
      villages: [village(1, work(0, 0, 0))],
      withoutVillage: work(1, 2, 9),
    });
    expect(countEmptyVillages(unmatched)).toBeNull();
  });

  it('does not judge a village outside the tambon filter, which hides part of its volunteers', () => {
    const filtered = makeUnit('ก', work(2, 1, 9), {
      villages: [village(1, work(1, 1, 9)), village(1, work(1, 0, 0), 'บ้านหนุน')],
      tambonFilter: ['บ้านกลาง'],
    });
    expect(countEmptyVillages(filtered)).toBe(0);
    expect(groupByVillage(filtered).groups).toHaveLength(2);
  });
});
