import {
  EARLIEST_BIRTH_YEAR,
  PERSONAL_DISEASE_FIELDS,
  PERSONAL_ELDERLY_GROUP_MAP,
  UNASSIGNED_HOSPCODE_FILTER,
} from '@shared/index';
import {
  DOCTOR_GAPS,
  queryRegistryAgeYear,
  SQL_HAS_HOUSEHOLD,
  SQL_USABLE_PHONE,
} from './personal-filters';
import { RegistryUnits, SQL_VILLAGE_NO, type RegistryUnit } from './personal-units';

export type DependencyGroup = 'social' | 'homebound' | 'bedridden';

const DEPENDENCY_GROUPS: Record<string, DependencyGroup | undefined> = {
  [PERSONAL_ELDERLY_GROUP_MAP['1']!]: 'social',
  [PERSONAL_ELDERLY_GROUP_MAP['2']!]: 'homebound',
  [PERSONAL_ELDERLY_GROUP_MAP['3']!]: 'bedridden',
};

const SQL_HAS_DISEASE = PERSONAL_DISEASE_FIELDS.filter((d) => d.name !== 'dise_no')
  .map((d) => `instr(pr.diseases_json, '${JSON.stringify(d.label)}') > 0`)
  .join(' OR ');

/** Columns in the order that `PersonTuple` reads them. */
const peopleSql = (withVolunteers: boolean) => `
  SELECT
    pr.tambon,
    ${SQL_VILLAGE_NO},
    pr.hospcode,
    trim(pr.address),
    ${SQL_HAS_HOUSEHOLD},
    CAST(pr.birth_year_be AS INTEGER),
    pr.sex,
    pr.elderly_group,
    pr.osk_status = 'เป็นสมาชิก',
    ${SQL_USABLE_PHONE},
    ${SQL_HAS_DISEASE},
    ${DOCTOR_GAPS.missing_doctor1},
    ${DOCTOR_GAPS.missing_doctor2},
    ${DOCTOR_GAPS.missing_doctor3},
    pr.detail_synced_at IS NOT NULL,
    ${withVolunteers ? 'pr.doctor1_name' : "''"}
  FROM personal_records pr
  WHERE pr.is_active = 1`;

type Flag = 0 | 1;
type PersonTuple = [
  tambon: string,
  villageNo: number,
  hospcode: string,
  houseNumber: string,
  hasHousehold: Flag,
  birthYear: number,
  sex: string,
  group: string,
  osk: Flag,
  phone: Flag,
  disease: Flag,
  noDoctor1: Flag,
  noDoctor2: Flag,
  noDoctor3: Flag,
  synced: Flag,
  volunteer: string,
];

export interface Household {
  members: RegistryPerson[];
}

export interface RegistryPerson {
  tambon: string;
  villageNo: number;
  hospcode: string;
  houseNumber: string;
  household: Household | null;
  unit: RegistryUnit | null;
  /** `null`: no birth year, or an impossible one. */
  age: number | null;
  sex: string;
  group: DependencyGroup | null;
  /** Homebound or bedridden. */
  dependent: boolean;
  osk: boolean;
  phone: boolean;
  disease: boolean;
  missingDoctors: [boolean, boolean, boolean];
  /** Name of doctor 1, when `loadRegistry` was asked for it. */
  volunteer: string;
}

export interface Registry {
  ageYear: number;
  units: RegistryUnits;
  /** The people that figures count: active, with details fetched (ADR-0013 §2.1). */
  people: RegistryPerson[];
  /** Made up of all active people, as in the household filters of the list. */
  households: Household[];
}

/** Reads the registry once, without a citizen's name, full address or national ID. */
export async function loadRegistry(
  db: D1Database,
  nowMs: number,
  { withVolunteers = false } = {},
): Promise<Registry> {
  const [ageYear, units, rows] = await Promise.all([
    queryRegistryAgeYear(db, nowMs),
    RegistryUnits.load(db),
    db.prepare(peopleSql(withVolunteers)).raw<PersonTuple>(),
  ]);

  const people: RegistryPerson[] = [];
  const households = new Map<string, Household>();
  for (const row of rows) {
    const [tambon, villageNo, hospcode, houseNumber, hasHousehold, birthYear, sex, group] = row;
    const [osk, phone, disease, noDoctor1, noDoctor2, noDoctor3, synced] = row.slice(8) as Flag[];

    let household: Household | null = null;
    if (hasHousehold) {
      const key = `${tambon}|${villageNo}|${houseNumber}`;
      household = households.get(key) ?? { members: [] };
      households.set(key, household);
    }
    const dependency = DEPENDENCY_GROUPS[group] ?? null;
    const person: RegistryPerson = {
      tambon,
      villageNo,
      hospcode,
      houseNumber,
      household,
      unit: units.resolve({ tambon, village_no: villageNo, hospcode }),
      age: ageInYear(ageYear, birthYear),
      sex,
      group: dependency,
      dependent: dependency === 'homebound' || dependency === 'bedridden',
      osk: osk === 1,
      phone: phone === 1,
      disease: disease === 1,
      missingDoctors: [noDoctor1 === 1, noDoctor2 === 1, noDoctor3 === 1],
      volunteer: row[15],
    };
    household?.members.push(person);
    if (synced) people.push(person);
  }
  return { ageYear, units, people, households: [...households.values()] };
}

/** `null` for a missing or impossible birth year (พ.ศ.). */
export const ageInYear = (ageYear: number, birthYear: number) =>
  birthYear >= EARLIEST_BIRTH_YEAR && birthYear <= ageYear ? ageYear - birthYear : null;

export const isAged = (person: RegistryPerson, from: number, to = Number.POSITIVE_INFINITY) =>
  person.age !== null && person.age >= from && person.age <= to;

/** Nobody of these ages lives there. Not known, so false, while the age of a member is missing. */
export const hasNobodyAged = ({ members }: Household, from: number, to: number) =>
  members.every((m) => m.age !== null && !isAged(m, from, to));

export interface UnitGroup {
  key: string;
  label: string;
  isUnassigned?: true;
}

export const groupOfUnit = (unit: RegistryUnit | null): UnitGroup =>
  unit
    ? { key: unit.key, label: unit.name }
    : {
        key: UNASSIGNED_HOSPCODE_FILTER,
        label: 'ยังระบุหน่วยบริการไม่ได้',
        isUnassigned: true,
      };

/** Largest group first; people without a unit or tambon always come last. */
export const compareGroups = (
  a: { key: string; isUnassigned?: boolean },
  b: { key: string; isUnassigned?: boolean },
  sizeA: number,
  sizeB: number,
) =>
  Number(a.isUnassigned ?? false) - Number(b.isUnassigned ?? false) ||
  sizeB - sizeA ||
  a.key.localeCompare(b.key);

/** One row per service unit, also for a unit whose villages have nobody in the registry. */
export class UnitTable<T extends { people: number }> {
  private readonly rows = new Map<string, UnitGroup & T>();
  private readonly empty: () => T;

  constructor(units: RegistryUnits, empty: () => T) {
    this.empty = empty;
    for (const village of units.villages) this.of(village.unit);
  }

  of(unit: RegistryUnit | null): UnitGroup & T {
    const group = groupOfUnit(unit);
    const row = this.rows.get(group.key) ?? { ...group, ...this.empty() };
    this.rows.set(group.key, row);
    return row;
  }

  list(): (UnitGroup & T)[] {
    return [...this.rows.values()].sort((a, b) => compareGroups(a, b, a.people, b.people));
  }
}
