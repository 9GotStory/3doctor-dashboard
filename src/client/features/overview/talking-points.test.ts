import { describe, expect, it } from 'vitest';
import { buildTalkingPoints, formatVillage } from './talking-points';
import { makeUnitRow } from './test-fixtures';

const VILLAGES = [
  { tambon: 'บ้านกลาง', villageNo: 9, villageName: 'บ้านวังดิน', count: 40 },
  { tambon: 'บ้านกลาง', villageNo: null, villageName: '', count: 50 },
];
const FULL = makeUnitRow('A', {
  elderlyCoveragePercent: 10,
  elderlyWait: 90,
  ncdsTotal: 1200,
  ncdsDone: [1200, 900, 5, 700, 20, 30],
  carbTotal: 1200,
  carbDone: [100, 12],
});

describe('buildTalkingPoints', () => {
  it('states the backlog, its rank, the least-done item and the citizens counted', () => {
    const larger = makeUnitRow('B', { elderlyCoveragePercent: 20, elderlyWait: 91 });
    const equal = makeUnitRow('C', { elderlyCoveragePercent: 20, elderlyWait: 90 });
    const noData = makeUnitRow('D', {});
    expect(buildTalkingPoints(FULL, [equal, FULL, larger, noData])).toEqual([
      'ผู้สูงอายุรอคัดกรอง 90 คน มากเป็นอันดับ 2 จาก 3 แห่ง',
      'รายการของ NCDs ที่ทำน้อยที่สุดคือ “ให้คำแนะนำ” 5 จาก 1,200 คน',
      'อสม. นับคาร์บให้ประชาชนแล้ว 12 จาก 1,200 คน',
    ]);
  });

  it('gives no rank to a unit that stands alone', () => {
    expect(buildTalkingPoints(FULL, [FULL])[0]).toBe('ผู้สูงอายุรอคัดกรอง 90 คน');
  });

  it.each([
    [[3, 1, 0, 1, 0, 0], 'ยังไม่มีผลงาน NCDs 3 รายการ ได้แก่ ให้คำแนะนำ เยี่ยมบ้าน และร่วมรณรงค์'],
    [[3, 1, 1, 1, 0, 1], 'ยังไม่มีผลงาน NCDs รายการ “เยี่ยมบ้าน”'],
    [[0, 0, 0, 0, 0, 0], 'ยังไม่มีผลงาน NCDs ทั้ง 6 รายการ'],
    [
      [2, 2, 3, 3, 3, 3],
      'รายการของ NCDs ที่ทำน้อยที่สุดคือ “คัดกรองตนเอง” และ “คัดกรองประชาชน” รายการละ 2 จาก 4 คน',
    ],
    [[2, 2, 2, 2, 2, 2], 'อสม. ทำ NCDs ทั้ง 6 รายการเท่ากัน รายการละ 2 จาก 4 คน'],
    [[4, 4, 4, 4, 4, 4], 'อสม. ทุกคนทำ NCDs ครบทั้ง 6 รายการแล้ว'],
  ])('names NCDs items for %j', (ncdsDone, sentence) => {
    const row = makeUnitRow('A', { ncdsTotal: 4, ncdsDone });
    expect(buildTalkingPoints(row, [row])).toEqual([sentence]);
  });

  it('says when nobody is waiting and nobody has counted for citizens', () => {
    const row = makeUnitRow('A', { elderlyCoveragePercent: 100, elderlyScreened: 5, carbTotal: 4 });
    expect(buildTalkingPoints(row, [row])).toEqual([
      'คัดกรองผู้สูงอายุครบทุกคนแล้ว',
      'ยังไม่มี อสม. ที่นับคาร์บให้ประชาชน',
    ]);
  });

  it('says nothing about jobs without data', () => {
    const row = makeUnitRow('A', {});
    expect(buildTalkingPoints(row, [row])).toEqual([]);
  });
});

it('names the tambon only when the unit covers several', () => {
  expect(formatVillage(VILLAGES[0]!, true)).toBe('ต.บ้านกลาง หมู่ 9 บ้านวังดิน');
  expect(formatVillage(VILLAGES[1]!, false)).toBe('ไม่ระบุหมู่บ้าน');
});
