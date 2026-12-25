import { describe, expect, it } from 'vitest';
import { buildUnitRisks, describeTopDimension, describeUnitRisks } from './result-units';
import { makeResults, makeResultsUnit } from './test-fixtures';

describe('the dimensions per service unit (#106)', () => {
  const { units } = buildUnitRisks(makeResults().units);

  it('puts the units that are too small to compare last, whatever their share', () => {
    expect(units.map((unit) => [unit.code, unit.percent, unit.isSmall])).toEqual([
      ['90001', 50, false],
      ['90002', 20, false],
      ['90003', 50, true],
    ]);
    // Six people: a count, no percentage
    expect(units[2]?.cells[0]).toEqual({ risk: 3, known: 6, percent: null });
  });

  it('counts the people without a unit apart', () => {
    const lost = makeResultsUnit({ unitCode: '', unitName: 'ยังไม่ระบุ', screened: 4 });
    expect(buildUnitRisks([lost])).toEqual({ units: [], withoutUnit: 4 });
  });

  it('gives the range of the larger units only', () => {
    expect(describeUnitRisks(units)).toBe(
      'ในหน่วยบริการ 2 แห่งที่คัดกรองแล้วตั้งแต่ 50 คนขึ้นไป ผู้ที่พบความเสี่ยงอย่างน้อย 1 ด้านมีสัดส่วนตั้งแต่ร้อยละ 20.0 (รพ.สต.ตัวอย่างสอง) ถึงร้อยละ 50.0 (รพ.สต.ตัวอย่างหนึ่ง)',
    );
    expect(describeUnitRisks(units.slice(1))).toBe(
      'มีหน่วยบริการที่คัดกรองแล้วตั้งแต่ 50 คนขึ้นไปไม่ถึง 2 แห่ง จึงยังเทียบกันไม่ได้',
    );
  });

  it('gives a unit its most common dimension, unless two share the place or few are screened', () => {
    expect(units.map(describeTopDimension)).toEqual([
      'ด้านที่พบความเสี่ยงมากที่สุดในผู้ที่คัดกรองแล้ว คือการมองเห็น จำนวน 15 คน คิดเป็นร้อยละ 25.0',
      null,
      null,
    ]);
  });
});
