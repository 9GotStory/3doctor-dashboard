import { describe, expect, it } from 'vitest';
import {
  buildHeadline,
  buildItemPace,
  buildStageRows,
  describeLastYear,
  summarizeProgress,
} from './progress';
import { makeCitizens, makeVolunteer } from './test-fixtures';

const many = (count: number, items: string) =>
  Array.from({ length: count }, () => makeVolunteer(items));
const headline = (groups: Array<[number, string]>, isRunning = true) =>
  buildHeadline(summarizeProgress(groups.flatMap(([n, items]) => many(n, items))), isRunning);

describe('summarizeProgress', () => {
  it('counts stages and items', () => {
    const progress = summarizeProgress([
      makeVolunteer('000000'),
      makeVolunteer('010000'),
      makeVolunteer('111111'),
    ]);
    expect(progress).toEqual({
      total: 3,
      stages: {
        notStarted: 1,
        selfPending: 1,
        citizensPending: 0,
        advicePending: 0,
        partial: 0,
        complete: 1,
      },
      itemsDone: [1, 2, 1, 1, 1, 1],
    });
  });
});

describe('buildHeadline (#87)', () => {
  it.each<[string, Array<[number, string]>, string]>([
    [
      'both groups',
      [
        [3, '000000'],
        [2, '010000'],
        [5, '110000'],
      ],
      'อสม. 3 จาก 10 คน ยังไม่เริ่มงาน',
    ],
    [
      'only volunteers who have not started',
      [
        [1, '000000'],
        [1, '110000'],
      ],
      'อสม. 1 จาก 2 คน ยังไม่เริ่มงาน',
    ],
    [
      'only volunteers who left out themselves',
      [
        [1, '010000'],
        [1, '110000'],
      ],
      'อสม. 1 จาก 2 คน ยังไม่คัดกรองตนเอง',
    ],
    ['nobody started', [[4, '000000']], 'อสม. ทั้ง 4 คนยังไม่เริ่มงาน'],
    ['everybody past the first two stages', [[4, '110000']], 'อสม. ทั้ง 4 คนเริ่มงานแล้ว'],
    [
      'some completed',
      [
        [3, '110000'],
        [1, '111111'],
      ],
      'อสม. 1 จาก 4 คน ทำครบทั้ง 6 รายการแล้ว',
    ],
    ['all completed', [[4, '111111']], 'อสม. ทั้ง 4 คนทำครบทั้ง 6 รายการแล้ว'],
    ['everybody left out themselves', [[3, '010000']], 'อสม. ทั้ง 3 คนยังไม่คัดกรองตนเอง'],
    ['a single volunteer', [[1, '000000']], 'อสม. 1 คนยังไม่เริ่มงาน'],
    ['no data', [], 'ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก'],
  ])('%s', (_, groups, expected) => {
    expect(headline(groups)).toBe(expected);
  });

  it('states the result of a past year instead of what is still to do', () => {
    expect(
      headline(
        [
          [8, '111111'],
          [1, '000000'],
          [1, '110000'],
        ],
        false,
      ),
    ).toBe('อสม. 8 จาก 10 คน ทำครบทั้ง 6 รายการ');
    expect(headline([[2, '110000']], false)).toBe('ไม่มี อสม. ที่ทำครบทั้ง 6 รายการ');
    expect(headline([[2, '000000']], false)).toBe('อสม. ทั้ง 2 คนไม่ได้เริ่มงาน');
  });
});

describe('buildStageRows (#162)', () => {
  const names = (isRunning: boolean) =>
    buildStageRows(summarizeProgress([]), isRunning).map((row) => row.name);

  it('names each stage by what is still to be done, without "yet" in a past year', () => {
    expect(names(true)).toEqual([
      'ยังไม่เริ่มงาน',
      'ยังไม่คัดกรองตนเอง',
      'ยังไม่คัดกรองประชาชน',
      'ยังไม่ให้คำแนะนำ',
      'ยังทำไม่ครบ 6 รายการ',
      'ทำครบ 6 รายการ',
    ]);
    expect(names(false)).toEqual([
      'ไม่ได้เริ่มงาน',
      'ไม่ได้คัดกรองตนเอง',
      'ไม่ได้คัดกรองประชาชน',
      'ไม่ได้ให้คำแนะนำ',
      'ทำไม่ครบ 6 รายการ',
      'ทำครบ 6 รายการ',
    ]);
  });
});

describe('describeLastYear (#87)', () => {
  const last = {
    budgetYear: '2569',
    total: 1200,
    itemsDone: [6, 6, 6, 6, 6, 6],
    citizens: makeCitizens({ 10: 1 }),
    complete: 1100,
    completeStillListed: 1050,
    completeNotStarted: 40,
  };

  it('says what became of those who finished', () => {
    expect(describeLastYear(last, '2570', true)).toBe(
      'เมื่อสิ้นปีงบประมาณ 2569 อสม. 1,100 จาก 1,200 คน ทำครบทั้ง 6 รายการ ในจำนวนนี้ยังอยู่ในบัญชีของปีนี้ 1,050 คน และมี 40 คนที่ปีนี้ยังไม่เริ่มงาน',
    );
  });

  it('words a zero instead of printing it', () => {
    expect(describeLastYear({ ...last, completeNotStarted: 0 }, '2570', true)).toMatch(
      /1,050 คน และทุกคนเริ่มงานแล้ว$/,
    );
    expect(describeLastYear({ ...last, completeStillListed: 0 }, '2570', true)).toMatch(
      /ทำครบทั้ง 6 รายการ แต่ไม่มีผู้ใดอยู่ในบัญชีของปีนี้$/,
    );
    expect(describeLastYear({ ...last, complete: 0 }, '2570', true)).toBe(
      'เมื่อสิ้นปีงบประมาณ 2569 ไม่มี อสม. ที่ทำครบทั้ง 6 รายการ',
    );
  });

  it('does not call a past year "this year"', () => {
    expect(describeLastYear({ ...last, budgetYear: '2568' }, '2569', false)).toMatch(
      /ในจำนวนนี้อยู่ในบัญชีของปีงบประมาณ 2569 1,050 คน และมี 40 คนที่ไม่ได้เริ่มงานในปีนั้น$/,
    );
  });
});

describe('item pace (#87)', () => {
  const pace = (itemsDone: number[]) =>
    buildItemPace({ ...summarizeProgress([]), total: 100, itemsDone }, null);

  it('puts each share next to how last year ended', () => {
    const items = buildItemPace(
      { ...summarizeProgress([]), total: 200, itemsDone: [100, 50, 0, 0, 0, 0] },
      {
        budgetYear: '2569',
        total: 50,
        itemsDone: [49, 0, 0, 0, 0, 0],
        citizens: makeCitizens({ 10: 1 }),
        complete: 0,
        completeStillListed: 0,
        completeNotStarted: 0,
      },
    );
    expect(items[0]).toEqual({
      name: 'คัดกรองตนเอง',
      done: 100,
      percent: 50,
      previousPercent: 98,
    });
    expect(items[1]?.previousPercent).toBe(0);
    expect(pace([1, 0, 0, 0, 0, 0])[0]?.previousPercent).toBeNull();
  });
});
