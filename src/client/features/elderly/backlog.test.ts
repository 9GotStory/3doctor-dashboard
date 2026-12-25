import { describe, expect, it } from 'vitest';
import { buildBacklogBins, describeBacklog, describeSpread } from './backlog';
import { makeTotal } from './test-fixtures';

const states = (
  [finished, partWay, notStarted]: [number, number, number],
  [partWaiting, idleWaiting]: [number, number],
) => ({
  finished: { volunteers: finished, screened: finished * 5, waiting: 0 },
  partWay: { volunteers: partWay, screened: partWay, waiting: partWaiting },
  notStarted: { volunteers: notStarted, screened: 0, waiting: idleWaiting },
});

describe('describeBacklog', () => {
  it('gives the share who finished once started, and who holds the backlog', () => {
    expect(describeBacklog(makeTotal().volunteers, 0, true)).toBe(
      'อสม. ที่เริ่มคัดกรองแล้ว 5 คน คัดกรองครบแล้ว 3 คน คิดเป็นร้อยละ 60.0 ส่วน อสม. ที่ยังไม่ได้คัดกรองผู้ใด 5 คน รับผิดชอบผู้ที่ยังรอคัดกรอง 30 คน คิดเป็นร้อยละ 75.0 ของผู้ที่ยังรอคัดกรองทั้งหมด งานจึงค้างอยู่ที่การเริ่มต้นมากกว่าความเร็วหลังเริ่ม',
    );
  });

  it('draws no conclusion when the backlog is with those who have started', () => {
    expect(describeBacklog(states([3, 2, 5], [30, 10]), 0, true)).not.toContain('งานจึงค้าง');
    expect(describeBacklog(states([1, 4, 5], [10, 30]), 0, true)).not.toContain('งานจึงค้าง');
  });

  it('words a scope where every อสม. has started', () => {
    expect(describeBacklog(states([3, 2, 0], [10, 0]), 0, true)).toBe(
      'อสม. ทั้ง 5 คนเริ่มคัดกรองแล้ว ในจำนวนนี้คัดกรองครบแล้ว 3 คน คิดเป็นร้อยละ 60.0 ผู้ที่ยังรอคัดกรอง 10 คนอยู่ในความรับผิดชอบของ อสม. ที่คัดกรองแล้วบางส่วน 2 คน',
    );
  });

  it('words a scope where nobody has started, and one where everybody has finished', () => {
    expect(describeBacklog(states([0, 0, 4], [0, 12]), 0, true)).toBe(
      'ยังไม่มี อสม. คนใดเริ่มคัดกรอง จากทั้งหมด 4 คน มีผู้ที่ยังรอคัดกรอง 12 คน',
    );
    expect(describeBacklog(states([4, 0, 0], [0, 0]), 0, true)).toBe(
      'อสม. ทั้ง 4 คนคัดกรองผู้สูงอายุในความรับผิดชอบครบแล้ว',
    );
  });

  it('leaves people without a named อสม. out of the share, and says so', () => {
    const text = describeBacklog(makeTotal().volunteers, 20, true);
    expect(text).toContain('คิดเป็นร้อยละ 75.0 ของผู้ที่ยังรอคัดกรองซึ่งบัญชีระบุชื่อ อสม.');
    expect(text).not.toContain('ทั้งหมด');
  });

  it('does not say "yet" about a year that has ended', () => {
    const text = describeBacklog(makeTotal().volunteers, 0, false);
    expect(text).not.toContain('ยัง');
    expect(text).not.toContain('งานจึงค้าง');
  });
});

describe('the histogram of people waiting per อสม.', () => {
  const backlog = [
    { waiting: 1, volunteers: 4 },
    { waiting: 5, volunteers: 10 },
    { waiting: 9, volunteers: 4 },
    { waiting: 15, volunteers: 1 },
    { waiting: 24, volunteers: 1 },
  ];

  it('keeps every number of people as a column and gathers the last ones', () => {
    const bins = buildBacklogBins(backlog);
    expect(bins).toHaveLength(15);
    expect(bins[1]).toEqual({ waiting: 2, volunteers: 0 });
    expect(bins.at(-1)).toEqual({ waiting: 15, volunteers: 2 });
    expect(bins.reduce((sum, b) => sum + b.volunteers, 0)).toBe(20);
  });

  it('says where the middle half is, and the most', () => {
    expect(describeSpread(backlog, true)).toBe(
      'นับเฉพาะ อสม. 20 คนที่ยังมีผู้รอคัดกรอง เกินครึ่งมีผู้รอคัดกรองคนละ 5 ถึง 9 คน และมากที่สุดคนละ 24 คน',
    );
    expect(describeSpread([{ waiting: 5, volunteers: 2 }], true)).toBe(
      'นับเฉพาะ อสม. 2 คนที่ยังมีผู้รอคัดกรอง แต่ละคนมีผู้รอคัดกรอง 5 คน',
    );
  });
});
