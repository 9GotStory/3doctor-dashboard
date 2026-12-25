import { describe, expect, it } from 'vitest';
import {
  ELDERLY_DIMENSIONS,
  getBirthYearFromAge,
  getElderlyAge,
  getElderlyAgeBand,
  getElderlyGroup,
  getRiskShareBin,
  getScreenerState,
  getUniformResult,
} from './elderly-screening';

describe('elderly screening definitions (ADR-0020)', () => {
  it('names nine dimensions in the order of the source columns', () => {
    expect(ELDERLY_DIMENSIONS).toHaveLength(9);
    expect(ELDERLY_DIMENSIONS[0]).toBe('ความคิดความจำ');
    expect(ELDERLY_DIMENSIONS[8]).toBe('สุขภาพช่องปาก');
  });

  it('counts age at the calendar year in which the fiscal year starts', () => {
    expect(getElderlyAge('2570', 2509)).toBe(60);
    expect(getBirthYearFromAge('2570', 60)).toBe(2509);
    expect(getElderlyAge('2569', 2509)).toBe(59);
  });

  it('puts an age in a band of five years, with one open band from 90', () => {
    expect([60, 64, 65, 89, 90, 104].map(getElderlyAgeBand)).toEqual([60, 60, 65, 85, 90, 90]);
    expect(getElderlyAgeBand(59)).toBeNull();
    expect(getElderlyAgeBand(null)).toBeNull();
  });

  it('groups a screened person by the number of dimensions at risk', () => {
    const withRisks = (risks: number) =>
      Array.from({ length: 9 }, (_, i) => (i < risks ? ('risk' as const) : ('normal' as const)));
    expect([0, 1, 2, 3, 9].map((risks) => getElderlyGroup(withRisks(risks)))).toEqual([
      'normal',
      'oneOrTwo',
      'oneOrTwo',
      'threeOrMore',
      'threeOrMore',
    ]);
    // Without a known result nobody is called normal
    expect(getElderlyGroup([null, ...withRisks(0).slice(1)])).toBeNull();
    expect(getElderlyGroup([null, ...withRisks(3).slice(1)])).toBe('oneOrTwo');
  });

  it('reads the state of a volunteer from the people they have screened and still wait for', () => {
    expect(getScreenerState(3, 0)).toBe('finished');
    expect(getScreenerState(3, 1)).toBe('partWay');
    expect(getScreenerState(0, 1)).toBe('notStarted');
  });

  it('puts a share at risk in one of twelve bins, with 0% and 100% apart', () => {
    expect(getRiskShareBin(0, 5)).toBe(0);
    expect(getRiskShareBin(1, 100)).toBe(1);
    expect(getRiskShareBin(1, 10)).toBe(1);
    expect(getRiskShareBin(11, 100)).toBe(2);
    expect(getRiskShareBin(3, 10)).toBe(3);
    expect(getRiskShareBin(99, 100)).toBe(10);
    expect(getRiskShareBin(5, 5)).toBe(11);
  });

  it('calls a result uniform from five people on', () => {
    expect(getUniformResult(0, 4)).toBeNull();
    expect(getUniformResult(0, 5)).toBe('normal');
    expect(getUniformResult(5, 5)).toBe('risk');
    expect(getUniformResult(4, 5)).toBeNull();
  });
});
