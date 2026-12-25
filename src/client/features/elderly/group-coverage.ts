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
  /** What tells the groups apart. */
  by: string;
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

export const nameAge = (from: number) => {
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
      by: 'ช่วงอายุ',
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
      by: 'เพศ',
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
      by: 'กลุ่มในฐานข้อมูล อสม.',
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
      by: 'ผลของปีก่อน',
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

const isLarge = (group: CoverageGroup): group is CoverageGroup & { percent: number } =>
  group.percent !== null;

/** Two groups at least must be large enough. */
const isComparable = ({ groups }: CoveragePanel) => groups.filter(isLarge).length > 1;

const nameAll = (groups: readonly CoverageGroup[]) => joinThaiList(groups.map((g) => g.longName));

/** Names the group with the lowest share, or says that the groups are level. */
export function describePanel(panel: CoveragePanel): string {
  if (panel.groups.length === 0) return 'ไม่มีผู้สูงอายุที่ทราบกลุ่ม จึงเทียบกันไม่ได้';
  if (!isComparable(panel)) {
    return `มีกลุ่มที่มีตั้งแต่ ${MIN_GROUP} คนขึ้นไปไม่ถึง 2 กลุ่ม จึงเทียบกันไม่ได้`;
  }
  const large = panel.groups.filter(isLarge);
  const shares = large.map((group) => group.percent);
  const [low, high] = [Math.min(...shares), Math.max(...shares)];
  const rest = large.length < panel.groups.length ? ` ทั้งนี้ไม่รวมกลุ่มที่มีไม่ถึง ${MIN_GROUP} คน` : '';
  if (describeShare(low) === describeShare(high)) {
    return `ทุกกลุ่มคัดกรองแล้วเท่ากัน คือ${describeShare(low)}${rest}`;
  }
  if (high - low < ALIKE) {
    return `ทุกกลุ่มคัดกรองแล้วใกล้เคียงกัน คือ${describeShare(low)} ถึง${describeShare(high)}${rest}`;
  }
  const lowest = large.filter((group) => group.percent === low);
  return `${nameAll(lowest)}ได้รับการคัดกรองน้อยที่สุด คือ${describeShare(low)} ขณะที่กลุ่มที่มากที่สุดคือ${describeShare(high)}${rest}`;
}

/** The answer of the section: every group that is clearly behind everybody on view, or that none is. */
export function describeCoverageGaps(panels: readonly CoveragePanel[], overall: number): string {
  const compared = panels.filter(isComparable);
  if (compared.length === 0) return 'ยังไม่มีข้อมูลพอให้เทียบการคัดกรองของแต่ละกลุ่ม';
  const missing = panels.filter((panel) => !isComparable(panel)).map((panel) => panel.by);
  const rest = missing.length > 0 ? ` ทั้งนี้ยังเทียบตาม${joinThaiList(missing)}ไม่ได้` : '';
  const behind = compared
    .flatMap((panel) => panel.groups.filter(isLarge))
    .filter((group) => overall - group.percent >= ALIKE);
  if (behind.length === 0) {
    return `ไม่มีกลุ่มใดได้รับการคัดกรองน้อยกว่าผู้สูงอายุทั้งหมดอย่างชัดเจน${rest}`;
  }
  const names = behind.map((group) => `${group.longName} (${describeShare(group.percent)})`);
  return `กลุ่มที่ได้รับการคัดกรองน้อยกว่าผู้สูงอายุทั้งหมดอย่างชัดเจน ได้แก่ ${joinThaiList(names)} ขณะที่ผู้สูงอายุทั้งหมดได้รับการคัดกรอง${describeShare(overall)}${rest}`;
}
