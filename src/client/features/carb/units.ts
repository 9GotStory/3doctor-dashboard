import type { CarbStage } from '@shared/index';
import type { CarbSummaryResponse, DashboardUnitOption } from '@/types/api';
import { describeShare, formatCount, joinThaiList } from '@/features/overview/format';
import type { StageGroup } from '@/features/report/stage-groups';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  listVillages,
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

const TOP_UNITS = 5;

const COUNTED = 'ประชาชนได้รับการนับคาร์บ';
// The report does not say who was counted, so a village is known by its อสม. only
const NOBODY = 'ไม่มี อสม. คนใดนับคาร์บให้ประชาชน';
const SOMEBODY = 'มี อสม. ที่นับคาร์บให้ประชาชน';

/** Where the people counted are, and where nobody has been counted. For two units or more. */
export function describeUnits(
  units: readonly CarbUnit[],
  /** In the whole area on view, by อสม. without a known unit too. */
  citizensCounted: number,
  isRunning: boolean,
): string {
  const yet = isRunning ? 'ยัง' : '';
  const done = isRunning ? 'แล้ว' : '';
  const idle = units.filter(hasNobodyCounted).length;
  if (idle === units.length) return `${yet}ไม่มีหน่วยบริการใดนับคาร์บให้ประชาชน`;

  const counts = units.map((unit) => unit.citizensCounted).toSorted((a, b) => b - a);
  const contributing = counts.filter((n) => n > 0).length;
  const parts: string[] = [];
  if (contributing > TOP_UNITS) {
    const top = counts.slice(0, TOP_UNITS).reduce((sum, n) => sum + n, 0);
    parts.push(
      `หน่วยบริการ ${TOP_UNITS} แห่งที่นับคาร์บให้ประชาชนได้มากที่สุด นับได้รวมกันร้อยละ ${((top / citizensCounted) * 100).toFixed(1)} ของประชาชนที่ได้รับการนับคาร์บ${done}`,
    );
  }
  parts.push(
    idle > 0
      ? `หน่วยบริการ ${idle} แห่ง จาก ${units.length} แห่ง ${yet}ไม่มี${COUNTED}`
      : `ทุกหน่วยบริการมี${COUNTED}${done}`,
  );
  const villages = units.flatMap((unit) => unit.knownVillages);
  if (villages.length > 0) {
    const empty = villages.filter(hasNobodyCounted).length;
    parts.push(
      empty > 0
        ? `หมู่บ้าน ${formatCount(empty)} แห่ง จาก ${formatCount(villages.length)} แห่ง ${yet}${NOBODY}${describeUnknown(units)}`
        : `ทุกหมู่บ้าน${SOMEBODY}${done}`,
    );
  }
  return parts.join(' ');
}

/** Work that no village can claim may belong to one that seems to have none. */
const describeUnknown = (units: ReadonlyArray<Pick<CarbUnit, 'withoutVillage'>>) =>
  units.every((unit) => hasNobodyCounted(unit.withoutVillage))
    ? ''
    : ' โดยไม่รวม อสม. ที่ยังระบุหมู่บ้านไม่ได้';

/** Villages of a unit with nobody counted; `null` when no village of it is known. */
export const countEmptyVillages = ({ knownVillages }: CarbUnit): number | null =>
  knownVillages.length > 0 ? knownVillages.filter(hasNobodyCounted).length : null;

/** `คือ ก` or `ได้แก่ ก ข และค` */
export const listNames = (names: readonly string[]) =>
  `${names.length === 1 ? 'คือ' : 'ได้แก่'} ${joinThaiList(names)}`;

export function describeVillages(unit: CarbUnit, isRunning: boolean): string {
  const { knownVillages: villages } = unit;
  const yet = isRunning ? 'ยัง' : '';
  const done = isRunning ? 'แล้ว' : '';
  const unknown = describeUnknown([unit]);
  const inManyTambons = areInManyTambons(unit.villages);
  const names = villages
    .filter(hasNobodyCounted)
    .toSorted((a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.villageNo - b.villageNo)
    .map((village) => formatVillageName(village, inManyTambons));
  if (villages.length === 0) return '';
  if (names.length === 0) {
    return villages.length === 1 ? `หมู่บ้านนี้${SOMEBODY}${done}` : `ทุกหมู่บ้าน${SOMEBODY}${done}`;
  }
  if (villages.length === 1) return `${names[0]} ${yet}${NOBODY}${unknown}`;
  if (names.length === villages.length) return `ทุกหมู่บ้าน${yet}${NOBODY}${unknown}`;
  const listed = names.length <= 3 ? ` ${listNames(names)}` : '';
  return `หมู่บ้าน ${names.length} แห่ง จาก ${villages.length} แห่ง ${yet}${NOBODY}${listed}${unknown}`;
}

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

function describeNotStarted(
  { stages, total, villages, withoutVillage }: CarbUnit,
  isRunning: boolean,
): string {
  const yet = isRunning ? 'ยัง' : '';
  if (stages.complete === total) return 'อสม. ทุกคนทำครบทั้ง 2 รายการแล้ว';
  if (stages.notStarted === 0) return 'อสม. ทุกคนเริ่มนับคาร์บแล้ว';
  if (stages.notStarted === total) return `${yet}ไม่มี อสม. คนใดเริ่มนับคาร์บ`;
  const text = `อสม. ${formatCount(stages.notStarted)} คน จาก ${formatCount(total)} คน ${yet}ไม่ได้เริ่มนับคาร์บ`;
  const staffed = villages.filter((v) => v.volunteers > 0);
  const most = Math.max(0, ...staffed.map((v) => v.stages.notStarted));
  const top = staffed.filter((v) => v.stages.notStarted === most);
  // No village stands out with the same number everywhere, or when more อสม. have none known
  if (top.length === staffed.length || withoutVillage.stages.notStarted >= most) return text;
  const inManyTambons = areInManyTambons(villages);
  const names = listVillages(top.map((v) => formatVillageName(v, inManyTambons)));
  return `${text} หมู่บ้านที่มีจำนวนมากที่สุดคือ ${names} ${top.length > 1 ? 'แห่งละ' : 'จำนวน'} ${formatCount(most)} คน`;
}

function describeCitizens(unit: CarbUnit, budgetYear: string, isRunning: boolean): string[] {
  const { citizensCounted, unstated, lastYear, care } = unit;
  const previousYear = Number(budgetYear) - 1;
  const before = lastYear?.citizensCounted ?? 0;
  if (isCountUnstated(unit)) {
    return [
      `อสม. ${formatCount(unstated)} คนนับคาร์บให้ประชาชน${isRunning ? 'แล้ว' : ''} แต่ข้อมูลไม่ได้ระบุว่านับได้กี่คน`,
    ];
  }
  if (citizensCounted === 0) {
    const nobody = `${isRunning ? 'ยัง' : ''}ไม่มี${COUNTED}`;
    return [
      before > 0
        ? `${nobody} ขณะที่ตลอดปีงบประมาณ ${previousYear} นับได้ ${formatCount(before)} คน`
        : nobody,
    ];
  }
  const points: string[] = [];
  const population = care?.population ?? 0;
  if (population > 0) {
    const share = describeShare((citizensCounted / population) * 100);
    points.push(
      `${COUNTED}${isRunning ? 'แล้ว' : ''} ${formatCount(citizensCounted)} คน คิดเป็น${share} ของประชากรในทะเบียน 3 หมอ ${formatCount(population)} คน${citizensCounted > population ? ' ทั้งนี้ทะเบียนยังไม่ครบทุกคน สัดส่วนจึงเกินร้อยละ 100 ได้' : ''}`,
    );
  }
  if (before > 0) {
    const share = describeShare((citizensCounted / before) * 100);
    const lead = `ตลอดปีงบประมาณ ${previousYear} นับได้ ${formatCount(before)} คน ${isRunning ? 'ปีนี้' : `ปีงบประมาณ ${budgetYear} `}`;
    points.push(
      citizensCounted === before
        ? `${lead}นับได้เท่ากัน`
        : citizensCounted > before
          ? `${lead}นับได้มากกว่า${isRunning ? 'ปีก่อน' : 'ปีก่อนหน้า'} ${formatCount(citizensCounted - before)} คน`
          : `${lead}นับได้${share} ของจำนวนนั้น`,
    );
  }
  return points;
}

/** What to raise with a unit, from this report and the registry only. */
export function buildUnitPoints(unit: CarbUnit, budgetYear: string, isRunning: boolean): string[] {
  const idle = unit.care?.stages.notStarted;
  return [
    describeNotStarted(unit, isRunning),
    ...describeCitizens(unit, budgetYear, isRunning),
    ...(idle && idle.diabetes > 0
      ? [
          `ในกลุ่มที่${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มนับคาร์บ มี อสม. ${formatCount(idle.volunteersWithDiabetes)} คนที่ดูแลผู้ป่วยเบาหวาน รวมผู้ป่วย ${formatCount(idle.diabetes)} คน${idle.volunteers < unit.stages.notStarted ? ' นับเฉพาะ อสม. ที่จับคู่กับทะเบียน 3 หมอได้' : ''}`,
        ]
      : []),
  ];
}
