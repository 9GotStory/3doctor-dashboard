import { SCREENER_STATES } from '@shared/index';
import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { formatCount, formatShare } from '@/features/overview/format';
import type { StageGroup, StageStep } from '@/features/report/stage-groups';
import type { TrackedUnit } from '@/features/report/tracked-units';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  UNKNOWN_VILLAGE,
  UNKNOWN_VILLAGE_NAME,
} from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import { getUnitOnView, WHOLE_AREA, type AreaFilters } from '@/lib/unit-on-view';
import { sumVolunteers } from './backlog';
import { countPeople, getCoverage, type Coverage, getGroupName } from './progress';

export type ElderlySummaryUnit = ElderlySummaryResponse['units'][number];

/** One colour each on every chart of the tab (DESIGN.md). */
export const SCREENED_COLOR = '#1e2e5c';
export const WAITING_COLOR = '#8798d6';
/** Screened, without a risk. */
export const NORMAL_COLOR = '#5268b8';

export interface ElderlyUnit extends Omit<ElderlySummaryUnit, 'unitCode' | 'unitName'> {
  code: string;
  name: string;
  /** Those on view, when a tambon filter is set. */
  tambons: string[];
}

export const findWithPeople = (summary: readonly ElderlySummaryUnit[]): ElderlySummaryUnit[] =>
  summary.filter((unit) => unit.unitCode !== '' && countPeople(unit) > 0);

/** The units with people on the lists, and what the section leaves out. */
export function buildUnits(
  summary: readonly ElderlySummaryUnit[],
  options: readonly DashboardUnitOption[],
  tambonFilter: readonly string[],
  chosen: AreaFilters['units'] = WHOLE_AREA.units,
): {
  units: ElderlyUnit[];
  /** Of the one unit on view, if there is one. */
  onlyUnitCode: string | undefined;
  withoutUnit: number;
  withoutPeople: string[];
} {
  const isOnView = (tambon: string) => tambonFilter.length === 0 || tambonFilter.includes(tambon);
  const known = summary.filter((unit) => unit.unitCode !== '');
  const unknown = summary.find((unit) => unit.unitCode === '');
  const withPeople = findWithPeople(summary);
  return {
    units: withPeople.map(({ unitCode, unitName, ...unit }) => ({
      ...unit,
      code: unitCode,
      name: formatUnitName(unitName),
      tambons: (options.find((o) => o.code === unitCode)?.coveredTambons ?? []).filter(isOnView),
    })),
    onlyUnitCode: getUnitOnView(
      { tambons: tambonFilter, units: chosen, unitOptions: options },
      withPeople.map((unit) => unit.unitCode),
    ),
    withoutUnit: unknown ? countPeople(unknown) : 0,
    withoutPeople: known
      .filter((unit) => countPeople(unit) === 0)
      .map((unit) => formatUnitName(unit.unitName)),
  };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'th');

/** The unit with the lowest share screened comes first. */
export const sortByCoverage = (units: readonly ElderlyUnit[]): ElderlyUnit[] =>
  units.toSorted((a, b) => getCoverage(a) - getCoverage(b) || byName(a, b));

const getLastYear = ({ finals }: ElderlyUnit, budgetYear: string) =>
  finals.find((final) => final.budgetYear === String(Number(budgetYear) - 1));

const describeWork = (work: Coverage, isRunning: boolean) =>
  `คัดกรอง${isRunning ? 'แล้ว' : 'ได้'} ${formatCount(work.screened)} จาก ${formatCount(countPeople(work))} คน (${formatShare(getCoverage(work))})`;

/** Short enough for the end of a bar. */
const noteWaiting = ({ waiting }: Coverage, isRunning: boolean) =>
  `${isRunning ? 'รอ' : 'ขาด'} ${formatCount(waiting)} คน`;

export function buildUnitTracks(
  units: readonly ElderlyUnit[],
  budgetYear: string,
  isRunning: boolean,
): TrackedUnit[] {
  return units.map((unit) => {
    const lastYear = getLastYear(unit, budgetYear);
    return {
      code: unit.code,
      name: unit.name,
      percent: getCoverage(unit),
      previousPercent: lastYear ? getCoverage(lastYear) : null,
      note: noteWaiting(unit, isRunning),
      lines: [
        describeWork(unit, isRunning),
        `${getGroupName('waiting', isRunning)} ${formatCount(unit.waiting)} คน`,
        ...(lastYear
          ? [`สิ้นปีงบประมาณ ${lastYear.budgetYear} คัดกรองได้ ${formatShare(getCoverage(lastYear))}`]
          : []),
      ],
    };
  });
}

export const getVolunteerSteps = (
  isRunning: boolean,
): Array<StageStep & { key: (typeof SCREENER_STATES)[number] }> => [
  { key: 'finished', short: 'คัดกรองครบแล้ว', color: '#1e2e5c' },
  { key: 'partWay', short: 'คัดกรองแล้วบางส่วน', color: '#6c80c9' },
  {
    key: 'notStarted',
    short: isRunning ? 'ยังไม่เริ่ม' : 'ไม่ได้เริ่ม',
    color: '#c9d3f0',
  },
];

const countVolunteers = ({ volunteers }: ElderlyUnit) => sumVolunteers(volunteers);

/** The unit with the largest share of อสม. who have not started comes first. */
export function groupVolunteers(units: readonly ElderlyUnit[]): StageGroup[] {
  const idleShare = ({ stages, total }: StageGroup) => (stages.notStarted ?? 0) / total;
  return units
    .map((unit) => ({
      code: unit.code,
      name: unit.name,
      total: countVolunteers(unit),
      stages: Object.fromEntries(
        SCREENER_STATES.map((state) => [state, unit.volunteers[state].volunteers]),
      ),
    }))
    .filter((group) => group.total > 0)
    .toSorted((a, b) => idleShare(b) - idleShare(a) || byName(a, b));
}

/**
 * Whether anybody knows where the screened people live. The file of the list says it, and for a year
 * that was synced before the source rows were kept only the registry does (#186).
 */
export const knowsScreenedVillages = (
  summary: readonly ElderlySummaryUnit[],
  registryStatus: ElderlySummaryResponse['registryStatus'],
): boolean =>
  registryStatus === 'ok' || summary.some(({ villages }) => villages.some((v) => v.screened > 0));

/** `hasScreened`: as `knowsScreenedVillages` says. */
export const getVillageSteps = (isRunning: boolean, hasScreened: boolean): StageStep[] => [
  {
    key: 'waiting',
    short: getGroupName('waiting', isRunning),
    color: WAITING_COLOR,
  },
  ...(hasScreened ? [{ key: 'screened', short: 'คัดกรองแล้ว', color: SCREENED_COLOR }] : []),
];

export interface VillageGroup extends StageGroup {
  /** `null` for the people of all units whose village is unknown. */
  unit: ElderlyUnit | null;
}

const toStages = ({ screened, waiting }: Coverage, hasScreened: boolean) => ({
  total: hasScreened ? screened + waiting : waiting,
  stages: { waiting, screened },
});

function toVillageGroup(
  code: string,
  name: string,
  unit: ElderlyUnit | null,
  work: Coverage,
  { isRunning, hasScreened }: VillageOptions,
): VillageGroup {
  return {
    code,
    name,
    unit,
    ...toStages(work, hasScreened),
    note: work.waiting > 0 ? noteWaiting(work, isRunning) : undefined,
  };
}

interface VillageOptions {
  isRunning: boolean;
  hasScreened: boolean;
}

/** Villages with most people waiting first. The people whose village is unknown stand last. */
export function groupVillages(
  units: readonly ElderlyUnit[],
  /** Everybody whose village is unknown, also those without a unit. */
  unknown: Coverage,
  options: VillageOptions,
): { villages: VillageGroup[]; unknown: VillageGroup | null } {
  const villages = units
    .flatMap((unit) => {
      const inManyTambons = areInManyTambons(unit.villages);
      return unit.villages.map((v) =>
        toVillageGroup(
          `${unit.code}|${getVillageCode(v)}`,
          formatVillageName(v, inManyTambons),
          unit,
          v,
          options,
        ),
      );
    })
    .filter((group) => group.total > 0)
    .toSorted((a, b) => (b.stages.waiting ?? 0) - (a.stages.waiting ?? 0) || byName(a, b));
  const rest = toVillageGroup(UNKNOWN_VILLAGE, UNKNOWN_VILLAGE_NAME, null, unknown, options);
  return { villages, unknown: rest.total > 0 ? rest : null };
}

/** Everybody whose village is unknown, from all units and from none. */
export const sumWithoutVillage = (summary: readonly ElderlySummaryUnit[]): Coverage =>
  summary.reduce(
    (sum, { withoutVillage }) => ({
      screened: sum.screened + withoutVillage.screened,
      waiting: sum.waiting + withoutVillage.waiting,
    }),
    { screened: 0, waiting: 0 },
  );

/** How much of the waiting is with the อสม. who have not started. */
function describeIdleShare({ volunteers: { notStarted }, waiting }: ElderlyUnit): string[] {
  if (notStarted.waiting === 0 || notStarted.waiting === waiting) return [];
  return [
    `ผู้รอคัดกรอง ${formatCount(notStarted.waiting)} จาก ${formatCount(waiting)} คน อยู่กับ อสม. ที่ยังไม่เริ่ม`,
  ];
}

function describeTopVillage({ villages, withoutVillage }: ElderlyUnit): string[] {
  const most = Math.max(0, ...villages.map((v) => v.waiting));
  const [top, ...others] = villages.filter((v) => v.waiting === most);
  // No village stands out when several share the first place, or when more people have none known
  if (!top || others.length > 0 || villages.length < 2 || most <= withoutVillage.waiting) return [];
  const name = formatVillageName(top, areInManyTambons(villages));
  return [
    `${name} มีผู้รอคัดกรองมากที่สุด ${formatCount(top.waiting)} คน${top.volunteers > 0 ? ` โดยมี อสม. ผู้รับผิดชอบ ${formatCount(top.volunteers)} คน` : ''}`,
  ];
}

/** What to raise with a unit beside its facts. In a year that has ended nobody waits any more. */
export const buildUnitPoints = (unit: ElderlyUnit, isRunning: boolean): string[] =>
  isRunning ? [...describeIdleShare(unit), ...describeTopVillage(unit)] : [];

export const getFacts = (unit: ElderlyUnit, isRunning: boolean): Array<[number | null, string]> => {
  const waits = getGroupName('waiting', isRunning);
  return [
    [unit.waiting, waits],
    [
      unit.volunteers.notStarted.volunteers,
      `อสม. ที่${isRunning ? 'ยังไม่เริ่ม' : 'ไม่ได้เริ่ม'} จาก ${formatCount(countVolunteers(unit))} คน`,
    ],
    [unit.priority.riskLastYear?.people ?? null, `${waits} และปีก่อนพบความเสี่ยง`],
    [unit.priority.aged80.people, `${waits} และมีอายุ 80 ปีขึ้นไป`],
  ];
};
