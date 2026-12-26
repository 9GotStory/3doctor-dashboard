import { describe, expect, it } from 'vitest';
import { buildUnitRisks, describeTopDimension } from './result-units';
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

  it('keeps the number screened apart from those whose results are known', () => {
    const riskCounts = { none: 40, one: 5, two: 0, threeOrMore: 0 };
    const [unit] = buildUnitRisks([makeResultsUnit({ screened: 55, riskCounts })]).units;
    expect(unit).toMatchObject({ screened: 55, people: 45, isSmall: true });
  });

  it('gives a unit its most common dimension, unless two share the place or few are screened', () => {
    expect(units.map(describeTopDimension)).toEqual([
      'พบความเสี่ยงด้านการมองเห็นมากที่สุด 15 จาก 60 คน (25.0%)',
      null,
      null,
    ]);
  });
});
