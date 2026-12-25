import { ELDERLY_AGE_BANDS } from '@shared/index';
import { describeShare, formatCount, joinThaiList } from '@/features/overview/format';
import { countPeople, getCoverage, type Coverage, type ElderlyTotal } from './progress';

/** One person moves the share of a smaller group by more than ten points. */
export const MIN_GROUP = 10;
/** Shares closer than this read as alike. */
export const ALIKE = 10;

export interface CoverageGroup extends Coverage {
  name: string;
  /** For a sentence. */
  longName: string;
  /** `null` for a group that is too small to compare. */
  percent: number | null;
}

export interface CoveragePanel {
  key: 'age' | 'dependency' | 'sex' | 'lastYear';
  title: string;
  /** Without the groups that hold nobody. */
  groups: CoverageGroup[];
  /** Whom the bars leave out. */
  note: string | null;
  /** The source of the groups is missing, so there is nothing to draw. */
  isMissing: boolean;
}

function toGroups(rows: ReadonlyArray<[name: string, longName: string, work: Coverage]>) {
  return rows.flatMap(([name, longName, { screened, waiting }]): CoverageGroup[] => {
    const people = screened + waiting;
    if (people === 0) return [];
    const percent = people < MIN_GROUP ? null : getCoverage({ screened, waiting });
    return [{ name, longName, screened, waiting, percent }];
  });
}

const nameAge = (from: number) => {
  const isLast = from === ELDERLY_AGE_BANDS.at(-1);
  return isLast ? `${from} ปีขึ้นไป` : `${from} ถึง ${from + 4} ปี`;
};

const leaveOut = (count: number, who: string) =>
  count > 0 ? `ไม่รวมผู้ที่${who} ${formatCount(count)} คน` : null;

/** Screened people whose result is not known: they are at risk or normal, and nobody can say which. */
export const countUnknownResults = ({
  screened,
  groups,
}: Pick<ElderlyTotal, 'screened' | 'groups'>) =>
  screened - groups.normal - groups.oneOrTwo - groups.threeOrMore;

export function buildCoveragePanels(total: ElderlyTotal): CoveragePanel[] {
  const { ageBands, ageOutside, registry, yearOnYear } = total;
  const unmatched = registry ? countPeople(registry.unmatched) : 0;
  const result = ({
    risk,
    normal,
    waiting,
  }: {
    risk: number;
    normal: number;
    waiting: number;
  }) => ({
    screened: risk + normal,
    waiting,
  });
  return [
    {
      key: 'age',
      title: 'จำแนกตามช่วงอายุ',
      groups: toGroups(
        ELDERLY_AGE_BANDS.map((from, i) => [
          nameAge(from),
          `ผู้ที่มีอายุ ${nameAge(from)}`,
          ageBands[i] ?? { screened: 0, waiting: 0 },
        ]),
      ),
      note: leaveOut(countPeople(ageOutside), 'มีอายุไม่ถึง 60 ปีหรือไม่ทราบปีเกิด'),
      isMissing: false,
    },
    {
      key: 'sex',
      title: 'จำแนกตามเพศ',
      groups: registry
        ? toGroups([
            ['หญิง', 'ผู้สูงอายุเพศหญิง', registry.sex.female],
            ['ชาย', 'ผู้สูงอายุเพศชาย', registry.sex.male],
          ])
        : [],
      note: registry && leaveOut(countPeople(registry.sex.unspecified) + unmatched, 'ยังไม่ทราบเพศ'),
      isMissing: registry === null,
    },
    {
      key: 'dependency',
      title: 'จำแนกตามกลุ่มในฐานข้อมูล อสม.',
      groups: registry
        ? toGroups([
            ['ติดสังคม', 'ผู้สูงอายุติดสังคม', registry.dependency.social],
            ['ติดบ้าน', 'ผู้สูงอายุติดบ้าน', registry.dependency.homebound],
            ['ติดเตียง', 'ผู้สูงอายุติดเตียง', registry.dependency.bedridden],
          ])
        : [],
      note:
        registry &&
        leaveOut(countPeople(registry.dependency.unspecified) + unmatched, 'ยังไม่ทราบกลุ่ม'),
      isMissing: registry === null,
    },
    {
      key: 'lastYear',
      title: 'จำแนกตามผลของปีก่อน',
      groups: yearOnYear
        ? toGroups([
            ['พบความเสี่ยง', 'ผู้ที่ปีก่อนพบความเสี่ยง', result(yearOnYear.risk)],
            ['ผลปกติ', 'ผู้ที่ปีก่อนมีผลปกติ', result(yearOnYear.normal)],
            ['ไม่มีผล', 'ผู้ที่ไม่มีผลของปีก่อน', result(yearOnYear.noResult)],
          ])
        : [],
      note: yearOnYear && leaveOut(countUnknownResults(total), 'คัดกรองแล้วแต่ยังไม่ทราบผล'),
      isMissing: yearOnYear === null,
    },
  ];
}

interface Comparison {
  lowest: CoverageGroup[];
  low: number;
  high: number;
  isLevel: boolean;
}

/** `null` with fewer than two groups that are large enough. */
function compareGroups(groups: readonly CoverageGroup[]): Comparison | null {
  const large = groups.filter((group) => group.percent !== null);
  if (large.length < 2) return null;
  const shares = large.map((group) => group.percent ?? 0);
  const [low, high] = [Math.min(...shares), Math.max(...shares)];
  return {
    lowest: large.filter((group) => group.percent === low),
    low,
    high,
    isLevel: high - low < ALIKE,
  };
}

const nameAll = (groups: readonly CoverageGroup[]) => joinThaiList(groups.map((g) => g.longName));

/** Names the group with the lowest share, or says that the groups are level. */
export function describePanel({ groups }: CoveragePanel): string {
  if (groups.length === 0) return 'ไม่มีผู้สูงอายุที่ทราบกลุ่ม จึงเทียบกันไม่ได้';
  const comparison = compareGroups(groups);
  if (!comparison) return `มีกลุ่มที่มีตั้งแต่ ${MIN_GROUP} คนขึ้นไปไม่ถึง 2 กลุ่ม จึงเทียบกันไม่ได้`;
  const { lowest, low, high, isLevel } = comparison;
  if (describeShare(low) === describeShare(high))
    return `ทุกกลุ่มคัดกรองแล้วเท่ากัน คือ${describeShare(low)}`;
  const range = `${describeShare(low)} ถึง${describeShare(high)}`;
  return isLevel
    ? `ทุกกลุ่มคัดกรองแล้วใกล้เคียงกัน คือ${range}`
    : `${nameAll(lowest)}ได้รับการคัดกรองน้อยที่สุด คือ${describeShare(low)} ขณะที่กลุ่มที่มากที่สุดคือ${describeShare(high)}`;
}

/** The answer of the section: the groups that are clearly behind, or that none is. */
export function describeCoverageGaps(panels: readonly CoveragePanel[], overall: number): string {
  const comparisons = panels.flatMap((panel) => compareGroups(panel.groups) ?? []);
  if (comparisons.length === 0) return 'แต่ละกลุ่มมีผู้สูงอายุน้อยเกินกว่าจะเทียบกันได้';
  const behind = comparisons.filter((c) => !c.isLevel);
  if (behind.length === 0) return 'ไม่มีกลุ่มใดได้รับการคัดกรองน้อยกว่ากลุ่มอื่นอย่างชัดเจน';
  const names = behind.map((c) => `${nameAll(c.lowest)} (${describeShare(c.low)})`);
  return `กลุ่มที่ได้รับการคัดกรองน้อยกว่ากลุ่มอื่นอย่างชัดเจน ได้แก่ ${joinThaiList(names)} ขณะที่ผู้สูงอายุทั้งหมดได้รับการคัดกรอง${describeShare(overall)}`;
}
