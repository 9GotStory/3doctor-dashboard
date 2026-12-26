import { VOLUNTEER_LOADS, type VolunteerLoad } from '@shared/index';
import { describeShare, formatCount, joinThaiList, padStart } from '@/features/overview/format';
import type { PersonalDoctorsResponse } from '@/types/api';
import {
  COUNTED,
  DEPENDENTS,
  getUnitName,
  joinUnitNames,
  SMALLEST_SHARE_BASE,
  sum,
  type ListFilters,
} from './vulnerable';

type Doctors = PersonalDoctorsResponse;
type Volunteers = Doctors['volunteers'];
type Unit = Doctors['units'][number];

const unassignedLast = (a: { isUnassigned: boolean }, b: { isUnassigned: boolean }) =>
  Number(a.isUnassigned) - Number(b.isUnassigned);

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

export function describeDoctors(data: Doctors): string {
  const { people } = data;
  const { complete } = countDoctorGaps(data);
  if (complete === people) {
    return `ประชากรในทะเบียน ${formatCount(people)} คนมีหมอครบ 3 คน${people > 1 ? 'ทุกคน' : ''}`;
  }
  const missingOf = ({ missing }: Doctor) => sum(data.units.map((unit) => unit[missing]));
  const gaps = DOCTORS.filter((doctor) => missingOf(doctor) > 0);
  const hasShare = people >= SMALLEST_SHARE_BASE;
  const parts = [
    complete === 0
      ? `ประชากรในทะเบียน${people > 1 ? 'ทั้ง' : ''} ${formatCount(people)} คนยังมีหมอไม่ครบ 3 คน`
      : `ประชากรในทะเบียน ${formatCount(complete)} คน${hasShare ? ` หรือ${padStart(describeShare((complete / people) * 100))}` : ''} มีหมอครบ 3 คน`,
    joinThaiList(
      gaps.map((doctor) => `ผู้ที่ยังไม่มีหมอคนที่ ${doctor.no} มี ${formatCount(missingOf(doctor))} คน`),
    ),
  ];
  const concentrated = gaps
    .filter(
      (doctor) =>
        missingOf(doctor) >= SMALLEST_SHARE_BASE &&
        (missingOf(doctor) / people) * 100 >= NOTABLE_GAP,
    )
    .map((doctor) => ({ no: doctor.no, ...findGapUnits(data, doctor) }))
    .filter((gap) => gap.isConcentrated);
  if (concentrated.length > 0) {
    const where = concentrated.map(
      ({ no, units, share, name }) =>
        `ผู้ที่ยังไม่มีหมอคนที่ ${no} ${share === 1 ? 'ทั้งหมด' : `${describeShare(share * 100)} `}อยู่ใน${name ? ` ${name} เพียงแห่งเดียว` : `หน่วยบริการ ${formatCount(units)} แห่ง`}`,
    );
    parts.push(
      `ช่องว่างนี้กระจุกอยู่ในบางหน่วยบริการ กล่าวคือ ${joinThaiList(where)}`,
      'จึงควรแก้ไขการบันทึกในระบบ 3 หมอของหน่วยบริการนั้นทั้งหน่วย มากกว่าตามแก้ทีละคน',
    );
  }
  return parts.join(' ');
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
        percent:
          unit.people < SMALLEST_SHARE_BASE ? null : (unit[doctor.missing] / unit.people) * 100,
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

export function describeLoads(volunteers: Volunteers): string {
  const { total, medianPeople, medianHouseholds, withLoad } = volunteers;
  if (total === 0) {
    return 'ทะเบียนไม่มีชื่อหมอคนที่ 1 จึงยังบอกไม่ได้ว่า อสม. แต่ละคนดูแลประชากรกี่คน';
  }
  const parts = [`ทะเบียนมี อสม. ที่เป็นหมอคนที่ 1 จำนวน ${formatCount(total)} คน`];
  // At least half of the volunteers have no more than the whole number under the median
  const [people, households] = [Math.floor(medianPeople ?? 0), Math.floor(medianHouseholds ?? 0)];
  if (total >= SMALLEST_SHARE_BASE && people > 0) {
    parts.push(
      `อย่างน้อยครึ่งหนึ่งดูแลประชากรไม่เกิน ${formatCount(people)} คน${households > 0 ? ` และอย่างน้อยครึ่งหนึ่งดูแลไม่เกิน ${formatCount(households)} หลังคาเรือน` : ''}`,
    );
  }
  const loads = (['people30', 'households15', 'dependents2'] as const)
    .filter((load) => withLoad[load] > 0)
    .map((load) => `อสม. ${formatCount(withLoad[load])} คน${LOAD_NAMES[load]}`);
  if (loads.length > 0) parts.push(joinThaiList(loads));
  return parts.join(' ');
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

const countFrom = ({ ageBands }: Volunteers, from: number) =>
  sum(ageBands.filter((band) => band.from >= from).map((band) => band.volunteers));

export function describeVolunteerAges({ volunteers, people }: Doctors): string {
  const { total, unknownAge, peopleOfAged60 } = volunteers;
  const known = total - unknownAge;
  if (known === 0) {
    return 'ยังจับคู่ชื่อ อสม. กับประชากรในทะเบียนได้ไม่แน่ชัด จึงยังไม่ทราบอายุของ อสม.';
  }
  const share = (part: number, all: number) =>
    all >= SMALLEST_SHARE_BASE ? ` หรือ${padStart(describeShare((part / all) * 100))}` : '';
  const [aged60, aged70, under40] = [
    countFrom(volunteers, 60),
    countFrom(volunteers, 70),
    known - countFrom(volunteers, 40),
  ];
  const parts = [
    unknownAge === 0
      ? `อสม. ${formatCount(total)} คนมีชื่ออยู่ในกลุ่มประชากรของทะเบียนด้วย จึงทราบอายุครบ${total > 1 ? 'ทุกคน' : ''}`
      : `อสม. ${formatCount(known)} คนจาก ${formatCount(total)} คนมีชื่ออยู่ในกลุ่มประชากรของทะเบียนด้วย จึงทราบอายุ`,
  ];
  if (aged60 === 0) parts.push('ในจำนวนนี้ไม่มีผู้ที่มีอายุ 60 ปีขึ้นไป');
  else {
    parts.push(
      `ในจำนวนนี้ ${formatCount(aged60)} คน${share(aged60, known)} มีอายุ 60 ปีขึ้นไป${aged70 > 0 ? ` และ ${formatCount(aged70)} คนมีอายุ 70 ปีขึ้นไป` : ''}`,
      `อสม. ที่มีอายุ 60 ปีขึ้นไปดูแลประชากรรวม ${formatCount(peopleOfAged60)} คน${share(peopleOfAged60, people)}${people >= SMALLEST_SHARE_BASE ? ' ของทะเบียน' : ''}`,
    );
  }
  if (under40 > 0) parts.push(`ส่วน อสม. ที่มีอายุต่ำกว่า 40 ปีมี ${formatCount(under40)} คน`);
  return parts.join(' ');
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
      percent: unit.knownAge < SMALLEST_SHARE_BASE ? null : (unit.aged60 / unit.knownAge) * 100,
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

const countPeople = (staff: Staff) => {
  const units = getUnits(staff).length;
  return `${formatCount(staff.people)} คน${units > 0 ? `ในหน่วยบริการ ${formatCount(units)} แห่ง` : ''}`;
};

export function describeStaff({ doctor2, doctor3 }: Doctors): string {
  if (doctor2.length + doctor3.length === 0) return 'ทะเบียนไม่มีชื่อหมอคนที่ 2 และหมอคนที่ 3';
  const [first2, first3] = [doctor2[0], doctor3[0]];
  const parts: string[] = [];
  if (!first2) parts.push('ทะเบียนไม่มีชื่อหมอคนที่ 2');
  else if (doctor2.length === 1) {
    parts.push(`ทะเบียนมีชื่อหมอคนที่ 2 เพียงชื่อเดียว ซึ่งดูแลประชากร ${formatCount(first2.people)} คน`);
  } else {
    const many = doctor2.filter((doctor) => doctor.people >= MANY_PEOPLE).length;
    parts.push(
      `ทะเบียนมีชื่อหมอคนที่ 2 จำนวน ${formatCount(doctor2.length)} ชื่อ`,
      `${many > 0 ? `ในจำนวนนี้ ${formatCount(many)} ชื่อดูแลประชากรตั้งแต่ ${MANY_PEOPLE} คนขึ้นไป และ` : ''}ชื่อที่ดูแลประชากรมากที่สุดมี ${formatCount(first2.people)} คน`,
    );
  }
  if (!first3) parts.push('ส่วนหมอคนที่ 3 ยังไม่มีชื่อในทะเบียน');
  else {
    const where = countPeople(first3);
    parts.push(
      doctor3.length === 1
        ? `ส่วนหมอคนที่ 3 มีเพียงชื่อเดียว ซึ่งดูแลประชากร ${where}`
        : `ส่วนหมอคนที่ 3 มี ${formatCount(doctor3.length)} ชื่อ โดยชื่อที่ดูแลประชากรมากที่สุดมี ${where}`,
    );
  }
  return parts.join(' ');
}

function describeStaffPlace(staff: Staff): string {
  const units = getUnits(staff);
  const names =
    units.length > 3
      ? `หน่วยบริการ ${formatCount(units.length)} แห่ง`
      : joinUnitNames(units.map(getUnitName));
  return `${names || 'ยังระบุหน่วยบริการไม่ได้'}${staff.villages > 0 ? ` ${formatCount(staff.villages)} หมู่บ้าน` : ''}`;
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
