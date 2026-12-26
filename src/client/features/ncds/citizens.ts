import type { countByCitizensScreened } from '@shared/index';

export type CitizenCounts = ReturnType<typeof countByCitizensScreened>;

const sum = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);

/** Known before the chart loads, so its placeholder takes the same room. */
export const CITIZENS_CHART_HEIGHT = 290;

/** One column of the histogram. */
export interface CitizensBin {
  citizens: number;
  volunteers: number;
  /** `null` = the year before has no data. */
  previous: number | null;
}

/** False when every count is missing: such a year has no figures to draw, which is not zero. */
const hasFigures = ({ bins, unstated }: CitizenCounts) => unstated === 0 || sum(bins.slice(1)) > 0;

/** Those who screened nobody are left out: they would dwarf the rest. */
export function buildCitizensBins(now: CitizenCounts, last: CitizenCounts | null): CitizensBin[] {
  return now.bins
    .map((volunteers, citizens) => ({
      citizens,
      volunteers,
      previous: last && hasFigures(last) ? (last.bins[citizens] ?? 0) : null,
    }))
    .slice(1);
}

/** Whether either year has a column to draw. */
export const hasColumns = (bins: readonly CitizensBin[]): boolean =>
  bins.some((bin) => bin.volunteers > 0 || (bin.previous ?? 0) > 0);

/** Why the year on view has no columns; `null` when it has some. */
export function explainNoCounts({ bins, unstated }: CitizenCounts, isRunning: boolean) {
  if (sum(bins.slice(1)) > 0) return null;
  return unstated > 0
    ? 'ข้อมูลไม่ได้ระบุว่า อสม. แต่ละคนคัดกรองประชาชนกี่คน'
    : `${isRunning ? 'ยัง' : ''}ไม่มี อสม. ที่คัดกรองประชาชน`;
}
