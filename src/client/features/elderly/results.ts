import { ELDERLY_AGE_BANDS, ELDERLY_DIMENSIONS } from '@shared/index';
import type { ElderlyResultsResponse } from '@/types/api';
import { formatCount, formatShare } from '@/features/overview/format';
import type { TrackedUnit } from '@/features/report/tracked-units';
import { MIN_GROUP, nameAge } from './group-coverage';

export type ResultsTotal = NonNullable<ElderlyResultsResponse['total']>;
export type ResultsUnit = ElderlyResultsResponse['units'][number];
type Counts = ResultsTotal['dimensions'][number];

const NOBODY: Counts = { risk: 0, normal: 0 };

/** People whose result in the dimension is known. */
export const countKnown = ({ risk, normal }: Counts) => risk + normal;

/** `null` when nobody has a known result, which must never read as 0%. */
export const getRiskShare = (counts: Counts): number | null =>
  countKnown(counts) === 0 ? null : (counts.risk / countKnown(counts)) * 100;

/** Too few people make a share jump with every one of them. */
const getLargeShare = (counts: Counts): number | null =>
  countKnown(counts) < MIN_GROUP ? null : getRiskShare(counts);

/** End of an axis for shares that seldom come near 100%: the next ten. */
export const getShareScale = (shares: ReadonlyArray<number | null>): number =>
  Math.min(100, Math.max(10, Math.ceil(Math.max(0, ...shares.map((s) => s ?? 0)) / 10) * 10));

export type RiskCounts = ResultsTotal['riskCounts'];
export const countAtRisk = ({ one, two, threeOrMore }: RiskCounts) => one + two + threeOrMore;
/** The screened people whose results are known. */
export const countWithResult = (counts: RiskCounts) => counts.none + countAtRisk(counts);

export interface DimensionRow extends TrackedUnit {
  /** Place in `ELDERLY_DIMENSIONS`, from 0. */
  index: number;
  risk: number;
}

/** `พบความเสี่ยง 20 จาก 100 คน (20.0%)`; `ไม่ทราบผล` when nobody has a known result. */
export function describeRisk(counts: Counts): string {
  const share = getRiskShare(counts);
  if (share === null) return 'ไม่ทราบผล';
  return `พบความเสี่ยง ${formatCount(counts.risk)} จาก ${formatCount(countKnown(counts))} คน (${formatShare(share)})`;
}

/** The dimension with the highest share at risk first. */
export function rankDimensions(total: ResultsTotal, budgetYear: string): DimensionRow[] {
  const lastYear = Number(budgetYear) - 1;
  return ELDERLY_DIMENSIONS.map((name, index): DimensionRow => {
    const counts = total.dimensions[index] ?? NOBODY;
    const before = total.details[index]?.lastYear;
    const percent = getRiskShare(counts);
    const previousPercent = before ? getRiskShare(before) : null;
    return {
      index,
      code: String(index + 1),
      name,
      risk: counts.risk,
      percent,
      previousPercent,
      lines: [
        describeRisk(counts),
        ...(previousPercent === null
          ? []
          : [`สิ้นปีงบประมาณ ${lastYear} พบ ${formatShare(previousPercent)}`]),
      ],
    };
  }).toSorted((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.index - b.index);
}

/** Women against men in one dimension; `null` when either are too few to compare. */
export function describeSexes(total: ResultsTotal, index: number): string | null {
  const sex = total.details[index]?.sex;
  const women = sex ? getLargeShare(sex.female) : null;
  const men = sex ? getLargeShare(sex.male) : null;
  return women === null || men === null
    ? null
    : `เพศหญิง ${formatShare(women)} และเพศชาย ${formatShare(men)}`;
}

export interface AgeRisk {
  /** For the axis. */
  name: string;
  longName: string;
  risk: number;
  people: number;
  /** `null` for a band that is too small to compare. */
  percent: number | null;
}

export const buildAgeRisks = (total: ResultsTotal, index: number): AgeRisk[] =>
  ELDERLY_AGE_BANDS.map((from, i) => {
    const counts = total.details[index]?.ageBands[i] ?? NOBODY;
    return {
      name: from === ELDERLY_AGE_BANDS.at(-1) ? `${from}+` : `${from}–${from + 4}`,
      longName: `ผู้ที่มีอายุ ${nameAge(from)}`,
      risk: counts.risk,
      people: countKnown(counts),
      percent: getLargeShare(counts),
    };
  });

export interface JointRisk {
  name: string;
  people: number;
  /** Of the people at risk in the dimension; `null` when they are too few. */
  percent: number | null;
}

/** The dimensions found most often in the people at risk in this one. */
export function getJointRisks(total: ResultsTotal, index: number): JointRisk[] {
  const together = total.details[index]?.together ?? [];
  const all = together[index] ?? 0;
  return ELDERLY_DIMENSIONS.map((name, i) => ({ name, i, people: together[i] ?? 0 }))
    .filter(({ i, people }) => i !== index && people > 0)
    .toSorted((a, b) => b.people - a.people || a.i - b.i)
    .slice(0, 4)
    .map(({ name, people }) => ({
      name,
      people,
      percent: all < MIN_GROUP ? null : (people / all) * 100,
    }));
}
