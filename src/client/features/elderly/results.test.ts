import { describe, expect, it } from 'vitest';
import {
  buildAgeRisks,
  describeAges,
  describeDimension,
  describeResults,
  getJointRisks,
  getShareScale,
  rankDimensions,
} from './results';
import { makeDetail, makeResultsTotal } from './test-fixtures';

const describeWith = (overrides: Parameters<typeof makeResultsTotal>[0], isRunning = true) => {
  const total = makeResultsTotal(overrides);
  return describeResults(total, rankDimensions(total, '2570'), isRunning);
};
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
      lines: ['พบความเสี่ยง 20 คน จาก 100 คน', 'คิดเป็นร้อยละ 20.0', 'ตลอดปีงบประมาณ 2569 พบร้อยละ 10.0'],
    });
  });

  it('never reads a dimension without a known result as 0%', () => {
    const dimensions = [{ risk: 0, normal: 0 }, ...withRisk([1, 1, 1, 1, 1, 1, 1, 1])];
    const total = makeResultsTotal({ dimensions });
    expect(rankDimensions(total, '2570').at(-1)).toMatchObject({ code: '1', percent: null });
    expect(describeDimension(total, 0)).toBe('ยังไม่ทราบผลของผู้ใดในด้านนี้');
  });

  it('answers with the share at risk, the three most common dimensions and who has many', () => {
    expect(describeWith({})).toBe(
      'ผู้ที่คัดกรองแล้วร้อยละ 50.0 พบความเสี่ยงอย่างน้อย 1 ด้าน ด้านที่พบมากที่สุด ได้แก่ การมองเห็น (ร้อยละ 20.0) การขาดสารอาหาร (ร้อยละ 15.0) และสุขภาพช่องปาก (ร้อยละ 12.0) มีผู้สูงอายุ 8 คนที่พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป ซึ่งควรได้รับการประเมินซ้ำที่หน่วยบริการก่อนผู้อื่น',
    );
    // Nobody is asked to act on a year that has ended
    expect(describeWith({}, false)).toMatch(/ตั้งแต่ 3 ด้านขึ้นไป$/);
  });

  it('names no dimension that ties with one it leaves out', () => {
    expect(describeWith({ dimensions: withRisk([20, 9, 5, 5, 5, 0, 0, 0, 0]) })).toContain(
      'ได้แก่ ความคิดความจำ (ร้อยละ 20.0) และการเคลื่อนไหวของร่างกาย (ร้อยละ 9.0) มี',
    );
    expect(describeWith({ dimensions: withRisk([5, 5, 5, 5, 0, 0, 0, 0, 0]) })).not.toContain(
      'ด้านที่พบมากที่สุด',
    );
    expect(describeWith({ dimensions: withRisk([5, 0, 0, 0, 0, 0, 0, 0, 0]) })).toContain(
      'ด้านที่พบมากที่สุด คือความคิดความจำ (ร้อยละ 5.0)',
    );
  });

  it('says so when nobody is at risk, or no result is known', () => {
    const none = { one: 0, two: 0, threeOrMore: 0 };
    expect(describeWith({ riskCounts: { none: 100, ...none } })).toBe(
      'ผู้ที่คัดกรองแล้ว 100 คนมีผลปกติทุกด้าน',
    );
    expect(describeWith({ riskCounts: { none: 0, ...none } })).toBe('ยังไม่ทราบผลของผู้ที่คัดกรองแล้ว');
  });

  it('compares women and men in one dimension only when both are known and many', () => {
    const lead = 'พบความเสี่ยง 20 คน จาก 100 คน คิดเป็นร้อยละ 20.0';
    expect(describeDimension(makeResultsTotal(), 3)).toBe(
      `${lead} โดยพบในเพศหญิงร้อยละ 30.0 และในเพศชายร้อยละ 20.0`,
    );
    const few = { female: { risk: 12, normal: 28 }, male: { risk: 1, normal: 8 } };
    for (const sex of [null, few]) {
      const details = Array.from({ length: 9 }, () => makeDetail({ sex }));
      expect(describeDimension(makeResultsTotal({ details }), 3)).toBe(lead);
    }
  });

  it('says that a dimension has nobody at risk', () => {
    expect(describeDimension(makeResultsTotal(), 1)).toBe('ไม่พบความเสี่ยงด้านนี้ในผู้ที่คัดกรองแล้ว 100 คน');
  });

  it('compares the youngest and the oldest band that are large enough', () => {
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
    expect(describeAges(ages)).toBe(
      'ผู้ที่มีอายุ 60 ถึง 64 ปี พบร้อยละ 10.0 ส่วนผู้ที่มีอายุ 75 ถึง 79 ปี พบร้อยละ 33.3 ช่วงอายุที่มีไม่ถึง 10 คนไม่แสดงร้อยละ',
    );
    expect(describeAges(ages.slice(0, 1))).toMatch(/จึงเทียบกันไม่ได้$/);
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
