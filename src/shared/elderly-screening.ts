/** Definitions of the คัดกรองผู้สูงอายุ tab (ADR-0020). */

/**
 * The nine dimensions, in the order of the source columns `ด้านที่ 1` to `ด้านที่ 9`. The source
 * file has numbers only; the PO approved these names on 2026-12-24.
 */
export const ELDERLY_DIMENSIONS = [
  'ความคิดความจำ',
  'การเคลื่อนไหวของร่างกาย',
  'การขาดสารอาหาร',
  'การมองเห็น',
  'การได้ยิน',
  'ภาวะซึมเศร้า',
  'การกลั้นปัสสาวะ',
  'การปฏิบัติกิจวัตรประจำวัน',
  'สุขภาพช่องปาก',
] as const;

const AT_RISK = 'เสี่ยง';

export function countRiskDimensions(results: readonly unknown[]): number {
  return results.filter((result) => result === AT_RISK).length;
}

/** The screened people of the header, by the number of dimensions at risk. */
export const ELDERLY_RESULT_GROUPS = ['normal', 'oneOrTwo', 'threeOrMore'] as const;
export type ElderlyResultGroup = (typeof ELDERLY_RESULT_GROUPS)[number];

export function getElderlyGroup(riskDimensions: number): ElderlyResultGroup {
  if (riskDimensions === 0) return 'normal';
  return riskDimensions < 3 ? 'oneOrTwo' : 'threeOrMore';
}

/** The calendar year (พ.ศ.) in which the fiscal year starts: the source system counts age then. */
const ageYearOf = (budgetYear: string) => Number(budgetYear) - 1;

export const getElderlyAge = (budgetYear: string, birthYearBe: number) =>
  ageYearOf(budgetYear) - birthYearBe;

/** The waiting list gives an age and no birth year. */
export const getBirthYearFromAge = (budgetYear: string, age: number) => ageYearOf(budgetYear) - age;

/** First age of each band. The last band is open. */
export const ELDERLY_AGE_BANDS = [60, 65, 70, 75, 80, 85, 90] as const;
export type ElderlyAgeBand = (typeof ELDERLY_AGE_BANDS)[number];

export function getElderlyAgeBand(age: number | null): ElderlyAgeBand | null {
  if (age === null) return null;
  return ELDERLY_AGE_BANDS.findLast((from) => age >= from) ?? null;
}

/** How far a volunteer has got with the people they are responsible for. */
export const SCREENER_STATES = ['finished', 'partWay', 'notStarted'] as const;
export type ScreenerState = (typeof SCREENER_STATES)[number];

export function getScreenerState(screened: number, waiting: number): ScreenerState {
  if (waiting === 0) return 'finished';
  return screened > 0 ? 'partWay' : 'notStarted';
}
