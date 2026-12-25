import { describe, expect, it } from 'vitest';
import {
  countRiskDimensions,
  ELDERLY_DIMENSIONS,
  getBirthYearFromAge,
  getElderlyAge,
  getElderlyAgeBand,
  getElderlyGroup,
  getScreenerState,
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
    expect([0, 1, 2, 3, 9].map(getElderlyGroup)).toEqual([
      'normal',
      'oneOrTwo',
      'oneOrTwo',
      'threeOrMore',
      'threeOrMore',
    ]);
  });

  it('counts only an exact at-risk value', () => {
    expect(countRiskDimensions(['เสี่ยง', 'ปกติ', '', 'ไม่ทราบ', 'เสี่ยง'])).toBe(2);
  });

  it('reads the state of a volunteer from the people they have screened and still wait for', () => {
    expect(getScreenerState(3, 0)).toBe('finished');
    expect(getScreenerState(3, 1)).toBe('partWay');
    expect(getScreenerState(0, 1)).toBe('notStarted');
  });
});
