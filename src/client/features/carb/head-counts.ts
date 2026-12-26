import { SHARE_BANDS, type CoverageBand } from '@/features/report/coverage';
import { countStarted, type CarbTotal } from './progress';

export const HEAD_COUNT_CHART_HEIGHT = 190;

/** One column: how many อสม. counted for this many citizens. */
export interface HeadCountBin {
  citizens: number;
  volunteers: number;
}

/** What each อสม. counted in one fiscal year. */
export interface YearOfCounts {
  budgetYear: string;
  /** Those who counted for nobody are left out: they would dwarf the rest. */
  bins: HeadCountBin[];
  /** อสม. in `bins`. */
  counted: number;
  /** อสม. who are done, but whose status states no head count. */
  unstated: number;
}

const makeYear = (
  budgetYear: string,
  { bins }: CarbTotal['citizens'],
  volunteers: number,
): YearOfCounts => {
  const sum = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);
  return {
    budgetYear,
    bins: bins.map((n, citizens) => ({ citizens, volunteers: n })).slice(1),
    counted: sum(bins.slice(1)),
    // The bins hold every other อสม., those who counted for nobody included
    unstated: volunteers - sum(bins),
  };
};

/** The year on view, then the year before when this area has it. */
export function buildYears(total: CarbTotal, budgetYear: string): YearOfCounts[] {
  const { citizens, citizensLastYear, lastYear } = total;
  return [
    makeYear(budgetYear, citizens, total.volunteers),
    ...(lastYear && citizensLastYear
      ? [makeYear(String(Number(budgetYear) - 1), citizensLastYear, lastYear.volunteers)]
      : []),
  ];
}

/** Why a year has no chart. */
export const explainNoCounts = ({ unstated }: YearOfCounts, isRunning: boolean): string =>
  unstated > 0
    ? 'ข้อมูลไม่ได้ระบุว่า อสม. แต่ละคนนับให้ประชาชนกี่คน'
    : `${isRunning ? 'ยัง' : ''}ไม่มี อสม. ที่นับคาร์บให้ประชาชน`;

/** `null` when no อสม. who counted has both figures. */
export function buildCoverage(
  total: CarbTotal,
): { bands: CoverageBand[]; shares: number[]; leftOut: number } | null {
  const shares = total.care?.coverage ?? [];
  const compared = shares.reduce((sum, n) => sum + n, 0);
  if (compared === 0) return null;
  return {
    bands: SHARE_BANDS.map((name, i) => ({ name, volunteers: shares[i] ?? 0 })),
    shares,
    leftOut: countStarted(total) - compared,
  };
}
