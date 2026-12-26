import {
  UNASSIGNED_HOSPCODE_FILTER,
  VOLUNTEER_AGE_BANDS,
  VOLUNTEER_LOADS,
  type PersonalDoctorsResponse,
  type PersonalVolunteersResponse,
  type VolunteerLoad,
} from '@shared/index';
import { paginate } from '../lib/paginate';
import { compactName, computeVolunteerKey } from './personal-filters';
import {
  ageInYear,
  groupOfUnit,
  isAged,
  loadRegistry,
  UnitTable,
  type Household,
  type Registry,
  type RegistryPerson,
  type UnitGroup,
} from './personal-people';
import { SQL_VILLAGE_NO, type RegistryUnit, type RegistryUnits } from './personal-units';

/** An อสม.: a doctor-1 name within a tambon (ADR-0021 decision 8). */
interface Volunteer {
  name: string;
  tambon: string;
  /** Where most of their people belong. */
  unit: RegistryUnit | null;
  villages: { villageNo: number; villageName: string; people: number }[];
  people: number;
  households: number;
  aged60: number;
  dependents: number;
  livingAlone: number;
  age: number | null;
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

const nameKey = (tambon: string, name: string) => `${tambon}|${compactName(name)}`;

/** Ages of the people in the registry who have the name of an อสม. of their own tambon. */
async function queryVolunteerAges(db: D1Database, ageYear: number) {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT
         pr.tambon,
         replace(pr.prefix || pr.first_name || pr.last_name, ' ', '') AS name,
         CAST(pr.birth_year_be AS INTEGER) AS birth_year
       FROM personal_records pr
       WHERE pr.is_active = 1
         AND (pr.tambon, replace(pr.prefix || pr.first_name || pr.last_name, ' ', '')) IN (
           SELECT tambon, replace(doctor1_name, ' ', '')
           FROM personal_records
           WHERE is_active = 1 AND trim(doctor1_name) != ''
         )`,
    )
    .all<{ tambon: string; name: string; birth_year: number }>();

  const ages = new Map<string, Set<number | null>>();
  for (const { tambon, name, birth_year } of results) {
    const key = nameKey(tambon, name);
    ages.set(key, (ages.get(key) ?? new Set()).add(ageInYear(ageYear, birth_year)));
  }
  /** Known only when everybody of that name has one and the same age. */
  return (tambon: string, name: string): number | null => {
    const candidates = [...(ages.get(nameKey(tambon, name)) ?? [])];
    return candidates.length === 1 ? candidates[0]! : null;
  };
}

/** On a tie the lowest หมู่ comes first. */
const largestVillageFirst = (tally: Map<number, number>) =>
  [...tally].sort(([a, x], [b, y]) => y - x || a - b);

/** On a tie a unit comes before "no unit", and then the lowest code. */
const largestUnitFirst = (tally: Map<RegistryUnit | null, number>) =>
  [...tally].sort(
    ([a, x], [b, y]) =>
      y - x ||
      Number(a === null) - Number(b === null) ||
      (a?.key ?? '').localeCompare(b?.key ?? ''),
  );

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(keyOf(item));
    if (group) group.push(item);
    else groups.set(keyOf(item), [item]);
  }
  return groups;
}

const tallyBy = <T, K>(items: readonly T[], keyOf: (item: T) => K) => {
  const tally = new Map<K, number>();
  for (const item of items) tally.set(keyOf(item), (tally.get(keyOf(item)) ?? 0) + 1);
  return tally;
};

function toVolunteer(
  people: readonly RegistryPerson[],
  units: RegistryUnits,
  ageOf: (tambon: string, name: string) => number | null,
): Volunteer {
  const { tambon, volunteer } = people[0]!;
  const [mainUnit] = largestUnitFirst(tallyBy(people, (p) => p.unit))[0]!;
  return {
    name: cleanName(volunteer),
    tambon,
    unit: mainUnit,
    villages: largestVillageFirst(tallyBy(people, (p) => p.villageNo)).map(
      ([villageNo, count]) => ({
        villageNo,
        villageName: units.villageOf(tambon, villageNo)?.name_th ?? '',
        people: count,
      }),
    ),
    people: people.length,
    households: new Set(people.map((p) => p.household).filter((h): h is Household => h !== null))
      .size,
    aged60: people.filter((p) => isAged(p, 60)).length,
    dependents: people.filter((p) => p.dependent).length,
    livingAlone: people.filter((p) => p.household?.members.length === 1).length,
    age: ageOf(tambon, volunteer),
  };
}

async function loadVolunteers(
  db: D1Database,
  nowMs: number,
): Promise<{ registry: Registry; volunteers: Volunteer[] }> {
  const registry = await loadRegistry(db, nowMs, { withVolunteers: true });
  const ageOf = await queryVolunteerAges(db, registry.ageYear);

  const peopleOf = groupBy(
    registry.people.filter((p) => !p.missingDoctors[0]),
    (p) => nameKey(p.tambon, p.volunteer),
  );
  const volunteers = [...peopleOf.values()]
    .map((people) => toVolunteer(people, registry.units, ageOf))
    .sort(
      (a, b) =>
        b.people - a.people ||
        a.name.localeCompare(b.name, 'th') ||
        a.tambon.localeCompare(b.tambon, 'th'),
    );
  return { registry, volunteers };
}

/** Middle value, or the mean of the two in the middle. */
function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.ceil(middle) - 1]! + sorted[Math.floor(middle)]!) / 2;
}

const hasLoad = (volunteer: Volunteer, load: VolunteerLoad) => {
  const { field, from } = VOLUNTEER_LOADS[load];
  return volunteer[field] >= from;
};

const distribution = (values: readonly number[]) =>
  [...tallyBy(values, (v) => v)]
    .map(([count, volunteers]) => ({ count, volunteers }))
    .sort((a, b) => a.count - b.count);

function summariseVolunteers(
  volunteers: readonly Volunteer[],
  units: RegistryUnits,
): PersonalDoctorsResponse['volunteers'] {
  const ageBands = VOLUNTEER_AGE_BANDS.map((from) => ({ from: Number(from), volunteers: 0 }));
  const unitTable = new UnitTable(units, () => ({
    volunteers: 0,
    knownAge: 0,
    aged60: 0,
    aged70: 0,
  }));
  let peopleOfAged60 = 0;
  for (const { age, unit, people } of volunteers) {
    const row = unitTable.of(unit);
    row.volunteers += 1;
    if (age === null) continue;
    row.knownAge += 1;
    ageBands.findLast((band) => age >= band.from)!.volunteers += 1;
    if (age >= 60) {
      row.aged60 += 1;
      peopleOfAged60 += people;
    }
    if (age >= 70) row.aged70 += 1;
  }

  const people = volunteers.map((v) => v.people);
  const households = volunteers.map((v) => v.households);
  const countLoad = (load: VolunteerLoad) => volunteers.filter((v) => hasLoad(v, load)).length;
  return {
    total: volunteers.length,
    people: distribution(people),
    households: distribution(households),
    medianPeople: median(people),
    medianHouseholds: median(households),
    withLoad: {
      people30: countLoad('people30'),
      households15: countLoad('households15'),
      dependents1: countLoad('dependents1'),
      dependents2: countLoad('dependents2'),
    },
    unknownAge: volunteers.filter((v) => v.age === null).length,
    ageBands,
    peopleOfAged60,
    units: unitTable.list((u) => u.volunteers),
  };
}

/** Doctor 2 or 3 by name, whatever the spacing, with the places their people live in. */
async function queryDoctors(
  db: D1Database,
  units: RegistryUnits,
  column: 'doctor2_name' | 'doctor3_name',
): Promise<PersonalDoctorsResponse['doctor2']> {
  const { results } = await db
    .prepare(
      `SELECT pr.${column} AS name, pr.tambon, ${SQL_VILLAGE_NO} AS village_no, pr.hospcode,
              COUNT(*) AS people
       FROM personal_records pr
       WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL AND trim(pr.${column}) != ''
       GROUP BY 1, 2, 3, 4`,
    )
    .all<{ name: string; tambon: string; village_no: number; hospcode: string; people: number }>();

  return [...groupBy(results, (row) => compactName(row.name)).values()]
    .map((places) => {
      const unitGroups = new Map<string, UnitGroup>();
      for (const place of places) {
        const group = groupOfUnit(units.resolve(place));
        unitGroups.set(group.key, group);
      }
      return {
        name: cleanName(places[0]!.name),
        people: places.reduce((sum, place) => sum + place.people, 0),
        units: [...unitGroups.values()].sort((a, b) => a.key.localeCompare(b.key)),
        villages: new Set(
          places.filter((p) => p.village_no > 0).map((p) => `${p.tambon}|${p.village_no}`),
        ).size,
      };
    })
    .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name, 'th'));
}

/** Figures of the 3 หมอและ อสม. tab: `GET /api/personal/doctors` (ADR-0021). */
export async function queryPersonalDoctors(
  db: D1Database,
  nowMs: number,
): Promise<PersonalDoctorsResponse> {
  const { registry, volunteers } = await loadVolunteers(db, nowMs);
  const { ageYear, units, people } = registry;

  const combinations = [true, false].flatMap((doctor1) =>
    [true, false].flatMap((doctor2) =>
      [true, false].map((doctor3) => ({ doctor1, doctor2, doctor3, people: 0 })),
    ),
  );
  const unitTable = new UnitTable(units, () => ({
    people: 0,
    missingDoctor1: 0,
    missingDoctor2: 0,
    missingDoctor3: 0,
  }));
  for (const { unit, missingDoctors } of people) {
    const [no1, no2, no3] = missingDoctors;
    combinations[Number(no1) * 4 + Number(no2) * 2 + Number(no3)]!.people += 1;
    const row = unitTable.of(unit);
    row.people += 1;
    row.missingDoctor1 += Number(no1);
    row.missingDoctor2 += Number(no2);
    row.missingDoctor3 += Number(no3);
  }

  return {
    ageYear,
    people: people.length,
    combinations,
    units: unitTable.list((u) => u.people),
    doctor2: await queryDoctors(db, units, 'doctor2_name'),
    doctor3: await queryDoctors(db, units, 'doctor3_name'),
    volunteers: summariseVolunteers(volunteers, units),
  };
}

export interface VolunteerListFilters {
  page: number;
  /** Key of the unit of the อสม., or `__UNASSIGNED__`. A code that no unit has finds nobody. */
  hospcode?: string;
  load: VolunteerLoad | null;
}

/** A page of อสม. by number of people: `GET /api/personal/volunteers`. */
export async function queryPersonalVolunteers(
  db: D1Database,
  nowMs: number,
  { page, hospcode, load }: VolunteerListFilters,
  hmacKey: CryptoKey,
): Promise<PersonalVolunteersResponse> {
  const { registry, volunteers } = await loadVolunteers(db, nowMs);

  let matching = volunteers;
  if (hospcode === UNASSIGNED_HOSPCODE_FILTER) {
    matching = matching.filter((v) => v.unit === null);
  } else if (hospcode) {
    const unit = registry.units.find(hospcode);
    matching = matching.filter((v) => unit !== null && v.unit === unit);
  }
  if (load) matching = matching.filter((v) => hasLoad(v, load));

  const { items, ...position } = paginate(matching, page);
  return {
    ...position,
    records: await Promise.all(
      items.map(async ({ unit, ...volunteer }) => ({
        key: await computeVolunteerKey(volunteer.tambon, volunteer.name, hmacKey),
        ...volunteer,
        unitKey: unit?.key ?? '',
        unitLabel: groupOfUnit(unit).label,
      })),
    ),
  };
}
