import type { CarbStage } from '@shared/index';
import type { CarbSummaryResponse, DashboardUnitOption } from '@/types/api';
import type { StageGroup } from '@/features/report/stage-groups';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  sortVillageGroups,
  UNKNOWN_VILLAGE,
  UNKNOWN_VILLAGE_NAME,
} from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import { isCountUnstated } from './progress';

type SummaryUnit = CarbSummaryResponse['units'][number];
type Work = SummaryUnit['withoutVillage'];

export interface CarbUnit extends Omit<SummaryUnit, 'unitCode' | 'unitName' | 'volunteers'> {
  code: string;
  name: string;
  total: number;
  /** Those on view, when a tambon filter is set. */
  tambons: string[];
  /**
   * Villages whose work is known: none when no อสม. of the unit is matched, and none outside the
   * tambon filter, which hides part of their อสม.
   */
  knownVillages: SummaryUnit['villages'];
}

/** True only when the report says so: a status without a head count may stand for many people. */
const hasNobodyCounted = ({
  citizensCounted,
  unstated,
}: Pick<Work, 'citizensCounted' | 'unstated'>) => citizensCounted === 0 && unstated === 0;

/** The units with อสม. in the report, and what the section leaves out. */
export function buildUnits(
  summary: readonly SummaryUnit[],
  options: readonly DashboardUnitOption[],
  tambonFilter: readonly string[],
): { units: CarbUnit[]; withoutUnit: number; withoutVolunteers: string[] } {
  const isOnView = (tambon: string) => tambonFilter.length === 0 || tambonFilter.includes(tambon);
  const known = summary.filter((unit) => unit.unitCode !== '');
  return {
    units: known
      .filter((unit) => unit.volunteers > 0)
      .map(({ unitCode, unitName, volunteers, ...unit }) => ({
        ...unit,
        code: unitCode,
        name: formatUnitName(unitName),
        total: volunteers,
        tambons: (options.find((o) => o.code === unitCode)?.coveredTambons ?? []).filter(isOnView),
        knownVillages:
          hasNobodyCounted(unit) || unit.villages.some((v) => v.volunteers > 0)
            ? unit.villages.filter((v) => isOnView(v.tambon))
            : [],
      })),
    withoutUnit: summary.find((unit) => unit.unitCode === '')?.volunteers ?? 0,
    withoutVolunteers: known
      .filter((unit) => unit.volunteers === 0)
      .map((unit) => formatUnitName(unit.unitName)),
  };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'th');

/** The unit with the largest share of อสม. who have not started comes first. */
export const sortByNotStarted = (units: readonly CarbUnit[]): CarbUnit[] =>
  units.toSorted(
    (a, b) => b.stages.notStarted / b.total - a.stages.notStarted / a.total || byName(a, b),
  );

/** Citizens counted against ประชากรในพื้นที่รับผิดชอบ. `null` = unknown, never 0. */
export interface UnitReach {
  code: string;
  name: string;
  counted: number | null;
  population: number | null;
  percent: number | null;
  countedLastYear: number | null;
  previousPercent: number | null;
  /** อสม. whose status states no head count, so that `counted` is too low. */
  unstated: number;
}

/** The lowest share comes first; units that cannot be compared come last. */
export function buildReach(units: readonly CarbUnit[]): UnitReach[] {
  return units
    .map((unit) => {
      const counted = isCountUnstated(unit) ? null : unit.citizensCounted;
      const population = unit.care?.population || null;
      // A year with statuses but no head counts adds up to 0 as well
      const countedLastYear = unit.lastYear?.citizensCounted || null;
      const percentOf = (count: number | null) =>
        count === null || population === null ? null : (count / population) * 100;
      return {
        code: unit.code,
        name: unit.name,
        counted,
        population,
        percent: percentOf(counted),
        countedLastYear,
        previousPercent: percentOf(countedLastYear),
        unstated: unit.unstated,
      };
    })
    .toSorted((a, b) => (a.percent ?? Infinity) - (b.percent ?? Infinity) || byName(a, b));
}

/** Villages of a unit with nobody counted; `null` when no village of it is known. */
export const countEmptyVillages = ({ knownVillages }: CarbUnit): number | null =>
  knownVillages.length > 0 ? knownVillages.filter(hasNobodyCounted).length : null;

/** The อสม. of a unit by village, and the villages without any. */
export function groupByVillage({ villages, withoutVillage }: CarbUnit): {
  groups: StageGroup[];
  withoutVolunteers: string[];
} {
  const inManyTambons = areInManyTambons(villages);
  const toGroup = (code: string, villageNo: number, name: string, work: Work) => ({
    code,
    villageNo,
    name,
    total: work.volunteers,
    stages: work.stages as Record<CarbStage, number>,
  });
  const all = villages.map((v) =>
    toGroup(getVillageCode(v), v.villageNo, formatVillageName(v, inManyTambons), v),
  );
  const unknown = toGroup(UNKNOWN_VILLAGE, Infinity, UNKNOWN_VILLAGE_NAME, withoutVillage);
  return {
    groups: sortVillageGroups([...all, unknown].filter((group) => group.total > 0)),
    withoutVolunteers: all.filter((group) => group.total === 0).map((group) => group.name),
  };
}
