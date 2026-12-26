import { HOMEBOUND_OR_BEDRIDDEN_FILTER } from '@shared/index';
import { describeShare, formatCount, joinThaiList, padStart } from '@/features/overview/format';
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
  const { activeCount, detailSyncedCount } = syncMeta;
  if (activeCount === 0) return ['ยังไม่มีรายชื่อในทะเบียน 3 หมอ'];
  const { villages, withThreeDoctors, dependents, dependentsWithoutThreeDoctors } = headline;
  const parts = [
    `ทะเบียน 3 หมอของอำเภอสองมีประชากร ${formatCount(activeCount)} คน${villages > 0 ? ` ใน ${formatCount(villages)} หมู่บ้าน` : ''}`,
  ];
  if (dependents > 0) {
    parts.push(
      `มี${DEPENDENTS} ${formatCount(dependents)} คน`,
      dependentsWithoutThreeDoctors > 0
        ? `ในจำนวนนี้ ${formatCount(dependentsWithoutThreeDoctors)} คนยังมีหมอไม่ครบ 3 คน`
        : 'ซึ่งมีหมอครบ 3 คนแล้วทุกคน',
    );
  }
  if (detailSyncedCount >= SMALLEST_SHARE_BASE) {
    const share = describeShare((withThreeDoctors / detailSyncedCount) * 100);
    parts.push(
      detailSyncedCount < activeCount
        ? `และผู้ที่ดึงรายละเอียดแล้ว${padStart(share)} มีหมอครบ 3 คน`
        : `และประชากรทั้งทะเบียน${padStart(share)} มีหมอครบ 3 คน`,
    );
  }
  return parts.map((part, i) => (i < parts.length - 1 ? `${part} ` : part));
}

export const getUnitName = (row: Pick<GroupRow, 'label' | 'isUnassigned'>) =>
  row.isUnassigned ? row.label : formatUnitName(row.label);

/** From the largest down. The sentence and the chart name units with equal counts in one order. */
const byCount = (countOf: (row: Counts) => number) => (a: GroupRow, b: GroupRow) =>
  countOf(b) - countOf(a) || getUnitName(a).localeCompare(getUnitName(b), 'th');

/** The names of units and their total, leaving out people without a unit. */
function getTopUnits(units: readonly GroupRow[], countOf: (row: Counts) => number) {
  const ranked = units
    .filter((unit) => !unit.isUnassigned && countOf(unit) > 0)
    .toSorted(byCount(countOf));
  const top = ranked.slice(0, 3);
  return {
    isAll: ranked.length === top.length && !units.some((u) => u.isUnassigned && countOf(u) > 0),
    size: top.length,
    names: joinUnitNames(top.map(getUnitName)),
    count: sum(top.map(countOf)),
  };
}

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
  { code: 'doctor1', name: 'มีหมอคนที่ 1 (อสม.)', count: counts.dependentsWithDoctor1 },
  { code: 'others', name: 'มีผู้อื่นในบ้านตามทะเบียน', count: counts.dependentsWithOthers },
  {
    code: 'doctors',
    name: 'มีหมอครบ 3 คน',
    count: countDependents(counts) - counts.dependentsWithoutThreeDoctors,
  },
  { code: 'disease', name: 'มีบันทึกโรคประจำตัว', count: counts.dependentsWithDisease },
  { code: 'phone', name: 'มีเบอร์โทรศัพท์ที่ใช้ได้', count: counts.dependentsWithPhone },
];

export function describeCare({ district, units }: PersonalVulnerableResponse): string {
  const all = countDependents(district);
  if (all === 0) return `ไม่พบ${DEPENDENTS}ในทะเบียน`;
  const {
    dependentsWithoutThreeDoctors: incomplete,
    dependentsAlone,
    dependentsWithPhone,
  } = district;
  const hasAllVolunteers = district.dependentsWithDoctor1 === all;
  const top = getTopUnits(units, (row) => row.dependentsWithoutThreeDoctors);
  const where =
    !top.isAll && top.size === 3 && top.count * 2 >= incomplete
      ? ` โดย ${formatCount(top.count)} คนอยู่ในพื้นที่ของหน่วยบริการ 3 แห่ง ได้แก่ ${top.names}`
      : '';
  return [
    `${DEPENDENTS} ${formatCount(all)} คน${hasAllVolunteers ? 'มี อสม. ดูแลครบทุกคน' : ` มี อสม. ดูแลแล้ว ${formatCount(district.dependentsWithDoctor1)} คน`}`,
    incomplete === 0
      ? 'และมีหมอครบ 3 คนทุกคน'
      : `${hasAllVolunteers ? 'แต่' : 'และ'} ${formatCount(incomplete)} คนยังมีหมอไม่ครบ 3 คน${where}`,
    ...(dependentsAlone > 0
      ? [`นอกจากนี้ ${formatCount(dependentsAlone)} คนเป็นคนเดียวในทะเบียนที่อยู่บ้านเลขที่นั้น`]
      : []),
    dependentsWithPhone === 0
      ? 'และไม่มีผู้ใดมีเบอร์โทรศัพท์ที่ใช้ได้ในทะเบียน'
      : `และมี ${formatCount(dependentsWithPhone)} คนที่มีเบอร์โทรศัพท์ซึ่งใช้ติดต่อได้`,
  ].join(' ');
}

/** Never says that a unit has no caregivers: the registry may not have them (ADR-0021). */
export const describeFewOsk = (unitsWithFewOsk: number) =>
  `อสค. คืออาสาสมัครประจำครอบครัว${
    unitsWithFewOsk > 0
      ? ` หน่วยบริการ ${formatCount(unitsWithFewOsk)} แห่งแทบไม่มีบันทึกสมาชิก อสค. ตัวเลขของหน่วยบริการเหล่านั้นจึงอาจหมายถึงยังไม่ได้บันทึก ไม่ใช่ไม่มีผู้ดูแล`
      : ' ตัวเลขนี้นับจากที่บันทึกไว้ในทะเบียนเท่านั้น'
  }`;

interface Measure {
  /** For the menu. */
  label: string;
  /** Who is counted, at the start of a sentence. */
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
export function findSpread(shares: readonly number[]): [least: number, most: number] | null {
  const [least, most] = [Math.min(...shares), Math.max(...shares)];
  return shares.length < 2 || least.toFixed(1) === most.toFixed(1) ? null : [least, most];
}

function describeSpread(measure: Measure, units: readonly GroupRow[]): string {
  const spread = findSpread(
    units
      .filter((unit) => !unit.isUnassigned && measure.base.count(unit) >= SMALLEST_SHARE_BASE)
      .map((unit) => (measure.base.part(unit) / measure.base.count(unit)) * 100),
  );
  if (!spread) return '';
  return ` สัดส่วนของผู้ที่ติดบ้านหรือติดเตียงในกลุ่มผู้สูงอายุตามทะเบียนต่างกันไปในแต่ละหน่วยบริการ ตั้งแต่${padStart(describeShare(spread[0]))} ถึง${padStart(describeShare(spread[1]))} จึงควรตรวจสอบว่าหน่วยบริการที่มีสัดส่วนต่ำประเมินผู้สูงอายุครบแล้วหรือไม่`;
}

export function describePlaces(
  key: MeasureKey,
  { district, units, unitsWithFewOsk }: PersonalVulnerableResponse,
): string {
  const measure = getMeasure(key);
  const total = measure.count(district);
  if (total === 0) return `ไม่พบ${measure.who.trimEnd()}ในทะเบียน`;
  const top = getTopUnits(units, measure.count);
  const share =
    total >= SMALLEST_SHARE_BASE
      ? ` หรือ${padStart(describeShare((top.count / total) * 100))} ของทั้งอำเภอ`
      : '';
  let where = '';
  if (top.size > 0) {
    where = top.isAll
      ? ` อยู่ในพื้นที่ของ ${top.names}`
      : ` หน่วยบริการที่มีจำนวนมากที่สุด${top.size > 1 ? ` ${top.size} อันดับแรก` : ''} ได้แก่ ${top.names} ${top.size > 1 ? 'รวม ' : 'จำนวน '}${formatCount(top.count)} คน${share}`;
  }
  const more =
    key === 'dependents'
      ? describeSpread(measure, units)
      : key === 'noOsk'
        ? ` ${describeFewOsk(unitsWithFewOsk)}`
        : '';
  return `${measure.who}มี ${formatCount(total)} คน${where}${more}`;
}

/** One bar. */
export interface RankedRow {
  code: string;
  name: string;
  count: number;
  /** The count against its base, without a share when the base is small. */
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
  const share = describeShare((measure.base.part(counts) / base) * 100);
  return `${share} ของ${measure.base.name} ${formatCount(base)} คน`;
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

export function describeLiving({
  district,
  aged60Living: { alone, onlyAged60, withOthers },
  aged60HomesWithChildrenOnly: homes,
}: PersonalVulnerableResponse): string {
  if (alone + onlyAged60 + withOthers === 0) {
    return 'ทะเบียนไม่มีบ้านเลขที่ที่ใช้ได้ของผู้สูงอายุ จึงยังบอกไม่ได้ว่าผู้สูงอายุอยู่กับผู้ใด';
  }
  const parts = [
    alone > 0
      ? `ตามทะเบียน ผู้สูงอายุ ${formatCount(alone)} คนเป็นคนเดียวที่อยู่บ้านเลขที่นั้น${district.aged80Alone > 0 ? ` ในจำนวนนี้ ${formatCount(district.aged80Alone)} คนมีอายุ 80 ปีขึ้นไป` : ''}`
      : 'ตามทะเบียน ผู้สูงอายุทุกคนที่มีบ้านเลขที่มีผู้อื่นอยู่บ้านเลขที่เดียวกัน',
  ];
  if (onlyAged60 > 0) {
    parts.push(`${alone > 0 ? 'อีก' : 'โดย'} ${formatCount(onlyAged60)} คนอยู่กับผู้สูงอายุด้วยกันเท่านั้น`);
  }
  if (homes > 0) {
    parts.push(
      `และมีบ้าน ${formatCount(homes)} หลังที่ผู้สูงอายุอยู่กับเด็กอายุต่ำกว่า 15 ปี โดยไม่มีผู้ที่มีอายุ 15 ถึง 59 ปีอยู่ด้วย`,
    );
  }
  return parts.join(' ');
}
