import { describe, expect, it } from 'vitest';
import { describeStart, sortStartUnits } from './volunteer-start';

type PerJobs = [number, number, number, number];

const figures = (volunteers: PerJobs, waiting: PerJobs, waitingUnmatched = 0) => ({
  volunteers,
  waiting,
  waitingUnmatched,
});

describe('describeStart', () => {
  it.each([
    [
      figures([30, 5, 5, 60], [60, 10, 10, 10], 10),
      true,
      'อสม. 30 จาก 100 คน ยังไม่เริ่มทั้ง 3 งาน และดูแลร้อยละ 60.0 ของผู้สูงอายุที่รอคัดกรอง',
    ],
    [
      figures([30, 5, 5, 60], [60, 40, 0, 0]),
      false,
      'อสม. 30 จาก 100 คน ไม่ได้เริ่มทั้ง 3 งาน และดูแลร้อยละ 60.0 ของผู้สูงอายุที่ไม่ได้คัดกรอง',
    ],
    [figures([4, 0, 0, 0], [0, 0, 0, 0]), true, 'อสม. ทั้ง 4 คน ยังไม่เริ่มทั้ง 3 งาน'],
    [figures([0, 1, 2, 1], [0, 9, 0, 0]), true, 'อสม. ทั้ง 4 คน เริ่มแล้วอย่างน้อย 1 งาน'],
    [figures([0, 0, 0, 4], [0, 0, 0, 0]), true, 'อสม. ทั้ง 4 คน เริ่มครบ 3 งานแล้ว'],
  ])('puts the finding in one sentence', (data, isRunning, sentence) => {
    expect(describeStart(data, isRunning)).toBe(sentence);
  });
});

describe('sortStartUnits', () => {
  it('puts the unit with most people waiting with อสม. who have started none first', () => {
    const unit = (unitCode: string, none: number, waiting: number) => ({
      unitCode,
      unitName: unitCode,
      ...figures([none, 1, 0, 0], [waiting, 50, 0, 0]),
    });
    const units = [unit('A', 0, 0), unit('B', 1, 5), unit('C', 9, 5), unit('D', 1, 20)];
    expect(sortStartUnits(units).map((u) => u.unitCode)).toEqual(['D', 'C', 'B', 'A']);
  });
});
