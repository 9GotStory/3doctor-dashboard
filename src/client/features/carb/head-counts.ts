import { formatCount } from '@/features/overview/format';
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
  middleHalf: { from: number; to: number } | null;
}

const makeYear = (
  budgetYear: string,
  { bins, middleHalf }: CarbTotal['citizens'],
  started: number,
): YearOfCounts => {
  const columns = bins.map((volunteers, citizens) => ({ citizens, volunteers })).slice(1);
  const counted = columns.reduce((sum, bin) => sum + bin.volunteers, 0);
  return { budgetYear, bins: columns, counted, unstated: started - counted, middleHalf };
};

/** The year on view, then the year before when this area has it. */
export function buildYears(total: CarbTotal, budgetYear: string): YearOfCounts[] {
  const { citizens, citizensLastYear, lastYear } = total;
  return [
    makeYear(budgetYear, citizens, countStarted(total)),
    ...(lastYear && citizensLastYear
      ? [makeYear(String(Number(budgetYear) - 1), citizensLastYear, lastYear.itemsDone[1] ?? 0)]
      : []),
  ];
}

/** `isRunning` is for the year itself, so the year before is never running. */
function describeYear({ counted, unstated, middleHalf }: YearOfCounts, isRunning: boolean): string {
  const yet = isRunning ? 'ยัง' : '';
  if (!middleHalf) {
    return unstated > 0
      ? `ไม่มีตัวเลขว่า อสม. แต่ละคนนับคาร์บให้ประชาชนได้กี่คน`
      : `${yet}ไม่มี อสม. คนใดนับคาร์บให้ประชาชน`;
  }
  const { from, to } = middleHalf;
  if (counted === 1) return `มี อสม. 1 คนที่นับคาร์บให้ประชาชน และนับได้ ${formatCount(from)} คน`;
  const amount = from === to ? formatCount(from) : `${formatCount(from)} ถึง ${formatCount(to)}`;
  return `อย่างน้อยครึ่งหนึ่งของ อสม. ที่นับคาร์บให้ประชาชน นับได้คนละ ${amount} คน`;
}

/** The middle half of each year, the year before first. */
export function describeYears(years: readonly YearOfCounts[], isRunning: boolean): string {
  const [now, last] = years;
  if (!now) return '';
  const current = isRunning ? `ปีนี้ ${describeYear(now, true)}` : describeEnded(now);
  return last ? `${describeEnded(last)} ส่วน${current}` : current;
}

const describeEnded = (year: YearOfCounts) =>
  `ปีงบประมาณ ${year.budgetYear} ${describeYear(year, false)}`;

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
