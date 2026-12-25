import { countByCitizensScreened, TOP_CITIZENS_BIN } from '@shared/index';
import { formatCount } from '@/features/overview/format';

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

/** Those who screened nobody are left out: they are stated in words, and would dwarf the rest. */
export function buildCitizensBins(now: CitizenCounts, last: CitizenCounts | null): CitizensBin[] {
  return now.bins
    .map((volunteers, citizens) => ({
      citizens,
      volunteers,
      previous: last && hasFigures(last) ? (last.bins[citizens] ?? 0) : null,
    }))
    .slice(1);
}

export const formatBin = (citizens: number) =>
  citizens === TOP_CITIZENS_BIN ? `${citizens} คนขึ้นไป` : `${citizens} คน`;

/** The narrowest run of columns that holds more than half of all อสม., so "ส่วนใหญ่" is true. */
export function findTypicalRange({ bins, unstated }: CitizenCounts): [number, number] | null {
  const half = (sum(bins) + unstated) / 2;
  let best: { from: number; to: number; held: number } | null = null;
  for (let from = 1; from < bins.length; from += 1) {
    let held = 0;
    for (let to = from; to < bins.length; to += 1) {
      held += bins[to] ?? 0;
      if (held <= half) continue;
      const width = to - from;
      const bestWidth = best ? best.to - best.from : Infinity;
      if (width < bestWidth || (width === bestWidth && held > (best?.held ?? 0))) {
        best = { from, to, held };
      }
      break;
    }
  }
  return best && [best.from, best.to];
}

function describePrevious(last: CitizenCounts, lastYear: string): string {
  const lead = `ในปีงบประมาณ ${lastYear} `;
  const range = findTypicalRange(last);
  if (!range) {
    const total = sum(last.bins) + last.unstated;
    const screened = total - (last.bins[0] ?? 0);
    return screened === 0
      ? `${lead}ไม่มี อสม. คนใดคัดกรองประชาชน`
      : `${lead}อสม. ${formatCount(screened)} คน จาก ${formatCount(total)} คน คัดกรองประชาชนแล้ว`;
  }
  const [from, to] = range;
  const amount =
    to === TOP_CITIZENS_BIN
      ? `ตั้งแต่ ${from} คนขึ้นไป`
      : from === to
        ? ` ${from} คน`
        : ` ${from} ถึง ${to} คน`;
  const total = sum(last.bins) + last.unstated;
  return total === 1
    ? `${lead}อสม. 1 คนคัดกรองประชาชนได้${amount}`
    : `${lead}อสม. ส่วนใหญ่คัดกรองประชาชนได้คนละ${amount}`;
}

/** The sentence under the heading: last year's typical range, then nobody and exactly one. */
export function describeCitizens(
  now: CitizenCounts,
  last: CitizenCounts | null,
  { budgetYear, isRunning }: { budgetYear: string; isRunning: boolean },
): string {
  const total = sum(now.bins) + now.unstated;
  const none = now.bins[0] ?? 0;
  const one = now.bins[1] ?? 0;
  const not = isRunning ? 'ยังไม่' : 'ไม่';

  const figures =
    none === total
      ? `${not}มี อสม. คนใดคัดกรองประชาชน`
      : one === total && one > 1
        ? 'อสม. ทุกคนคัดกรองประชาชนแล้ว แต่ได้เพียงคนละ 1 คน'
        : [
            none === 0
              ? 'อสม. ทุกคนคัดกรองประชาชนแล้ว'
              : `มี อสม. ${formatCount(none)} คนที่${not}ได้คัดกรองประชาชน`,
            ...(one > 0
              ? [
                  `${none === 0 ? 'โดยมี' : 'และมี'} ${formatCount(one)} คนที่คัดกรองได้เพียง${one > 1 ? 'คนละ ' : ' '}1 คน`,
                ]
              : []),
          ].join(' ');
  // `อสม.` takes a space before it, and so does what follows the digits of a year
  const current = isRunning
    ? `ปีนี้${none === 0 ? ' ' : ''}${figures}`
    : `ปีงบประมาณ ${budgetYear} ${figures}`;
  return last ? `${describePrevious(last, String(Number(budgetYear) - 1))} ส่วน${current}` : current;
}
