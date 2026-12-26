/** Known before the chart loads, so its placeholder takes the same room. */
export const COVERAGE_ROW_HEIGHT = 38;

/** อสม. whose work reached one range of shares of the people in their care. */
export interface CoverageBand {
  name: string;
  volunteers: number;
}

/** Quarters of the people in care, then everyone and more. */
export const SHARE_BANDS = [
  'น้อยกว่า 25%',
  '25 ถึง 49%',
  '50 ถึง 74%',
  '75 ถึง 99%',
  '100% ขึ้นไป',
] as const;
