import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import {
  buildHeadline,
  buildItemPace,
  describeItemPace,
  describeLastYear,
  summarizeProgress,
} from './progress';
import { makeCitizens, makeVolunteer } from './test-fixtures';

const many = (count: number, items: string) =>
  Array.from({ length: count }, () => makeVolunteer(items));
const headline = (groups: Array<[number, string]>, isRunning = true) =>
  buildHeadline(summarizeProgress(groups.flatMap(([n, items]) => many(n, items))), isRunning).join(
    '',
  );

describe('summarizeProgress', () => {
  it('counts stages, items and units, leaving an unknown unit out of the units', () => {
    const progress = summarizeProgress([
      makeVolunteer('000000'),
      makeVolunteer('010000', { unit_code: '90002' }),
      makeVolunteer('111111', { unit_code: undefined }),
    ]);
    expect(progress).toEqual({
      total: 3,
      unitCount: 2,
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
      'อสม. 3 คน จาก 10 คน ยังไม่ได้เริ่มงานรายการใดเลย และอีก 2 คนคัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง',
    ],
    [
      'only volunteers who have not started',
      [
        [1, '000000'],
        [1, '110000'],
      ],
      'อสม. 1 คน จาก 2 คน ยังไม่ได้เริ่มงานรายการใดเลย ',
    ],
    [
      'only volunteers who left out themselves',
      [
        [1, '010000'],
        [1, '110000'],
      ],
      'อสม. ทั้ง 2 คนเริ่มงานแล้ว แต่ 1 คนยังไม่ได้คัดกรองตนเอง',
    ],
    ['nobody started', [[4, '000000']], 'อสม. ทั้ง 4 คนยังไม่ได้เริ่มงานรายการใดเลย'],
    [
      'everybody past the first two stages',
      [[4, '110000']],
      'อสม. ทั้ง 4 คนเริ่มงานแล้ว แต่ยังไม่มีผู้ใดทำครบทั้ง 6 รายการ',
    ],
    [
      'some completed',
      [
        [3, '110000'],
        [1, '111111'],
      ],
      'อสม. ทั้ง 4 คนเริ่มงานแล้ว และ 1 คนทำครบทั้ง 6 รายการแล้ว',
    ],
    ['all completed', [[4, '111111']], 'อสม. ทั้ง 4 คนทำครบทั้ง 6 รายการแล้ว'],
    [
      'everybody left out themselves',
      [[3, '010000']],
      'อสม. ทั้ง 3 คนคัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง',
    ],
    ['a single volunteer', [[1, '000000']], 'อสม. 1 คนยังไม่ได้เริ่มงานรายการใดเลย'],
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
    ).toBe('อสม. 8 คน จาก 10 คน ทำครบทั้ง 6 รายการ และอีก 1 คนไม่ได้เริ่มงานรายการใดเลย');
    expect(headline([[2, '110000']], false)).toBe('ไม่มี อสม. คนใดทำครบทั้ง 6 รายการ ');
    expect(
      headline(
        [
          [2, '000000'],
          [1, '110000'],
        ],
        false,
      ),
    ).toBe('ไม่มี อสม. คนใดทำครบทั้ง 6 รายการ โดยมี อสม. 2 คนที่ไม่ได้เริ่มงานรายการใดเลย');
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
      'เมื่อสิ้นปีงบประมาณ 2569 อสม. 1,100 คน จาก 1,200 คน ทำครบทั้ง 6 รายการ ในจำนวนนี้ยังอยู่ในบัญชีของปีนี้ 1,050 คน และมี 40 คนที่ปีนี้ยังไม่ได้เริ่มงาน',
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
      'เมื่อสิ้นปีงบประมาณ 2569 ไม่มี อสม. คนใดทำครบทั้ง 6 รายการ',
    );
  });

  it('does not call a past year "this year"', () => {
    expect(describeLastYear({ ...last, budgetYear: '2568' }, '2569', false)).toMatch(
      /ในจำนวนนี้อยู่ในบัญชีของปีงบประมาณ 2569 1,050 คน และมี 40 คนที่ไม่ได้เริ่มงานในปีนั้น$/,
    );
  });
});

describe('item pace (#87)', () => {
  // 85 of 365 days: 23.3% of the fiscal year
  const running = getFiscalYearProgress('2570', new Date('2026-12-24T05:00:00Z'));
  const past = getFiscalYearProgress('2569', new Date('2026-12-24T05:00:00Z'));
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

  it.each([
    [
      [40, 50, 15, 5, 2, 12],
      'งาน 2 รายการ จาก 6 รายการ คืบหน้าเร็วกว่าเวลาที่ผ่านไป ได้แก่ การคัดกรองตนเอง และการคัดกรองประชาชน ส่วนการสร้าง อสค. และการเยี่ยมบ้าน มี อสม. ทำแล้วไม่ถึงร้อยละ 10',
    ],
    [[40, 12, 12, 12, 12, 12], 'งาน 1 รายการ จาก 6 รายการ คืบหน้าเร็วกว่าเวลาที่ผ่านไป คือ การคัดกรองตนเอง'],
    [[90, 90, 90, 90, 90, 90], 'งานทั้ง 6 รายการคืบหน้าเร็วกว่าเวลาที่ผ่านไป'],
    [
      [0, 0, 0, 0, 0, 0],
      'ยังไม่มีงานรายการใดคืบหน้าเร็วกว่าเวลาที่ผ่านไป และทุกรายการมี อสม. ทำแล้วไม่ถึงร้อยละ 10',
    ],
    [
      [20, 20, 20, 20, 20, 3],
      'ยังไม่มีงานรายการใดคืบหน้าเร็วกว่าเวลาที่ผ่านไป โดยการร่วมรณรงค์ มี อสม. ทำแล้วไม่ถึงร้อยละ 10',
    ],
  ])('names the items ahead and the items hardly begun: %j', (done, expected) => {
    expect(describeItemPace(pace(done), running)).toBe(expected);
  });

  it('gives a past year its highest and lowest item, not a pace', () => {
    expect(describeItemPace(pace([99, 98, 97, 96, 90, 95]), past)).toBe(
      'งานที่ อสม. ทำได้มากที่สุดคือการคัดกรองตนเอง ร้อยละ 99.0 และน้อยที่สุดคือการเยี่ยมบ้าน ร้อยละ 90.0',
    );
  });
});
