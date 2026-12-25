import { ELDERLY_AGE_BANDS, ELDERLY_DIMENSIONS } from '@shared/index';
import type { ElderlyResultsResponse } from '@/types/api';
import { describeShare, formatCount, joinThaiList } from '@/features/overview/format';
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
        `พบความเสี่ยง ${formatCount(counts.risk)} คน จาก ${formatCount(countKnown(counts))} คน`,
        ...(percent === null ? [] : [`คิดเป็น${describeShare(percent)}`]),
        ...(previousPercent === null
          ? []
          : [`ตลอดปีงบประมาณ ${lastYear} พบ${describeShare(previousPercent)}`]),
      ],
    };
  }).toSorted((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.index - b.index);
}

/** Up to three, and none that ties with one left out. */
function pickMostCommon(rows: readonly DimensionRow[]) {
  const found = rows.filter((row) => row.risk > 0);
  const next = found[3];
  return found.slice(0, 3).filter((row) => row.percent !== next?.percent);
}

/** How many people are at risk, and in which dimensions most often. */
export function describeResults(
  { riskCounts }: Pick<ResultsTotal, 'riskCounts'>,
  rows: readonly DimensionRow[],
  isRunning: boolean,
): string {
  const people = countWithResult(riskCounts);
  if (people === 0) return 'ยังไม่ทราบผลของผู้ที่คัดกรองแล้ว';
  const atRisk = countAtRisk(riskCounts);
  if (atRisk === 0) return `ผู้ที่คัดกรองแล้ว ${formatCount(people)} คนมีผลปกติทุกด้าน`;
  const top = pickMostCommon(rows).map((row) => `${row.name} (${describeShare(row.percent ?? 0)})`);
  const most =
    top.length > 0 ? ` ด้านที่พบมากที่สุด ${top.length > 1 ? 'ได้แก่ ' : 'คือ'}${joinThaiList(top)}` : '';
  const many =
    riskCounts.threeOrMore > 0
      ? ` มีผู้สูงอายุ ${formatCount(riskCounts.threeOrMore)} คนที่พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป${isRunning ? ' ซึ่งควรได้รับการประเมินซ้ำที่หน่วยบริการก่อนผู้อื่น' : ''}`
      : '';
  return `ผู้ที่คัดกรองแล้ว${describeShare((atRisk / people) * 100)} พบความเสี่ยงอย่างน้อย 1 ด้าน${most}${many}`;
}

/** How many people are at risk in one dimension, and whether women or men more often. */
export function describeDimension(total: ResultsTotal, index: number): string {
  const counts = total.dimensions[index] ?? NOBODY;
  const share = getRiskShare(counts);
  if (share === null) return 'ยังไม่ทราบผลของผู้ใดในด้านนี้';
  const people = formatCount(countKnown(counts));
  if (counts.risk === 0) return `ไม่พบความเสี่ยงด้านนี้ในผู้ที่คัดกรองแล้ว ${people} คน`;
  const sex = total.details[index]?.sex;
  const women = sex ? getLargeShare(sex.female) : null;
  const men = sex ? getLargeShare(sex.male) : null;
  const bySex =
    women === null || men === null
      ? ''
      : ` โดยพบในเพศหญิง${describeShare(women)} และในเพศชาย${describeShare(men)}`;
  return `พบความเสี่ยง ${formatCount(counts.risk)} คน จาก ${people} คน คิดเป็น${describeShare(share)}${bySex}`;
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

/** The youngest band against the oldest one, of those with enough people. */
export function describeAges(ages: readonly AgeRisk[]): string {
  const large = ages.filter((age) => age.percent !== null);
  const [first, last] = [large[0], large.at(-1)];
  if (!first || !last || first === last) {
    return `มีช่วงอายุที่มีตั้งแต่ ${MIN_GROUP} คนขึ้นไปไม่ถึง 2 ช่วง จึงเทียบกันไม่ได้`;
  }
  const small = large.length < ages.filter((age) => age.people > 0).length;
  return `${first.longName} พบ${describeShare(first.percent ?? 0)} ส่วน${last.longName} พบ${describeShare(last.percent ?? 0)}${small ? ` ช่วงอายุที่มีไม่ถึง ${MIN_GROUP} คนไม่แสดงร้อยละ` : ''}`;
}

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
