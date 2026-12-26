import { VOLUNTEER_LOADS, type VolunteerLoad } from '@shared/index';
import { describeShare, formatCount, joinThaiList, padStart } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import {
  COUNTED,
  DEPENDENTS,
  getShare,
  getUnitName,
  NO_UNIT_NAME,
  joinUnitNames,
  SMALLEST_SHARE_BASE,
  sum,
  unassignedLast,
  type ListFilters,
} from './vulnerable';

type Doctors = PersonalDoctorsResponse;
type Volunteers = Doctors['volunteers'];
type Unit = Doctors['units'][number];

/** The three doctors, and how the figures and the list count the people without each of them. */
export const DOCTORS = [
  { no: 1, who: 'อสม.', missing: 'missingDoctor1', doctorGap: 'missing_doctor1' },
  { no: 2, who: 'รพ.สต.', missing: 'missingDoctor2', doctorGap: 'missing_doctor2' },
  { no: 3, who: 'รพ.', missing: 'missingDoctor3', doctorGap: 'missing_doctor3' },
] as const;

type Doctor = (typeof DOCTORS)[number];

/** People by the doctors they lack. The five parts add up to everybody. */
export function countDoctorGaps({ combinations }: Doctors) {
  const count = (test: (c: Doctors['combinations'][number]) => boolean) =>
    sum(combinations.filter(test).map((c) => c.people));
  return {
    complete: count((c) => c.doctor1 && c.doctor2 && c.doctor3),
    only2: count((c) => c.doctor1 && !c.doctor2 && c.doctor3),
    only3: count((c) => c.doctor1 && c.doctor2 && !c.doctor3),
    both2And3: count((c) => c.doctor1 && !c.doctor2 && !c.doctor3),
    noDoctor1: count((c) => !c.doctor1),
  };
}

/** The gap of a doctor is told from this percentage of the registry upwards. */
const NOTABLE_GAP = 1;
/** Units "hold" a gap when they have this part of it. */
const MOST_OF_GAP = 0.8;

/** The fewest units that hold most of the people without this doctor. */
function findGapUnits({ units }: Doctors, { missing }: Doctor) {
  const total = sum(units.map((unit) => unit[missing]));
  const ranked = units
    .filter((unit) => !unit.isUnassigned && unit[missing] > 0)
    .toSorted((a, b) => b[missing] - a[missing]);
  const held: Unit[] = [];
  let people = 0;
  for (const unit of ranked) {
    if (people >= total * MOST_OF_GAP) break;
    held.push(unit);
    people += unit[missing];
  }
  const measured = units.filter((unit) => !unit.isUnassigned && unit.people > 0).length;
  return {
    units: held.length,
    share: people / total,
    name: held.length === 1 ? getUnitName(held[0]!) : null,
    isConcentrated:
      people >= total * MOST_OF_GAP &&
      held.length * 3 <= measured &&
      // A large unit can hold most of a gap that is no wider there than elsewhere
      people * 2 >= sum(held.map((unit) => unit.people)),
  };
}

/** Blank unless the gap of a doctor sits in a few units (ADR-0021, decision 7). */
export function describeConcentration(data: Doctors): string {
  const { people, units } = data;
  const where = DOCTORS.filter(({ missing }) => {
    const total = sum(units.map((unit) => unit[missing]));
    return total >= SMALLEST_SHARE_BASE && (total / people) * 100 >= NOTABLE_GAP;
  })
    .map((doctor) => ({ no: doctor.no, ...findGapUnits(data, doctor) }))
    .filter((gap) => gap.isConcentrated)
    .map(
      ({ no, units: held, share, name }) =>
        `ผู้ที่ยังไม่มีหมอคนที่ ${no} ${share === 1 ? 'ทั้งหมด' : describeShare(share * 100)} อยู่ใน${name ? ` ${name} เพียงแห่งเดียว` : `หน่วยบริการ ${formatCount(held)} แห่ง`}`,
    );
  if (where.length === 0) return '';
  return `${joinThaiList(where)} จึงควรแก้ไขการบันทึกในระบบ 3 หมอทั้งหน่วยบริการ มากกว่าแก้ทีละคน`;
}

export interface GapCell {
  doctor: Doctor;
  missing: number;
  /** `null` in a unit with too few people for a share. */
  percent: number | null;
  filters: ListFilters;
}

export interface GapRow {
  code: string;
  name: string;
  people: number;
  isUnassigned: boolean;
  cells: GapCell[];
}

/** From the largest gaps down, then units too small for a share, then people without a unit. */
export const getGapRows = ({ units }: Doctors): GapRow[] =>
  units
    .filter((unit) => unit.people > 0)
    .map((unit): GapRow => ({
      code: unit.key,
      name: getUnitName(unit),
      people: unit.people,
      isUnassigned: unit.isUnassigned ?? false,
      cells: DOCTORS.map((doctor) => ({
        doctor,
        missing: unit[doctor.missing],
        percent: getShare(unit[doctor.missing], unit.people),
        filters: { ...COUNTED, hospcode: unit.key, doctorGap: doctor.doctorGap },
      })),
    }))
    .toSorted((a, b) => {
      const gapOf = (row: GapRow) => sum(row.cells.map((cell) => cell.percent ?? -1));
      return unassignedLast(a, b) || gapOf(b) - gapOf(a) || a.name.localeCompare(b.name, 'th');
    });

/** One column of a chart. */
export interface CountColumn {
  name: string;
  /** For the tooltip and the table. */
  longName: string;
  count: number;
  /** In the darker tone. */
  isMarked: boolean;
}

/** Bins of equal width from 0 up, of which the last is open. */
function toHistogram(
  distribution: Volunteers['people'],
  { width, last, smallest, unit, marked }: Histogram,
): CountColumn[] {
  return Array.from({ length: last / width + 1 }, (_, i) => {
    const from = i * width;
    const to = from === last ? Infinity : from + width - 1;
    const shownFrom = Math.max(from, smallest);
    return {
      name: to === Infinity ? `${from}+` : `${shownFrom}–${to}`,
      longName: to === Infinity ? `${from} ${unit}ขึ้นไป` : `${shownFrom} ถึง ${to} ${unit}`,
      count: sum(
        distribution.filter(({ count }) => count >= from && count <= to).map((d) => d.volunteers),
      ),
      isMarked: from >= marked,
    };
  });
}

interface Histogram {
  width: number;
  /** Where the open bin starts. */
  last: number;
  /** A volunteer has at least this many. */
  smallest: number;
  unit: string;
  /** First number in the darker tone, which has to start a bin. */
  marked: number;
}

export const getPeopleHistogram = ({ people }: Volunteers) =>
  toHistogram(people, {
    width: 5,
    last: 50,
    smallest: 1,
    unit: 'คน',
    marked: VOLUNTEER_LOADS.people30.from,
  });

/** Someone whose people have no usable house number has 0 households. */
export const getHouseholdHistogram = ({ households }: Volunteers) =>
  toHistogram(households, {
    width: 3,
    last: 21,
    smallest: 0,
    unit: 'หลังคาเรือน',
    marked: VOLUNTEER_LOADS.households15.from,
  });

/** What a volunteer in the list of each load does, to follow `อสม. ที่`. */
export const LOAD_NAMES: Record<VolunteerLoad, string> = {
  people30: `ดูแลประชากรตั้งแต่ ${VOLUNTEER_LOADS.people30.from} คนขึ้นไป`,
  households15: `ดูแลตั้งแต่ ${VOLUNTEER_LOADS.households15.from} หลังคาเรือนขึ้นไป`,
  dependents1: `ดูแล${DEPENDENTS}`,
  dependents2: `ดูแล${DEPENDENTS}ตั้งแต่ ${VOLUNTEER_LOADS.dependents2.from} คนขึ้นไป`,
};

/** The most that half of the volunteers have. `null` for a few of them, or for less than one. */
export function getHalf(median: number | null, { total }: Volunteers): number | null {
  // At least half of the volunteers have no more than the whole number under the median
  const half = Math.floor(median ?? 0);
  return total >= SMALLEST_SHARE_BASE && half > 0 ? half : null;
}

const YOUNGEST_OLDER = 60;

export function getAgeColumns({ ageBands }: Volunteers): CountColumn[] {
  return ageBands.map(({ from, volunteers }, i) => {
    const next = ageBands[i + 1]?.from;
    const [name, longName] =
      next === undefined
        ? [`${from} ขึ้นไป`, `อายุ ${from} ปีขึ้นไป`]
        : from === 0
          ? [`ต่ำกว่า ${next}`, `อายุต่ำกว่า ${next} ปี`]
          : [`${from}–${next - 1}`, `อายุ ${from} ถึง ${next - 1} ปี`];
    return { name, longName, count: volunteers, isMarked: from >= YOUNGEST_OLDER };
  });
}

/** The volunteers of known age, and those of them aged 60 and over with their share. */
export function countOlderVolunteers({ total, unknownAge, ageBands }: Volunteers) {
  const known = total - unknownAge;
  const aged60 = sum(
    ageBands.filter((band) => band.from >= YOUNGEST_OLDER).map((band) => band.volunteers),
  );
  return { known, aged60, percent: getShare(aged60, known) };
}

/** What the columns cannot show. Blank when no volunteer is known to be that old. */
export function describePeopleOfOlder({ volunteers, people }: Doctors): string {
  if (countOlderVolunteers(volunteers).aged60 === 0) return '';
  const percent = getShare(volunteers.peopleOfAged60, people);
  return `อสม. ที่มีอายุ ${YOUNGEST_OLDER} ปีขึ้นไปดูแลประชากร ${formatCount(volunteers.peopleOfAged60)} คน${percent === null ? '' : ` หรือ${padStart(describeShare(percent))} ของทะเบียน`}`;
}

export interface UnitVolunteerAges {
  code: string;
  name: string;
  isUnassigned: boolean;
  knownAge: number;
  aged60: number;
  /** `null` when the ages of too few are known. */
  percent: number | null;
}

/** From the largest share aged 60 and over down, then units where too few ages are known. */
export const getUnitVolunteerAges = ({ units }: Volunteers): UnitVolunteerAges[] =>
  units
    .filter((unit) => unit.volunteers > 0)
    .map((unit) => ({
      code: unit.key,
      name: getUnitName(unit),
      isUnassigned: unit.isUnassigned ?? false,
      knownAge: unit.knownAge,
      aged60: unit.aged60,
      percent: getShare(unit.aged60, unit.knownAge),
    }))
    .toSorted(
      (a, b) =>
        unassignedLast(a, b) ||
        (b.percent ?? -1) - (a.percent ?? -1) ||
        a.name.localeCompare(b.name, 'th'),
    );

const MANY_PEOPLE = 500;
/** A name with fewer people may be another spelling of one that has more. */
const FEW_PEOPLE = 50;

type Staff = Doctors['doctor2'][number];

/** Without the group of people whose unit is not known. */
const getUnits = ({ units }: Staff) => units.filter((unit) => !unit.isUnassigned);

/** Doctor 3, of whom there are too few names for a chart, and who has no name at all. */
export function describeStaff({ doctor2, doctor3 }: Doctors): string {
  if (doctor2.length + doctor3.length === 0) return 'ทะเบียนไม่มีชื่อหมอคนที่ 2 และหมอคนที่ 3';
  const [first] = doctor3;
  if (!first) return 'ทะเบียนไม่มีชื่อหมอคนที่ 3';
  const units = getUnits(first).length;
  return [
    ...(doctor2.length === 0 ? ['ทะเบียนไม่มีชื่อหมอคนที่ 2 ส่วน'] : []),
    `หมอคนที่ 3 (รพ.) มี ${formatCount(doctor3.length)} ชื่อ `,
    doctor3.length > 1 ? 'โดยชื่อที่ดูแลประชากรมากที่สุดมี' : 'ซึ่งดูแลประชากร',
    ` ${formatCount(first.people)} คน`,
    units > 0 ? `ในหน่วยบริการ ${formatCount(units)} แห่ง` : '',
  ].join('');
}

/** Blank when nobody has that many. */
export function describeManyPeople({ doctor2 }: Doctors): string {
  const many = doctor2.filter((doctor) => doctor.people >= MANY_PEOPLE).length;
  return many === 0
    ? ''
    : `หมอคนที่ 2 จำนวน ${formatCount(many)} ชื่อดูแลประชากรตั้งแต่ ${MANY_PEOPLE} คนขึ้นไป`;
}

function describeStaffPlace(staff: Staff): string {
  const units = getUnits(staff);
  const names =
    units.length > 3
      ? `หน่วยบริการ ${formatCount(units.length)} แห่ง`
      : joinUnitNames(units.map(getUnitName));
  return `${names || NO_UNIT_NAME}${staff.villages > 0 ? ` ${formatCount(staff.villages)} หมู่บ้าน` : ''}`;
}

/** Doctor 2 by name, from the most people down, with where these people live. */
export const getStaffRows = ({ doctor2 }: Doctors) =>
  doctor2.map((staff) => ({
    code: staff.name,
    name: staff.name,
    count: staff.people,
    note: describeStaffPlace(staff),
  }));

/** Blank when every name has a fair number of people. */
export function describeFewPeople({ doctor2, doctor3 }: Doctors): string {
  const few = [
    { no: 2, staff: doctor2 },
    { no: 3, staff: doctor3 },
  ]
    .map(({ no, staff }) => ({ no, names: staff.filter((s) => s.people < FEW_PEOPLE).length }))
    .filter(({ names }) => names > 0)
    .map(({ no, names }) => `หมอคนที่ ${no} จำนวน ${formatCount(names)} ชื่อ`);
  if (few.length === 0) return '';
  return `${joinThaiList(few)}มีประชากรไม่ถึง ${FEW_PEOPLE} คน ซึ่งอาจเป็นชื่อเดียวกันที่สะกดต่างกันหรือเจ้าหน้าที่ที่ย้ายไปแล้ว จึงควรตรวจสอบกับหน่วยบริการ`;
}
