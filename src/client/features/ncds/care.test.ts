import { NCDS_STATUS_COLUMNS, type VolunteerCare } from '@shared/index';
import { describe, expect, it } from 'vitest';
import {
  buildCoverageBands,
  buildLoadBands,
  compareWithCare,
  groupBySex,
  groupByVillage,
  type CareByRecord,
} from './care';
import { makeCare, makeVolunteer } from './test-fixtures';
import type { NcdsRecord } from './types';

const CITIZENS = NCDS_STATUS_COLUMNS[1];
const screened = (count: number) => ({ [CITIZENS]: `ดำเนินการสำเร็จ (${count} คน)` });

function pair(...entries: Array<[NcdsRecord, VolunteerCare | null]>) {
  return { records: entries.map(([r]) => r), careOf: new Map(entries) as CareByRecord };
}
describe('compareWithCare (#90)', () => {
  it('compares each kind of work with the people it is for', () => {
    const { records, careOf } = pair(
      [
        makeVolunteer('011110', screened(5)),
        makeCare({ chronicDisease: 2, homebound: 1, oskMembers: 1 }),
      ],
      [makeVolunteer('000000'), makeCare({ chronicDisease: 3, oskMembers: 2 })],
      [makeVolunteer('011111', screened(90)), null],
    );
    const [people, chronic, homebound, osk] = compareWithCare(records, careOf, true) ?? [];
    expect(people).toEqual({
      title: 'ประชาชนที่คัดกรองแล้ว',
      figures: '5 คน เทียบกับผู้ที่มีอายุ 35 ปีขึ้นไป 20 คน (25.0%)',
      percent: 25,
      note: 'อายุ 35 ถึง 59 ปี 12 คน และ 60 ปีขึ้นไป 8 คน',
    });
    expect(chronic).toMatchObject({
      title: 'อสม. ที่ดูแลผู้มีโรคเรื้อรังและให้คำแนะนำแล้ว',
      figures: '1 จาก 2 คน (50.0%)',
      note: 'ผู้มีโรคเรื้อรังในความดูแล 5 คน',
    });
    expect(homebound).toMatchObject({ percent: 100 });
    expect(osk).toMatchObject({ percent: 50, note: 'สมาชิก อสค. ในความดูแล 3 คน' });
  });

  it('never shows a missing figure as zero', () => {
    expect(compareWithCare([makeVolunteer('110000')], new Map(), true)).toBeNull();

    const unstated = pair([makeVolunteer('010000'), makeCare()]);
    const [people, chronic] = compareWithCare(unstated.records, unstated.careOf, true) ?? [];
    expect(people).toMatchObject({ percent: null });
    expect(people?.figures).toContain('ไม่ได้ระบุจำนวน');
    expect(chronic).toMatchObject({ percent: null, figures: 'ฐานข้อมูล อสม. ไม่มีผู้ที่อยู่ในกลุ่มนี้' });

    const mixed = pair(
      [makeVolunteer('010000'), makeCare()],
      [makeVolunteer('010000', screened(20)), makeCare()],
      // Nobody aged 35+ to compare the five with
      [makeVolunteer('010000', screened(5)), makeCare({ aged35To59: 0, aged60Plus: 0 })],
    );
    const [both] = compareWithCare(mixed.records, mixed.careOf, true) ?? [];
    expect(both?.percent).toBe(200);
  });
});

describe('load bands (#90)', () => {
  it('bands by people aged 35 and over, at the edges too', () => {
    const { records, careOf } = pair(
      ...[0, 10, 11, 15, 16, 20, 21, 25, 26, 80].map((n): [NcdsRecord, VolunteerCare] => [
        makeVolunteer(n < 16 ? '100000' : '000000'),
        makeCare({ aged35To59: n, aged60Plus: 0 }),
      ]),
      [makeVolunteer('100000'), null],
    );
    const bands = buildLoadBands(records, careOf);
    expect(bands.map((b) => b.volunteers)).toEqual([2, 2, 2, 2, 2]);
    expect(bands.map((b) => b.percent)).toEqual([100, 100, 0, 0, 0]);
    expect(buildLoadBands([], careOf).map((b) => b.percent)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('groupBySex (#90)', () => {
  it('reads the prefix and keeps the rest apart', () => {
    const of = (prefix: string, items: string) => makeVolunteer(items, { คำนำหน้า: prefix });
    const { groups, unknown } = groupBySex([
      of('นาง', '100000'),
      of('นางสาว', '000000'),
      of('น.ส.', '100000'),
      of('นาย', '000000'),
      of('ส.ต.', '000000'),
    ]);
    expect(groups.map((g) => [g.name, g.total, g.stages.notStarted])).toEqual([
      ['อสม. หญิง', 3, 1],
      ['อสม. ชาย', 1, 1],
    ]);
    expect(unknown).toBe(1);
  });
});

describe('coverage bands (#90)', () => {
  const inCare = makeCare({ aged35To59: 10, aged60Plus: 10 });

  it('bands the share screened and leaves out those without both figures', () => {
    const { records, careOf } = pair(
      ...[4, 5, 9, 10, 14, 15, 19, 20, 60].map((n): [NcdsRecord, VolunteerCare] => [
        makeVolunteer('010000', screened(n)),
        inCare,
      ]),
      [makeVolunteer('000000'), inCare],
      [makeVolunteer('010000'), inCare],
      [makeVolunteer('000000'), makeCare({ aged35To59: 0, aged60Plus: 0 })],
      [makeVolunteer('000000'), null],
    );
    const coverage = buildCoverageBands(records, careOf, true);
    expect(coverage?.bands.map((b) => b.volunteers)).toEqual([1, 1, 2, 2, 2, 2]);
    expect(coverage?.leftOut).toBe(3);
  });

  it('has no bands when nobody can be compared, and names the first by the year', () => {
    expect(buildCoverageBands([makeVolunteer('000000')], new Map(), true)).toBeNull();
    const { records, careOf } = pair([makeVolunteer('000000'), inCare]);
    const first = (isRunning: boolean) =>
      buildCoverageBands(records, careOf, isRunning)?.bands[0]?.name;
    expect(first(true)).toBe('ยังไม่คัดกรอง');
    expect(first(false)).toBe('ไม่ได้คัดกรอง');
  });
});

describe('groupByVillage (#90)', () => {
  const at = (villageNo: number, villageName: string, tambon = 'บ้านกลาง') =>
    makeCare({ village: { tambon, villageNo, villageName } });

  it('puts the most not started first and the unmatched last, and drops nobody', () => {
    const { records, careOf } = pair(
      [makeVolunteer('000000'), null],
      [makeVolunteer('000000'), null],
      [makeVolunteer('100000'), at(1, 'บ้านหนึ่ง')],
      [makeVolunteer('000000'), at(4, 'บ้านสี่')],
      [makeVolunteer('100000'), at(4, 'บ้านสี่')],
    );
    const villages = groupByVillage(records, careOf);
    expect(villages.map((v) => [v.name, v.total, v.stages.notStarted])).toEqual([
      ['หมู่ที่ 4 บ้านสี่', 2, 1],
      ['หมู่ที่ 1 บ้านหนึ่ง', 1, 0],
      ['ยังระบุหมู่บ้านไม่ได้', 2, 2],
    ]);
  });

  it('names the tambon only when the unit has more than one', () => {
    const { records, careOf } = pair(
      [makeVolunteer('000000'), at(1, 'บ้านหนึ่ง')],
      [makeVolunteer('000000'), at(1, 'บ้านเหนือ', 'บ้านหนุน')],
    );
    const villages = groupByVillage(records, careOf);
    expect(villages.map((v) => v.name)).toEqual([
      'หมู่ที่ 1 บ้านหนึ่ง ต.บ้านกลาง',
      'หมู่ที่ 1 บ้านเหนือ ต.บ้านหนุน',
    ]);
  });
});
