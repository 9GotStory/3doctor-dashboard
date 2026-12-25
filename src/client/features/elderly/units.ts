import { SCREENER_STATES } from '@shared/index';
import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { describeShare, formatCount } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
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

/** The units with people on the lists, and what the section leaves out. */
export function buildUnits(
  summary: readonly ElderlySummaryUnit[],
  options: readonly DashboardUnitOption[],
  tambonFilter: readonly string[],
): { units: ElderlyUnit[]; withoutUnit: number; withoutPeople: string[] } {
  const isOnView = (tambon: string) => tambonFilter.length === 0 || tambonFilter.includes(tambon);
  const known = summary.filter((unit) => unit.unitCode !== '');
  const unknown = summary.find((unit) => unit.unitCode === '');
  return {
    units: known
      .filter((unit) => countPeople(unit) > 0)
      .map(({ unitCode, unitName, ...unit }) => ({
        ...unit,
        code: unitCode,
        name: formatUnitName(unitName),
        tambons: (options.find((o) => o.code === unitCode)?.coveredTambons ?? []).filter(isOnView),
      })),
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
  `คัดกรอง${isRunning ? 'แล้ว' : 'ได้'} ${formatCount(work.screened)} คน จาก ${formatCount(countPeople(work))} คน`;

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
        `คิดเป็น${describeShare(getCoverage(unit))}`,
        `${getGroupName('waiting', isRunning)} ${formatCount(unit.waiting)} คน`,
        ...(lastYear
          ? [`ตลอดปีงบประมาณ ${lastYear.budgetYear} คัดกรองได้${describeShare(getCoverage(lastYear))}`]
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
    short: `${isRunning ? 'ยัง' : ''}ไม่ได้คัดกรองผู้ใด`,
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

/** `hasScreened`: without the registry nobody knows where the screened people live. */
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

/** Where the backlog is. For two units or more. */
export function describeUnits(
  units: readonly ElderlyUnit[],
  { isRunning, hasScreened }: VillageOptions,
): string {
  const yet = isRunning ? 'ยัง' : '';
  const shares = units.map(getCoverage);
  const lowest = describeShare(Math.min(...shares));
  const highest = describeShare(Math.max(...shares));
  const parts = [
    lowest === highest
      ? `ทุกหน่วยบริการคัดกรองได้${lowest}`
      : `หน่วยบริการคัดกรองได้ตั้งแต่${lowest} ถึง${highest}`,
  ];
  const idle = units.filter(
    (unit) => unit.volunteers.notStarted.volunteers > countVolunteers(unit) / 2,
  ).length;
  if (idle > 0) {
    parts.push(
      `${idle === units.length ? 'ทุกหน่วยบริการ' : `หน่วยบริการ ${formatCount(idle)} แห่ง`}มี อสม. เกินครึ่งที่${yet}ไม่ได้คัดกรองผู้ใด`,
    );
  }
  const villages = units.flatMap((unit) => unit.villages).filter((v) => countPeople(v) > 0);
  const empty = villages.filter((v) => v.screened === 0).length;
  if (hasScreened && empty > 0) {
    const unknown = units.some((unit) => unit.withoutVillage.screened > 0);
    parts.push(
      `หมู่บ้าน ${formatCount(empty)} แห่ง จาก ${formatCount(villages.length)} แห่ง ${yet}ไม่มีผู้ใดได้รับการคัดกรอง${unknown ? ' โดยไม่รวมผู้ที่ยังระบุหมู่บ้านไม่ได้' : ''}`,
    );
  }
  return parts.join(' ');
}

function describeCoverage(unit: ElderlyUnit, year: FiscalYearProgress, budgetYear: string): string {
  const { isRunning, elapsedPercent } = year;
  const last = getLastYear(unit, budgetYear);
  const before = last
    ? ` ขณะที่ตลอดปีงบประมาณ ${last.budgetYear} คัดกรองได้${describeShare(getCoverage(last))}`
    : '';
  const people = formatCount(countPeople(unit));
  if (unit.waiting === 0) return `คัดกรองผู้สูงอายุครบทั้ง ${people} คนแล้ว${before}`;
  if (unit.screened === 0) {
    return `${isRunning ? 'ยัง' : ''}ไม่มีผู้สูงอายุได้รับการคัดกรอง จากทั้งหมด ${people} คน${before}`;
  }
  const share = getCoverage(unit);
  const pace = isRunning ? ` ซึ่ง${share >= elapsedPercent ? 'เร็ว' : 'ช้า'}กว่าเวลาที่ผ่านไป` : '';
  return `${describeWork(unit, isRunning)} คิดเป็น${describeShare(share)}${pace}${before}`;
}

function describeVolunteers(unit: ElderlyUnit, isRunning: boolean): string[] {
  const total = countVolunteers(unit);
  const { finished, partWay, notStarted } = unit.volunteers;
  if (total === 0) return [];
  if (finished.volunteers === total) return ['อสม. ทุกคนคัดกรองครบแล้ว'];
  const yet = isRunning ? 'ยัง' : '';
  if (notStarted.volunteers === 0) {
    return [`อสม. ทุกคนเริ่มคัดกรองแล้ว โดยมี ${formatCount(partWay.volunteers)} คนที่${yet}คัดกรองไม่ครบ`];
  }
  const all = notStarted.volunteers === total;
  const who = all
    ? `${yet}ไม่มี อสม. คนใดเริ่มคัดกรอง จากทั้งหมด ${formatCount(total)} คน`
    : `อสม. ${formatCount(notStarted.volunteers)} คน จาก ${formatCount(total)} คน ${yet}ไม่ได้คัดกรองผู้ใด`;
  if (all || !isRunning) return [who];
  return [
    `${who} และมีผู้รอคัดกรองอยู่กับ อสม. กลุ่มนี้ ${formatCount(notStarted.waiting)} คน จากผู้ที่รอทั้งหมด ${formatCount(unit.waiting)} คน`,
  ];
}

function describePriority({ priority }: ElderlyUnit): string[] {
  const groups = [
    ...(priority.riskLastYear && priority.riskLastYear.people > 0
      ? [`${formatCount(priority.riskLastYear.people)} คนที่ปีก่อนพบความเสี่ยง`]
      : []),
    ...(priority.aged80.people > 0
      ? [`${formatCount(priority.aged80.people)} คนที่มีอายุ 80 ปีขึ้นไป`]
      : []),
  ];
  return groups.length > 0 ? [`ผู้ที่ยังรอคัดกรองมี ${groups.join(' และ ')}`] : [];
}

function describeTopVillage({ villages, withoutVillage }: ElderlyUnit): string[] {
  const most = Math.max(0, ...villages.map((v) => v.waiting));
  const [top, ...others] = villages.filter((v) => v.waiting === most);
  // No village stands out when several share the first place, or when more people have none known
  if (!top || others.length > 0 || villages.length < 2 || most <= withoutVillage.waiting) return [];
  const name = formatVillageName(top, areInManyTambons(villages));
  return [
    `หมู่บ้านที่มีผู้รอคัดกรองมากที่สุด คือ ${name} จำนวน ${formatCount(top.waiting)} คน${top.volunteers > 0 ? ` ซึ่งมี อสม. ผู้รับผิดชอบ ${formatCount(top.volunteers)} คน` : ''}`,
  ];
}

/** What to raise with a unit, from the lists of the two years only. */
export const buildUnitPoints = (
  unit: ElderlyUnit,
  year: FiscalYearProgress,
  budgetYear: string,
): string[] => [
  describeCoverage(unit, year, budgetYear),
  ...describeVolunteers(unit, year.isRunning),
  // In a year that has ended nobody is left to be screened first
  ...(year.isRunning ? [...describePriority(unit), ...describeTopVillage(unit)] : []),
];

export const getFacts = (unit: ElderlyUnit, isRunning: boolean): Array<[number | null, string]> => {
  const waits = getGroupName('waiting', isRunning);
  return [
    [unit.waiting, waits],
    [
      unit.volunteers.notStarted.volunteers,
      `อสม. ที่${isRunning ? 'ยัง' : ''}ไม่ได้คัดกรองผู้ใด จาก ${formatCount(countVolunteers(unit))} คน`,
    ],
    [
      unit.priority.riskLastYear?.people ?? null,
      `${waits} และปีก่อน${isRunning ? '' : 'หน้า'}พบความเสี่ยง`,
    ],
    [unit.priority.aged80.people, `${waits} และมีอายุ 80 ปีขึ้นไป`],
  ];
};
