import { describe, expect, it } from 'vitest';
import type { DashboardUnitOption } from '@/types/api';
import { makeUnit, makeVillage } from './test-fixtures';
import {
  buildUnitPoints,
  buildUnits,
  buildUnitTracks,
  groupVillages,
  groupVolunteers,
  sortByCoverage,
  sumWithoutVillage,
  type ElderlySummaryUnit,
} from './units';

const OPTIONS: DashboardUnitOption[] = [
  {
    code: '90001',
    name: 'รพ.สต.ตัวอย่างหนึ่ง',
    tambon: 'บ้านกลาง',
    coveredTambons: ['บ้านกลาง', 'บ้านหนุน'],
    villageCount: 2,
  },
];

const state = (volunteers: number, screened: number, waiting: number) => ({
  volunteers,
  screened,
  waiting,
});
const build = (...units: ElderlySummaryUnit[]) => buildUnits(units, OPTIONS, []).units;
const points = (overrides: Partial<ElderlySummaryUnit>, isRunning = true) =>
  build(makeUnit(overrides)).flatMap((unit) => buildUnitPoints(unit, isRunning));

describe('buildUnits (#104)', () => {
  it('keeps units with people, and says who is left out', () => {
    const { units, withoutUnit, withoutPeople } = buildUnits(
      [
        makeUnit(),
        makeUnit({ unitCode: '90002', unitName: 'รพ.สต.ตัวอย่างสอง', screened: 0, waiting: 0 }),
        makeUnit({ unitCode: '', unitName: 'ยังไม่ระบุหน่วยบริการ', screened: 3, waiting: 4 }),
      ],
      OPTIONS,
      ['บ้านหนุน'],
    );
    expect(units.map((u) => u.code)).toEqual(['90001']);
    expect(units[0]?.tambons).toEqual(['บ้านหนุน']);
    expect(withoutUnit).toBe(7);
    expect(withoutPeople).toEqual(['รพ.สต.ตัวอย่างสอง']);
  });

  it('puts the lowest share first, with the result of the year before', () => {
    const units = sortByCoverage(
      build(
        makeUnit(),
        makeUnit({ unitCode: '90002', unitName: 'รพ.สต.ข', screened: 1, waiting: 99, finals: [] }),
      ),
    );
    const tracks = buildUnitTracks(units, '2570', true);
    expect(tracks.map((t) => [t.name, t.percent, t.previousPercent, t.note])).toEqual([
      ['รพ.สต.ข', 1, null, 'รอ 99 คน'],
      ['รพ.สต.ตัวอย่างหนึ่ง', 60, 94, 'รอ 40 คน'],
    ]);
  });

  it('does not take an older year for the year before', () => {
    const finals = [{ budgetYear: '2568', screened: 87, waiting: 13 }];
    expect(
      buildUnitTracks(build(makeUnit({ finals })), '2570', true)[0]?.previousPercent,
    ).toBeNull();
  });
});

describe('groupVolunteers (#104)', () => {
  it('leaves out a unit without อสม. and puts the most idle first', () => {
    const none = { finished: state(0, 0, 0), partWay: state(0, 0, 0), notStarted: state(0, 0, 0) };
    const groups = groupVolunteers(
      build(
        makeUnit(),
        makeUnit({ unitCode: '90002', volunteers: none }),
        makeUnit({ unitCode: '90003', volunteers: { ...none, notStarted: state(4, 0, 9) } }),
      ),
    );
    expect(groups.map((g) => [g.code, g.total])).toEqual([
      ['90003', 4],
      ['90001', 10],
    ]);
  });
});

describe('groupVillages (#104)', () => {
  const summary = [
    makeUnit({ withoutVillage: { ...makeVillage(), screened: 2, waiting: 3 } }),
    makeUnit({
      unitCode: '',
      villages: [],
      withoutVillage: { ...makeVillage(), screened: 1, waiting: 1 },
    }),
  ];
  const { units } = buildUnits(summary, OPTIONS, []);

  it('ranks villages by people waiting and keeps the unknown ones together', () => {
    const { villages, unknown } = groupVillages(units, sumWithoutVillage(summary), {
      isRunning: true,
      hasScreened: true,
    });
    expect(villages.map((v) => [v.name, v.unit?.code, v.stages.waiting, v.total])).toEqual([
      ['หมู่ที่ 2 บ้านสมมติ', '90001', 30, 40],
      ['หมู่ที่ 1 บ้านตัวอย่าง', '90001', 10, 60],
    ]);
    expect(unknown).toMatchObject({ name: 'ยังระบุหมู่บ้านไม่ได้', unit: null, total: 7 });
  });

  it('counts only people waiting when the registry cannot place the others', () => {
    const { villages, unknown } = groupVillages(units, sumWithoutVillage(summary), {
      isRunning: true,
      hasScreened: false,
    });
    expect(villages.map((v) => v.total)).toEqual([30, 10]);
    expect(unknown?.total).toBe(4);
  });
});

describe('buildUnitPoints (#104)', () => {
  it('raises what the facts do not say: the idle อสม. and the village', () => {
    expect(points({})).toEqual([
      'ผู้รอคัดกรอง 30 จาก 40 คน อยู่กับ อสม. ที่ยังไม่เริ่ม',
      'หมู่ที่ 2 บ้านสมมติ มีผู้รอคัดกรองมากที่สุด 30 คน โดยมี อสม. ผู้รับผิดชอบ 4 คน',
    ]);
  });

  it('is silent when nobody has started, and when everybody has finished', () => {
    const volunteers = {
      finished: state(0, 0, 0),
      partWay: state(0, 0, 0),
      notStarted: state(8, 0, 40),
    };
    expect(points({ volunteers, villages: [] })).toEqual([]);
    const done = { ...volunteers, finished: state(8, 100, 0), notStarted: state(0, 0, 0) };
    const villages = [makeVillage({ screened: 60 }), makeVillage({ villageNo: 2, screened: 40 })];
    expect(points({ screened: 100, waiting: 0, volunteers: done, villages })).toEqual([]);
  });

  it('names no village when two share the first place or more people have none known', () => {
    const tie = [makeVillage({ waiting: 20 }), makeVillage({ villageNo: 2, waiting: 20 })];
    expect(points({ villages: tie }).join(' ')).not.toContain('หมู่บ้าน');
    const withoutVillage = { ...makeVillage(), waiting: 35 };
    expect(points({ withoutVillage }).join(' ')).not.toContain('หมู่บ้าน');
  });

  it('has nothing left to raise in a year that has ended', () => {
    expect(points({}, false)).toEqual([]);
  });
});
