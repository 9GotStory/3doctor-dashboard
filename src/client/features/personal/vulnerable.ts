import { HOMEBOUND_OR_BEDRIDDEN_FILTER } from '@shared/index';
import {
  describeShare,
  formatCount,
  formatShare,
  joinThaiList,
  padStart,
} from '@/features/overview/format';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  type Village,
} from '@/features/report/villages';
import { formatUnitName } from '@/lib/unit';
import type { PersonalSummaryResponse, PersonalVulnerableResponse } from '@/types/api';
import type { PersonalUrlFilters } from './view';

export type Counts = PersonalVulnerableResponse['district'];
export type GroupRow = PersonalVulnerableResponse['units'][number];
export type ListFilters = Partial<PersonalUrlFilters>;

/** Below this a share says little and can point at a person (DESIGN.md). */
export const SMALLEST_SHARE_BASE = 10;

/** In percent. `null` when the base is too small for a share. */
export const getShare = (part: number, base: number) =>
  base < SMALLEST_SHARE_BASE ? null : (part / base) * 100;

/** Orders people without a service unit after every unit. */
export const unassignedLast = (a: { isUnassigned: boolean }, b: { isUnassigned: boolean }) =>
  Number(a.isUnassigned) - Number(b.isUnassigned);

export const NO_UNIT_NAME = 'ยังระบุหน่วยบริการไม่ได้';

export const DEPENDENTS = 'ผู้ที่ติดบ้านหรือติดเตียง';

/** Figures count people with details fetched, so every list they open does too (ADR-0021). */
export const COUNTED: ListFilters = { detailState: 'synced' };
export const DEPENDENT_FILTERS: ListFilters = {
  ...COUNTED,
  elderlyGroup: HOMEBOUND_OR_BEDRIDDEN_FILTER,
};

export const countDependents = (counts: Counts) => counts.homebound + counts.bedridden;

export const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The headline of the page, in parts that may each start a new line. */
export function describeRegistry({ syncMeta, headline }: PersonalSummaryResponse): string[] {
  const { activeCount } = syncMeta;
  const { dependents, dependentsWithoutThreeDoctors } = headline;
  if (activeCount === 0) return ['ยังไม่มีรายชื่อในทะเบียน 3 หมอ'];
  if (dependents === 0) return [`ทะเบียน 3 หมอมีประชากร ${formatCount(activeCount)} คน`];
  const complete = dependents - dependentsWithoutThreeDoctors;
  // Everyone or nobody needs no second figure
  const isSplit = complete > 0 && complete < dependents;
  const all = !isSplit && dependents > 1 ? 'ทั้ง' : '';
  return [
    `${DEPENDENTS}${all} ${isSplit ? `${formatCount(complete)} จาก ` : ''}${formatCount(dependents)} คน `,
    complete === 0 ? 'ยังมีหมอไม่ครบ 3 คน' : 'มีหมอครบ 3 คนแล้ว',
  ];
}

export const getUnitName = (row: Pick<GroupRow, 'label' | 'isUnassigned'>) =>
  row.isUnassigned ? row.label : formatUnitName(row.label);

/** From the largest down. */
const byCount = (countOf: (row: Counts) => number) => (a: GroupRow, b: GroupRow) =>
  countOf(b) - countOf(a) || getUnitName(a).localeCompare(getUnitName(b), 'th');

/** `รพ.` starts an abbreviation, which stands apart from the word before it. */
export const joinUnitNames = (names: readonly string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(' ')} และ ${names.at(-1) ?? ''}`
    : joinThaiList(names);

export interface CareRow {
  code: string;
  name: string;
  count: number;
}

/** What homebound and bedridden people have. */
export const getCareRows = (counts: Counts): CareRow[] => [
  { code: 'doctor1', name: 'มี อสม. ดูแล', count: counts.dependentsWithDoctor1 },
  { code: 'others', name: 'มีผู้อื่นในบ้านตามทะเบียน', count: counts.dependentsWithOthers },
  {
    code: 'doctors',
    name: 'มีหมอครบ 3 คน',
    count: countDependents(counts) - counts.dependentsWithoutThreeDoctors,
  },
  { code: 'disease', name: 'มีบันทึกโรคประจำตัว', count: counts.dependentsWithDisease },
  { code: 'phone', name: 'มีเบอร์โทรศัพท์', count: counts.dependentsWithPhone },
];

interface Measure {
  /** For the menu. */
  label: string;
  /** Who is counted, for a sentence and for screen readers. */
  who: string;
  count: (counts: Counts) => number;
  /** The people to compare with, and how many of them are in this group. */
  base: { name: string; count: (counts: Counts) => number; part: (counts: Counts) => number };
  filters: ListFilters;
}

export const MEASURES = {
  dependents: {
    label: DEPENDENTS,
    who: DEPENDENTS,
    count: countDependents,
    base: { name: 'ผู้สูงอายุ', count: (c) => c.aged60, part: (c) => c.aged60Dependents },
    filters: DEPENDENT_FILTERS,
  },
  incomplete: {
    label: `${DEPENDENTS}ซึ่งยังมีหมอไม่ครบ 3 คน`,
    who: `${DEPENDENTS}ซึ่งยังมีหมอไม่ครบ 3 คน`,
    count: (c) => c.dependentsWithoutThreeDoctors,
    base: {
      name: DEPENDENTS,
      count: countDependents,
      part: (c) => c.dependentsWithoutThreeDoctors,
    },
    filters: { ...DEPENDENT_FILTERS, doctorGap: 'missing_any' },
  },
  noOsk: {
    label: `${DEPENDENTS}ในบ้านที่ไม่มีบันทึกสมาชิก อสค.`,
    who: `${DEPENDENTS}ซึ่งอยู่ในบ้านที่ไม่มีบันทึกสมาชิก อสค. `,
    count: (c) => c.dependentsInHomesWithoutOsk,
    base: { name: DEPENDENTS, count: countDependents, part: (c) => c.dependentsInHomesWithoutOsk },
    filters: { ...DEPENDENT_FILTERS, homeWithoutOsk: '1' },
  },
  aged80Alone: {
    label: 'ผู้ที่มีอายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียน',
    who: 'ผู้ที่มีอายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียน',
    count: (c) => c.aged80Alone,
    base: { name: 'ผู้ที่มีอายุ 80 ปีขึ้นไป', count: (c) => c.aged80, part: (c) => c.aged80Alone },
    filters: { ...COUNTED, ageBand: '80-up', livingAlone: '1' },
  },
} as const satisfies Record<string, Measure>;

export type MeasureKey = keyof typeof MEASURES;

export const MEASURE_KEYS = Object.keys(MEASURES) as MeasureKey[];

const getMeasure = (key: MeasureKey): Measure => MEASURES[key];

/** The least and the most of the shares of units, unless they read the same. */
function findSpread(shares: readonly number[]): [least: number, most: number] | null {
  const [least, most] = [Math.min(...shares), Math.max(...shares)];
  return shares.length < 2 || least.toFixed(1) === most.toFixed(1) ? null : [least, most];
}

/**
 * Units with a low share of homebound and bedridden people may not have assessed everybody. Blank
 * unless one unit has at least `timesApart` times the share of another.
 */
export function describeAssessment(
  units: ReadonlyArray<Pick<GroupRow, 'isUnassigned' | 'aged60' | 'aged60Dependents'>>,
  timesApart = 1,
): string {
  const spread = findSpread(
    units
      .filter((unit) => !unit.isUnassigned && unit.aged60 >= SMALLEST_SHARE_BASE)
      .map((unit) => (unit.aged60Dependents / unit.aged60) * 100),
  );
  if (!spread || spread[1] < spread[0] * timesApart) return '';
  return `สัดส่วนของ${DEPENDENTS}ในกลุ่มผู้สูงอายุของแต่ละหน่วยบริการอยู่ระหว่าง${padStart(describeShare(spread[0]))} ถึง${padStart(describeShare(spread[1]))} หน่วยบริการที่มีสัดส่วนต่ำอาจยังประเมินผู้สูงอายุไม่ครบ จำนวนจึงอาจต่ำกว่าความเป็นจริง`;
}

/** One bar. */
export interface RankedRow {
  code: string;
  name: string;
  count: number;
  /** The share of its base, blank when the base is small. */
  note: string;
}

export interface RankedUnit extends RankedRow {
  isUnassigned: boolean;
  hasVillages: boolean;
}

export interface RankedVillage extends RankedRow {
  /** `null`: the API has no village filter for these people. */
  filters: ListFilters | null;
}

function describeBase(measure: Measure, counts: Counts): string {
  const base = measure.base.count(counts);
  if (base < SMALLEST_SHARE_BASE) return '';
  return `${formatShare((measure.base.part(counts) / base) * 100)} ของ${measure.base.name}`;
}

export function rankUnits(
  key: MeasureKey,
  { units, villages }: PersonalVulnerableResponse,
): RankedUnit[] {
  const measure = getMeasure(key);
  return units
    .toSorted(byCount(measure.count))
    .map((unit) => ({
      code: unit.key,
      name: getUnitName(unit),
      count: measure.count(unit),
      note: describeBase(measure, unit),
      isUnassigned: unit.isUnassigned ?? false,
      hasVillages: villages.some((v) => v.unitKey === unit.key && measure.count(v) > 0),
    }))
    .filter((unit) => !unit.isUnassigned || unit.count > 0)
    .toSorted(unassignedLast);
}

/** The API reads two digits, as `normalizeVillageNo` does. */
const LAST_VILLAGE_NO = 99;

/** Whether the list has a filter for the village. */
export const canFilterVillage = ({ tambon, villageNo }: Omit<Village, 'villageName'>) =>
  tambon !== '' && villageNo > 0 && villageNo <= LAST_VILLAGE_NO;

/** A village of the registry, which may have no number, or a number without a name. */
export const nameVillage = (village: Village, withTambon: boolean) =>
  village.villageNo > 0
    ? formatVillageName(village, withTambon).replace(/ +/g, ' ').trim()
    : `ไม่ระบุหมู่${village.tambon ? ` ต.${village.tambon}` : ''}`;

/** Villages with somebody to count, of one unit or of the district. */
export function rankVillages(
  key: MeasureKey,
  { villages }: PersonalVulnerableResponse,
  unitKey: string,
): RankedVillage[] {
  const measure = getMeasure(key);
  const own = villages.filter((v) => unitKey === '' || v.unitKey === unitKey);
  const inManyTambons = areInManyTambons(own);
  return own
    .filter((village) => measure.count(village) > 0)
    .map((village) => ({
      code: getVillageCode(village),
      name: nameVillage(village, inManyTambons),
      count: measure.count(village),
      note: describeBase(measure, village),
      filters: canFilterVillage(village)
        ? { ...measure.filters, village: getVillageCode(village) }
        : null,
    }))
    .toSorted(
      (a, b) =>
        Number(a.filters === null) - Number(b.filters === null) ||
        b.count - a.count ||
        a.code.localeCompare(b.code, 'th', { numeric: true }),
    );
}
