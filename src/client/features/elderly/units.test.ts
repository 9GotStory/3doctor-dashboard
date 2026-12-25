import { describe, expect, it } from 'vitest';
import type { DashboardUnitOption } from '@/types/api';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { makeUnit, makeVillage } from './test-fixtures';
import {
  buildUnitPoints,
  buildUnits,
  buildUnitTracks,
  describeUnits,
  groupVillages,
  groupVolunteers,
  sortByCoverage,
  sumWithoutVillage,
  type ElderlySummaryUnit,
} from './units';

const NOW = new Date('2026-12-24T05:00:00Z');
const running = getFiscalYearProgress('2570', NOW);
const past = getFiscalYearProgress('2569', NOW);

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
const points = (overrides: Partial<ElderlySummaryUnit>, year = running, budgetYear = '2570') =>
  build(makeUnit(overrides)).flatMap((unit) => buildUnitPoints(unit, year, budgetYear));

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

describe('describeUnits (#104)', () => {
  const idle = makeUnit({
    unitCode: '90002',
    screened: 0,
    waiting: 50,
    volunteers: { finished: state(0, 0, 0), partWay: state(0, 0, 0), notStarted: state(9, 0, 50) },
    villages: [makeVillage({ waiting: 50, volunteers: 9 }), makeVillage({ villageNo: 3 })],
  });

  it('says how far apart the units are, and where nobody has started', () => {
    expect(describeUnits(build(makeUnit(), idle), { isRunning: true, hasScreened: true })).toBe(
      'หน่วยบริการคัดกรองได้ตั้งแต่ร้อยละ 0.0 ถึงร้อยละ 60.0 หน่วยบริการ 1 แห่งมี อสม. เกินครึ่งที่ยังไม่ได้คัดกรองผู้ใด หมู่บ้าน 1 แห่ง จาก 3 แห่ง ยังไม่มีผู้ใดได้รับการคัดกรอง',
    );
  });

  it('says nothing about empty villages without the registry', () => {
    expect(
      describeUnits(build(makeUnit(), idle), { isRunning: true, hasScreened: false }),
    ).not.toContain('หมู่บ้าน');
  });
});

describe('buildUnitPoints (#104)', () => {
  it('raises the share, the idle อสม., who comes first and the village', () => {
    expect(points({})).toEqual([
      'คัดกรองแล้ว 60 คน จาก 100 คน คิดเป็นร้อยละ 60.0 ซึ่งเร็วกว่าเวลาที่ผ่านไป ขณะที่ตลอดปีงบประมาณ 2569 คัดกรองได้ร้อยละ 94.0',
      'อสม. 5 คน จาก 10 คน ยังไม่ได้คัดกรองผู้ใด และมีผู้รอคัดกรองอยู่กับ อสม. กลุ่มนี้ 30 คน จากผู้ที่รอทั้งหมด 40 คน',
      'ผู้ที่ยังรอคัดกรองมี 12 คนที่ปีก่อนพบความเสี่ยง และ 9 คนที่มีอายุ 80 ปีขึ้นไป',
      'หมู่บ้านที่มีผู้รอคัดกรองมากที่สุด คือ หมู่ที่ 2 บ้านสมมติ จำนวน 30 คน ซึ่งมี อสม. ผู้รับผิดชอบ 4 คน',
    ]);
  });

  it('a unit with nobody screened', () => {
    const result = points({
      screened: 0,
      waiting: 100,
      finals: [],
      volunteers: {
        finished: state(0, 0, 0),
        partWay: state(0, 0, 0),
        notStarted: state(8, 0, 100),
      },
    });
    expect(result.slice(0, 2)).toEqual([
      'ยังไม่มีผู้สูงอายุได้รับการคัดกรอง จากทั้งหมด 100 คน',
      'ยังไม่มี อสม. คนใดเริ่มคัดกรอง จากทั้งหมด 8 คน',
    ]);
  });

  it('a unit that has finished', () => {
    expect(
      points({
        screened: 100,
        waiting: 0,
        volunteers: {
          finished: state(8, 100, 0),
          partWay: state(0, 0, 0),
          notStarted: state(0, 0, 0),
        },
        priority: {
          riskLastYear: { people: 0, threeOrMore: 0 },
          aged80: { people: 0, riskLastYear: 0 },
          homebound: 0,
          inAnyGroup: 0,
        },
        villages: [makeVillage({ screened: 60 }), makeVillage({ villageNo: 2, screened: 40 })],
      }),
    ).toEqual([
      'คัดกรองผู้สูงอายุครบทั้ง 100 คนแล้ว ขณะที่ตลอดปีงบประมาณ 2569 คัดกรองได้ร้อยละ 94.0',
      'อสม. ทุกคนคัดกรองครบแล้ว',
    ]);
  });

  it('names no village when two share the first place or more people have none known', () => {
    const tie = [makeVillage({ waiting: 20 }), makeVillage({ villageNo: 2, waiting: 20 })];
    expect(points({ villages: tie }).join(' ')).not.toContain('หมู่บ้าน');
    const withoutVillage = { ...makeVillage(), waiting: 35 };
    expect(points({ withoutVillage }).join(' ')).not.toContain('หมู่บ้าน');
  });

  it('has nothing "not yet" done in a year that has ended', () => {
    const text = points({}, past, '2569').join(' ');
    expect(text).not.toMatch(/ยัง|เวลาที่ผ่านไป|ผู้รอ/);
  });
});
