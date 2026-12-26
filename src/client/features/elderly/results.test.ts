import { describe, expect, it } from 'vitest';
import {
  buildAgeRisks,
  describeRisk,
  describeSexes,
  getJointRisks,
  getShareScale,
  rankDimensions,
} from './results';
import { makeDetail, makeResultsTotal } from './test-fixtures';

const withRisk = (risk: number[]) => risk.map((r) => ({ risk: r, normal: 100 - r }));

describe('the results of the nine dimensions (#106)', () => {
  it('ranks the dimensions by the share at risk, beside the share of last year', () => {
    const rows = rankDimensions(makeResultsTotal(), '2570');
    expect(rows.slice(0, 3).map((row) => [row.code, row.name, row.percent])).toEqual([
      ['4', 'การมองเห็น', 20],
      ['3', 'การขาดสารอาหาร', 15],
      ['9', 'สุขภาพช่องปาก', 12],
    ]);
    expect(rows[0]).toMatchObject({
      previousPercent: 10,
      lines: ['พบความเสี่ยง 20 จาก 100 คน (20.0%)', 'สิ้นปีงบประมาณ 2569 พบ 10.0%'],
    });
  });

  it('never reads a dimension without a known result as 0%', () => {
    const dimensions = [{ risk: 0, normal: 0 }, ...withRisk([1, 1, 1, 1, 1, 1, 1, 1])];
    const total = makeResultsTotal({ dimensions });
    expect(rankDimensions(total, '2570').at(-1)).toMatchObject({ code: '1', percent: null });
    expect(describeRisk({ risk: 0, normal: 0 })).toBe('ไม่ทราบผล');
    expect(describeRisk({ risk: 0, normal: 100 })).toBe('พบความเสี่ยง 0 จาก 100 คน (0.0%)');
  });

  it('compares women and men in one dimension only when both are known and many', () => {
    expect(describeSexes(makeResultsTotal(), 3)).toBe('เพศหญิง 30.0% และเพศชาย 20.0%');
    const few = { female: { risk: 12, normal: 28 }, male: { risk: 1, normal: 8 } };
    for (const sex of [null, few]) {
      const details = Array.from({ length: 9 }, () => makeDetail({ sex }));
      expect(describeSexes(makeResultsTotal({ details }), 3)).toBeNull();
    }
  });

  it('gives an age band that is too small no percentage', () => {
    const ages = buildAgeRisks(makeResultsTotal(), 3);
    expect(ages.map((age) => [age.name, age.percent && Math.round(age.percent)])).toEqual([
      ['60–64', 10],
      ['65–69', 20],
      ['70–74', 25],
      ['75–79', 33],
      ['80–84', null],
      ['85–89', null],
      ['90+', null],
    ]);
  });

  it('lists the dimensions found together, by count alone when few are at risk', () => {
    expect(getJointRisks(makeResultsTotal(), 3)).toEqual([
      { name: 'การขาดสารอาหาร', people: 10, percent: 50 },
      { name: 'ความคิดความจำ', people: 5, percent: 25 },
      { name: 'สุขภาพช่องปาก', people: 4, percent: 20 },
      { name: 'ภาวะซึมเศร้า', people: 1, percent: 5 },
    ]);
    const details = Array.from({ length: 9 }, () => makeDetail({ together: [4, 2] }));
    expect(getJointRisks(makeResultsTotal({ details }), 0)).toEqual([
      { name: 'การเคลื่อนไหวของร่างกาย', people: 2, percent: null },
    ]);
  });

  it('ends an axis at the next ten', () => {
    expect([[0, null], [20], [20.1, 3], [99]].map(getShareScale)).toEqual([10, 20, 30, 100]);
  });
});
