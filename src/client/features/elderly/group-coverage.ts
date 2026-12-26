import { ELDERLY_AGE_BANDS } from '@shared/index';
import { formatCount } from '@/features/overview/format';
import { countPeople, getCoverage, type Coverage, type ElderlyTotal } from './progress';

/** One person moves the share of a smaller group by more than ten points. */
export const MIN_GROUP = 10;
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
  /** Without the groups that hold nobody; empty when the source is missing. */
  groups: CoverageGroup[];
  /** Whom the bars leave out. */
  note: string | null;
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
      note: registry && leaveOut(countPeople(registry.sex.unspecified) + unmatched, 'ไม่ทราบเพศ'),
    },
    {
      key: 'dependency',
      by: 'กลุ่มศักยภาพ',
      groups: registry
        ? toGroups([
            ['ติดสังคม', 'ผู้สูงอายุติดสังคม', registry.dependency.social],
            ['ติดบ้าน', 'ผู้สูงอายุติดบ้าน', registry.dependency.homebound],
            ['ติดเตียง', 'ผู้สูงอายุติดเตียง', registry.dependency.bedridden],
          ])
        : [],
      note:
        registry && leaveOut(countPeople(registry.dependency.unspecified) + unmatched, 'ไม่ทราบกลุ่ม'),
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
      note: yearOnYear && leaveOut(countUnknownResults(total), 'คัดกรองแล้วแต่ไม่ทราบผล'),
    },
  ];
}
