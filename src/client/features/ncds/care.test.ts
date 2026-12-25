import { NCDS_STATUS_COLUMNS, type VolunteerCare } from '@shared/index';
import { describe, expect, it } from 'vitest';
import {
  buildCoverageBands,
  buildLoadBands,
  compareWithCare,
  describeCoverage,
  describeLoad,
  describeSexes,
  describeVillages,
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
const repeat = (n: number, items: string, care: Partial<VolunteerCare>) =>
  Array.from({ length: n }, (): [NcdsRecord, VolunteerCare] => [
    makeVolunteer(items),
    makeCare(care),
  ]);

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
      title: 'ประชาชนที่คัดกรองแล้ว เทียบกับผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล',
      figures: '5 คน เทียบกับ 20 คน คิดเป็นร้อยละ 25.0',
      percent: 25,
      note: 'ในความดูแลมีผู้ที่มีอายุ 35 ถึง 59 ปี 12 คน และ 60 ปีขึ้นไป 8 คน',
    });
    expect(chronic).toMatchObject({
      figures: 'อสม. 1 คน จาก 2 คน คิดเป็นร้อยละ 50.0',
      note: 'ผู้มีโรคเรื้อรังในความดูแลตามที่บันทึกไว้มี 5 คน',
    });
    expect(homebound).toMatchObject({ percent: 100 });
    expect(osk?.note).toContain('อาจทำแล้วแต่ยังไม่ได้บันทึก');
  });

  it('never shows a missing figure as zero', () => {
    expect(compareWithCare([makeVolunteer('110000')], new Map(), true)).toBeNull();

    const unstated = pair([makeVolunteer('010000'), makeCare()]);
    const [people, chronic] = compareWithCare(unstated.records, unstated.careOf, true) ?? [];
    expect(people).toMatchObject({ percent: null });
    expect(people?.figures).toContain('ไม่ได้ระบุจำนวน');
    expect(chronic).toMatchObject({ percent: null, figures: 'ไม่พบผู้ที่อยู่ในกลุ่มนี้ตามที่บันทึกไว้' });

    const mixed = pair(
      [makeVolunteer('010000'), makeCare()],
      [makeVolunteer('010000', screened(20)), makeCare()],
      // Nobody aged 35+ to compare the five with
      [makeVolunteer('010000', screened(5)), makeCare({ aged35To59: 0, aged60Plus: 0 })],
    );
    const [both] = compareWithCare(mixed.records, mixed.careOf, true) ?? [];
    expect(both?.percent).toBe(200);
    expect(both?.note).toContain('ไม่รวม อสม. 1 คนที่ข้อมูลไม่ได้ระบุจำนวนประชาชน');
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

  const describeOf = (few: [number, number], many: [number, number], small = 0) => {
    const load = (aged35To59: number) => ({ aged35To59, aged60Plus: 0 });
    const { records, careOf } = pair(
      ...repeat(few[0], '100000', load(5)),
      ...repeat(few[1], '000000', load(5)),
      ...repeat(many[0], '100000', load(30)),
      ...repeat(many[1], '000000', load(30)),
      ...repeat(small, '000000', load(18)),
    );
    return describeLoad(buildLoadBands(records, careOf), true);
  };

  it('says alike, apart or too few, and claims no cause', () => {
    expect(describeOf([10, 10], [11, 9])).toBe(
      'อสม. ที่ดูแลคนมากและคนน้อยเริ่มงานแล้วใกล้เคียงกัน คือ ร้อยละ 50.0 ถึง 55.0',
    );
    expect(describeOf([15, 5], [5, 15], 2)).toBe(
      'กลุ่มที่ดูแลตั้งแต่ 26 คนขึ้นไป เริ่มงานแล้วน้อยที่สุด คือ ร้อยละ 25.0 ส่วนกลุ่มที่ดูแลไม่เกิน 10 คน เริ่มงานแล้วมากที่สุด คือ ร้อยละ 75.0 ทั้งนี้ไม่รวมกลุ่มที่มี อสม. ไม่ถึง 10 คน',
    );
    expect(describeOf([10, 0], [10, 0])).toBe('อสม. ทุกกลุ่มเริ่มงานแล้วเท่ากัน คือ ร้อยละ 100.0');
    expect(describeOf([10, 0], [9, 0])).toBe('มีกลุ่มที่มี อสม. ตั้งแต่ 10 คนขึ้นไปไม่ถึง 2 กลุ่ม จึงเทียบกันไม่ได้');
    expect(describeOf([0, 10], [0, 10])).toBe('ยังไม่มี อสม. กลุ่มใดเริ่มงาน');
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
    expect(describeSexes(groups, true)).toBe(
      'อสม. หญิงยังไม่ได้เริ่มงาน 1 คน จาก 3 คน ส่วน อสม. ชาย 1 คน จาก 1 คน',
    );
    expect(describeSexes(groupBySex([of('นาง', '100000')]).groups, true)).toBe(
      'อสม. หญิงทุกคนเริ่มงานแล้ว',
    );
    const many = groupBySex([
      ...Array.from({ length: 10 }, (_, i) => of('นาง', i < 3 ? '000000' : '100000')),
      ...Array.from({ length: 10 }, (_, i) => of('นาย', i < 5 ? '000000' : '100000')),
    ]);
    expect(describeSexes(many.groups, false)).toBe(
      'อสม. หญิงไม่ได้เริ่มงานร้อยละ 30.0 ส่วน อสม. ชายร้อยละ 50.0',
    );
    expect(describeSexes([], true)).toBe('ระบุเพศของ อสม. จากคำนำหน้าชื่อไม่ได้');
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
    expect(describeCoverage(coverage?.bands ?? [], true)).toBe(
      'ในกลุ่ม อสม. ที่คัดกรองประชาชนแล้วและมีข้อมูลให้เทียบ 9 คน มี 6 คนที่คัดกรองได้ตั้งแต่ครึ่งหนึ่งของจำนวนผู้ที่อยู่ในความดูแล',
    );
  });

  it('says so when nobody can be banded or nobody has screened', () => {
    expect(buildCoverageBands([makeVolunteer('000000')], new Map(), true)).toBeNull();
    const { records, careOf } = pair([makeVolunteer('000000'), inCare]);
    const coverage = buildCoverageBands(records, careOf, true);
    expect(describeCoverage(coverage?.bands ?? [], true)).toBe(
      'ในกลุ่ม อสม. ที่มีข้อมูลให้เทียบ ยังไม่มีผู้ใดคัดกรองประชาชน',
    );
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
    expect(describeVillages(villages, true)).toBe(
      'หมู่บ้านที่มี อสม. ที่ยังไม่ได้เริ่มงานมากที่สุด คือ หมู่ที่ 4 บ้านสี่ จำนวน 1 คน จาก 2 คน',
    );
  });

  it('names the tambon only when the unit has more than one, and handles ties', () => {
    const { records, careOf } = pair(
      [makeVolunteer('000000'), at(1, 'บ้านหนึ่ง')],
      [makeVolunteer('000000'), at(1, 'บ้านเหนือ', 'บ้านหนุน')],
    );
    const villages = groupByVillage(records, careOf);
    expect(villages.map((v) => v.name)).toEqual([
      'หมู่ที่ 1 บ้านหนึ่ง ต.บ้านกลาง',
      'หมู่ที่ 1 บ้านเหนือ ต.บ้านหนุน',
    ]);
    expect(describeVillages(villages, false)).toBe(
      'หมู่บ้านที่มี อสม. ที่ไม่ได้เริ่มงานมากที่สุด คือ หมู่ที่ 1 บ้านหนึ่ง ต.บ้านกลาง และหมู่ที่ 1 บ้านเหนือ ต.บ้านหนุน แห่งละ 1 คน',
    );
  });

  it('says that every village has started', () => {
    const { records, careOf } = pair([makeVolunteer('100000'), at(1, 'บ้านหนึ่ง')]);
    expect(describeVillages(groupByVillage(records, careOf), true)).toBe(
      'อสม. ในทุกหมู่บ้านเริ่มงานแล้วทุกคน',
    );
  });
});
