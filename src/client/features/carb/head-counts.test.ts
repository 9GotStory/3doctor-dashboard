import { describe, expect, it } from 'vitest';
import { CARB_COVERAGE_BANDS } from '@shared/index';
import { SHARE_BANDS } from '@/features/report/coverage';
import { buildCoverage, buildYears, explainNoCounts } from './head-counts';
import { makeHeadCounts, makeTotal } from './test-fixtures';

const lastYear = makeHeadCounts({ 0: 8, 14: 30, 22: 42 }, { from: 14, to: 22 });

describe('buildYears (#96)', () => {
  it('has columns for 1 to 26 and more, and leaves out those who counted for nobody', () => {
    const [now, last] = buildYears(makeTotal({ citizensLastYear: lastYear }), '2570');
    expect(now?.bins.map((bin) => bin.citizens)).toEqual(
      Array.from({ length: 26 }, (_, i) => i + 1),
    );
    expect(now).toMatchObject({ budgetYear: '2570', counted: 15, unstated: 0 });
    expect(last).toMatchObject({ budgetYear: '2569', counted: 72, unstated: 0 });
  });

  it('states apart those who are done without a head count', () => {
    const citizens = makeHeadCounts({ 0: 85, 7: 10 }, { from: 7, to: 7 });
    expect(buildYears(makeTotal({ citizens }), '2570')[0]).toMatchObject({
      counted: 10,
      unstated: 5,
    });
  });

  it('leaves out a year before that does not know this area', () => {
    const total = makeTotal({ lastYear: null, citizensLastYear: makeHeadCounts({}) });
    expect(buildYears(total, '2570')).toHaveLength(1);
  });
});

describe('explainNoCounts (#162)', () => {
  it('does not take a missing head count for nobody', () => {
    const [none] = buildYears(makeTotal({ citizens: makeHeadCounts({ 0: 99 }) }), '2570');
    const [nobody] = buildYears(makeTotal({ citizens: makeHeadCounts({ 0: 100 }) }), '2570');
    if (!none || !nobody) throw new Error('Expected a year');
    expect(explainNoCounts(none, true)).toBe('ข้อมูลไม่ได้ระบุว่า อสม. แต่ละคนนับให้ประชาชนกี่คน');
    expect(explainNoCounts(nobody, true)).toBe('ยังไม่มี อสม. ที่นับคาร์บให้ประชาชน');
    expect(explainNoCounts(nobody, false)).toBe('ไม่มี อสม. ที่นับคาร์บให้ประชาชน');
  });
});

describe('buildCoverage (#96)', () => {
  const withCoverage = (coverage: number[]) => {
    const { care } = makeTotal();
    return makeTotal({ care: care && { ...care, coverage } });
  };

  it('has a name for every band of the Worker', () => {
    expect(SHARE_BANDS).toHaveLength(CARB_COVERAGE_BANDS.length);
  });

  it('names the bands and says how many cannot be compared', () => {
    const coverage = buildCoverage(withCoverage([5, 3, 2, 1, 1]));
    expect(coverage?.bands[4]).toEqual({ name: '100% ขึ้นไป', volunteers: 1 });
    // 15 count for citizens
    expect(coverage?.leftOut).toBe(3);
    expect(buildCoverage(withCoverage([0, 0, 0, 0, 0]))).toBeNull();
    expect(buildCoverage(makeTotal({ care: null }))).toBeNull();
  });
});
