import { ELDERLY_DIMENSIONS } from '@shared/index';
import { describeShare, formatCount } from '@/features/overview/format';
import { formatUnitName } from '@/lib/unit';
import { MIN_GROUP } from './group-coverage';
import {
  countAtRisk,
  countKnown,
  countWithResult,
  getRiskShare,
  type ResultsUnit,
} from './results';

/** Units with fewer people whose results are known are shown, but never compared. */
export const MIN_UNIT = 50;

export interface UnitRisks {
  code: string;
  name: string;
  screened: number;
  /** Of `screened`: with a known result. The shares are of these. */
  people: number;
  isSmall: boolean;
  /** At risk in one dimension at least; `null` when no result is known. */
  percent: number | null;
  /** In the order of `ELDERLY_DIMENSIONS`. */
  cells: Array<{ risk: number; known: number; percent: number | null }>;
}

/** Units with many people at risk first; those too small to compare last. */
export function buildUnitRisks(units: readonly ResultsUnit[]): {
  units: UnitRisks[];
  /** Screened people whose service unit is unknown. */
  withoutUnit: number;
} {
  return {
    units: units
      .filter((unit) => unit.unitCode !== '')
      .map((unit): UnitRisks => {
        const people = countWithResult(unit.riskCounts);
        return {
          code: unit.unitCode,
          name: formatUnitName(unit.unitName),
          screened: unit.screened,
          people,
          isSmall: people < MIN_UNIT,
          percent: people === 0 ? null : (countAtRisk(unit.riskCounts) / people) * 100,
          cells: unit.dimensions.map((counts) => ({
            risk: counts.risk,
            known: countKnown(counts),
            percent: countKnown(counts) < MIN_GROUP ? null : getRiskShare(counts),
          })),
        };
      })
      .toSorted(
        (a, b) =>
          Number(a.isSmall) - Number(b.isSmall) ||
          (b.percent ?? -1) - (a.percent ?? -1) ||
          a.name.localeCompare(b.name, 'th'),
      ),
    withoutUnit: units.find((unit) => unit.unitCode === '')?.screened ?? 0,
  };
}

const KNOWN = `ที่ทราบผลการคัดกรองตั้งแต่ ${MIN_UNIT} คนขึ้นไป`;

/** The unit with this share, or how many share it. */
function nameHolders(units: readonly UnitRisks[], share: string): string {
  const holders = units.filter((unit) => describeShare(unit.percent ?? 0) === share);
  return holders.length === 1 ? (holders[0]?.name ?? '') : `${formatCount(holders.length)} แห่ง`;
}

/** The range of the units that are large enough to compare. */
export function describeUnitRisks(units: readonly UnitRisks[]): string {
  const large = units.filter((unit) => !unit.isSmall);
  const [high, low] = [large[0], large.at(-1)];
  if (!high || !low || high === low) {
    return `มีหน่วยบริการ${KNOWN}ไม่ถึง 2 แห่ง จึงเทียบกันไม่ได้`;
  }
  const lead = `ในหน่วยบริการ ${formatCount(large.length)} แห่ง${KNOWN} ผู้ที่พบความเสี่ยงอย่างน้อย 1 ด้าน`;
  const [from, to] = [describeShare(low.percent ?? 0), describeShare(high.percent ?? 0)];
  return from === to
    ? `${lead}มีสัดส่วนเท่ากัน คือ${from}`
    : `${lead}มีสัดส่วนตั้งแต่${from} (${nameHolders(large, from)}) ถึง${to} (${nameHolders(large, to)})`;
}

/** A talking point for the card of a unit; `null` when no single dimension leads. */
export function describeTopDimension({ isSmall, cells }: UnitRisks): string | null {
  if (isSmall) return null;
  const shares = cells.map((cell) => cell.percent ?? 0);
  const most = Math.max(...shares);
  const index = shares.indexOf(most);
  const top = cells[index];
  if (!top || most === 0 || shares.lastIndexOf(most) !== index) return null;
  return `ด้านที่พบความเสี่ยงมากที่สุดในผู้ที่คัดกรองแล้ว คือ${ELDERLY_DIMENSIONS[index] ?? ''} จำนวน ${formatCount(top.risk)} คน คิดเป็น${describeShare(most)}`;
}
