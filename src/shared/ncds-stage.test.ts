import { describe, expect, it } from 'vitest';
import {
  countByCitizensScreened,
  getNcdsStage,
  getNextNcdsItem,
  isStatusDone,
  NCDS_STATUS_COLUMNS,
  readNcdsItems,
  readStatusHeadCount,
} from './ncds-stage';

const items = (pattern: string) => [...pattern].map((c) => c === '1');
const ALL_PATTERNS = Array.from({ length: 64 }, (_, n) => n.toString(2).padStart(6, '0'));

describe('readStatusHeadCount', () => {
  it.each([
    ['ดำเนินการสำเร็จ (3 คน)', 3],
    ['ดำเนินการสำเร็จ (1,005 คน)', 1005],
    ['ดำเนินการสำเร็จ (0 คน)', 0],
    ['ดำเนินการสำเร็จ', null],
    [undefined, null],
  ])('reads %j as %j', (value, expected) => expect(readStatusHeadCount(value)).toBe(expected));
});

describe('countByCitizensScreened', () => {
  const record = (status: string) => ({ [NCDS_STATUS_COLUMNS[1]]: status });

  it('puts each อสม. in the bin of their head count, with one open bin at the top', () => {
    const { bins, unstated } = countByCitizensScreened([
      record('ยังไม่ได้ดำเนินการ'),
      record('ดำเนินการสำเร็จ (1 คน)'),
      record('ดำเนินการสำเร็จ (25 คน)'),
      record('ดำเนินการสำเร็จ (26 คน)'),
      record('ดำเนินการสำเร็จ (1,005 คน)'),
    ]);
    expect(bins).toHaveLength(27);
    expect([bins[0], bins[1], bins[25], bins[26]]).toEqual([1, 1, 1, 2]);
    expect(unstated).toBe(0);
  });

  it('counts a done status without a head count apart, never as zero', () => {
    const { bins, unstated } = countByCitizensScreened([record('ดำเนินการสำเร็จ')]);
    expect(unstated).toBe(1);
    expect(bins.every((n) => n === 0)).toBe(true);
  });
});

describe('isStatusDone', () => {
  it.each(['ดำเนินการสำเร็จ', 'ดำเนินการสำเร็จ (3 คน)', '  ดำเนินการสำเร็จ  ', 'ผ่าน', 'done', 'true', 1])(
    'reads %j as done',
    (value) => expect(isStatusDone(value)).toBe(true),
  );
  it.each(['ยังไม่ได้ดำเนินการ', 'ไม่ผ่าน', '', null, undefined, 0])('reads %j as not done', (value) =>
    expect(isStatusDone(value)).toBe(false),
  );
});

describe('getNcdsStage (#87)', () => {
  it('puts every one of the 64 patterns in the stage its screenings and advice call for', () => {
    // The first pattern that matches names the stage
    const rules = [
      [/^0{6}$/, 'notStarted'],
      [/^1{6}$/, 'complete'],
      [/^0/, 'selfPending'],
      [/^10/, 'citizensPending'],
      [/^110/, 'advicePending'],
      [/^111/, 'partial'],
    ] as const;
    const counts: Record<string, number> = {};
    for (const pattern of ALL_PATTERNS) {
      const stage = getNcdsStage(items(pattern));
      expect(stage, pattern).toBe(rules.find(([rule]) => rule.test(pattern))?.[1]);
      counts[stage] = (counts[stage] ?? 0) + 1;
    }
    expect(counts).toEqual({
      notStarted: 1,
      selfPending: 31,
      citizensPending: 16,
      advicePending: 8,
      partial: 7,
      complete: 1,
    });
  });
});

describe('getNextNcdsItem (#87)', () => {
  it.each([
    ['000000', 0],
    ['010000', 0],
    ['100000', 1],
    ['110111', 2],
    ['111000', 3],
    ['111101', 4],
    ['111110', 5],
    ['111111', null],
  ])('%s → %s', (pattern, next) => {
    expect(getNextNcdsItem(items(pattern))).toBe(next);
  });
});

describe('readNcdsItems', () => {
  it('follows the order of the source columns and treats a missing column as not done', () => {
    expect(readNcdsItems({ [NCDS_STATUS_COLUMNS[4]]: 'ดำเนินการสำเร็จ', อื่น: '1' })).toEqual(
      items('000010'),
    );
  });
});
