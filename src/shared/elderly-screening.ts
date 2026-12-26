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

/** `null`: the source holds neither of its two values. Never guessed from the other dimensions. */
export type ElderlyDimensionResult = 'risk' | 'normal' | null;

/** The screened people of the header, by the number of dimensions at risk. */
export const ELDERLY_RESULT_GROUPS = ['normal', 'oneOrTwo', 'threeOrMore'] as const;
export type ElderlyResultGroup = (typeof ELDERLY_RESULT_GROUPS)[number];

/** The four groups of the header. */
export const ELDERLY_GROUPS = ['waiting', ...ELDERLY_RESULT_GROUPS] as const;
export type ElderlyGroup = (typeof ELDERLY_GROUPS)[number];

/** What a list of people can be narrowed to. `screened`: with any result, or none that is known. */
export const ELDERLY_LIST_GROUPS = [...ELDERLY_GROUPS, 'screened'] as const;
export type ElderlyListGroup = (typeof ELDERLY_LIST_GROUPS)[number];

/** `null` when no dimension is at risk but not every one is known to be normal. */
export function getElderlyGroup(
  results: readonly ElderlyDimensionResult[],
): ElderlyResultGroup | null {
  const riskDimensions = results.filter((result) => result === 'risk').length;
  if (riskDimensions === 0) return results.includes(null) ? null : 'normal';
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

/** The form of the opaque `screenerHash` (ADR-0011). */
export const SCREENER_HASH = /^[0-9a-f]{32}$/;

/** How far a volunteer has got with the people they are responsible for. */
export const SCREENER_STATES = ['finished', 'partWay', 'notStarted'] as const;
export type ScreenerState = (typeof SCREENER_STATES)[number];

export function getScreenerState(screened: number, waiting: number): ScreenerState {
  if (waiting === 0) return 'finished';
  return screened > 0 ? 'partWay' : 'notStarted';
}

/** Stands for the volunteer on the work sheet of the people whose row names none. */
export const UNNAMED_SCREENER_LABEL = 'ไม่ระบุ อสม.รับผิดชอบ';

/** Volunteers who screened fewer people are not compared by the share they recorded as at risk. */
export const MIN_COMPARED_PEOPLE = 5;

/** The two ends of the shares that volunteers recorded: nobody at risk, and everyone. */
export const UNIFORM_RESULTS = ['normal', 'risk'] as const;
export type UniformResult = (typeof UNIFORM_RESULTS)[number];

/** `people`: those whom the volunteer screened with a known result group. */
export function getUniformResult(atRisk: number, people: number): UniformResult | null {
  if (people < MIN_COMPARED_PEOPLE) return null;
  if (atRisk === 0) return 'normal';
  return atRisk === people ? 'risk' : null;
}

/** Bins of the share recorded as at risk: 0%, ten steps of 10 points in between, and 100%. */
export const RISK_SHARE_BINS = 12;

export function getRiskShareBin(atRisk: number, people: number): number {
  if (atRisk === people) return RISK_SHARE_BINS - 1;
  return Math.ceil((atRisk * 10) / people);
}
