import {
  FEW_OSK_HOME_SHARE,
  type PersonalVulnerableResponse,
  type RegistryGroupCounts,
} from '@shared/index';
import {
  compareGroups,
  hasNobodyAged,
  isAged,
  loadRegistry,
  UnitTable,
  type Household,
  type RegistryPerson,
} from './personal-people';

const emptyCounts = (): RegistryGroupCounts => ({
  people: 0,
  aged60: 0,
  aged80: 0,
  aged80Alone: 0,
  homebound: 0,
  bedridden: 0,
  aged60Dependents: 0,
  oskMembers: 0,
  missingDoctor1: 0,
  missingDoctor2: 0,
  missingDoctor3: 0,
  dependentsWithDoctor1: 0,
  dependentsWithoutThreeDoctors: 0,
  dependentsAlone: 0,
  dependentsWithOthers: 0,
  dependentsWithDisease: 0,
  dependentsWithPhone: 0,
  dependentsInHomesWithoutOsk: 0,
  homes: 0,
  homesWithOsk: 0,
  dependentHomes: 0,
  dependentHomesWithoutOsk: 0,
  dependentHomesWithoutAdult: 0,
  dependentHomesWithSeveral: 0,
});

const hasOsk = (home: Household) => home.members.some((m) => m.osk);

function countPerson(person: RegistryPerson): Partial<RegistryGroupCounts> {
  const { household, dependent, group, missingDoctors } = person;
  const alone = household?.members.length === 1;
  const aged80 = isAged(person, 80);
  const [no1, no2, no3] = missingDoctors;
  return {
    people: 1,
    aged60: Number(isAged(person, 60)),
    aged80: Number(aged80),
    aged80Alone: Number(aged80 && alone),
    homebound: Number(group === 'homebound'),
    bedridden: Number(group === 'bedridden'),
    aged60Dependents: Number(dependent && isAged(person, 60)),
    oskMembers: Number(person.osk),
    missingDoctor1: Number(no1),
    missingDoctor2: Number(no2),
    missingDoctor3: Number(no3),
    ...(dependent && {
      dependentsWithDoctor1: Number(!no1),
      dependentsWithoutThreeDoctors: Number(no1 || no2 || no3),
      dependentsAlone: Number(alone),
      dependentsWithOthers: Number(household !== null && !alone),
      dependentsWithDisease: Number(person.disease),
      dependentsWithPhone: Number(person.phone),
      dependentsInHomesWithoutOsk: Number(household !== null && !hasOsk(household)),
    }),
  };
}

function countHome(home: Household): Partial<RegistryGroupCounts> {
  const osk = hasOsk(home);
  const dependents = home.members.filter((m) => m.counted && m.dependent).length;
  return {
    homes: 1,
    homesWithOsk: Number(osk),
    ...(dependents > 0 && {
      dependentHomes: 1,
      dependentHomesWithoutOsk: Number(!osk),
      dependentHomesWithoutAdult: Number(hasNobodyAged(home, 15, 59)),
      dependentHomesWithSeveral: Number(dependents > 1),
    }),
  };
}

const COUNT_KEYS = Object.keys(emptyCounts()) as (keyof RegistryGroupCounts)[];

function add(sum: RegistryGroupCounts, counts: Partial<RegistryGroupCounts>) {
  for (const key of COUNT_KEYS) sum[key] += counts[key] ?? 0;
}

type Place = Pick<RegistryPerson, 'unit' | 'tambon' | 'villageNo'>;
type VillageRow = PersonalVulnerableResponse['villages'][number];
type TambonRow = PersonalVulnerableResponse['tambons'][number];

const byArea = (a: VillageRow, b: VillageRow) =>
  a.tambon.localeCompare(b.tambon, 'th') || a.villageNo - b.villageNo;

/** Figures of the กลุ่มเปราะบาง tab: `GET /api/personal/vulnerable` (ADR-0021). */
export async function queryPersonalVulnerable(
  db: D1Database,
  nowMs: number,
): Promise<PersonalVulnerableResponse> {
  const { ageYear, units, people, households } = await loadRegistry(db, nowMs);

  const district = emptyCounts();
  const unitTable = new UnitTable(units, emptyCounts);
  const tambons = new Map<string, TambonRow>();
  const villages = new Map<string, VillageRow>();
  const villageOf = (tambon: string, villageNo: number, villageName = '', unitKey = '') => {
    const key = `${tambon}|${villageNo}`;
    const row = villages.get(key) ?? {
      tambon,
      villageNo,
      villageName,
      unitKey,
      ...emptyCounts(),
    };
    villages.set(key, row);
    return row;
  };
  const tambonOf = (tambon: string) => {
    const row = tambons.get(tambon) ?? {
      key: tambon,
      label: tambon || 'ไม่ระบุตำบล',
      ...(tambon === '' && { isUnassigned: true }),
      ...emptyCounts(),
    };
    tambons.set(tambon, row);
    return row;
  };
  for (const v of units.villages) villageOf(v.tambon, v.village_no, v.name_th, v.unit?.key);

  // First by unit and village, which are few, and from there to every sum
  const places = new Map<string, { at: Place; counts: RegistryGroupCounts }>();
  const count = (at: Place, counts: Partial<RegistryGroupCounts>) => {
    const key = `${at.unit?.key ?? ''}|${at.tambon}|${at.villageNo}`;
    const place = places.get(key) ?? { at, counts: emptyCounts() };
    places.set(key, place);
    add(place.counts, counts);
  };
  for (const person of people) count(person, countPerson(person));
  for (const home of households) count(home, countHome(home));
  for (const { at, counts } of places.values()) {
    add(district, counts);
    add(unitTable.of(at.unit), counts);
    add(tambonOf(at.tambon), counts);
    add(villageOf(at.tambon, at.villageNo), counts);
  }

  const aged60Living = { alone: 0, onlyAged60: 0, withOthers: 0, unknown: 0 };
  for (const person of people) {
    if (!isAged(person, 60)) continue;
    const { household } = person;
    if (household === null) aged60Living.unknown += 1;
    else if (household.members.length === 1) aged60Living.alone += 1;
    else if (household.members.every((m) => isAged(m, 60))) aged60Living.onlyAged60 += 1;
    else aged60Living.withOthers += 1;
  }

  const unitRows = unitTable.list((u) => u.people);
  return {
    ageYear,
    district,
    units: unitRows,
    tambons: [...tambons.values()].sort((a, b) => compareGroups(a, b, a.people, b.people)),
    villages: [...villages.values()].sort(byArea),
    unitsWithFewOsk: unitRows.filter(
      (u) => !u.isUnassigned && u.homes > 0 && u.homesWithOsk / u.homes < FEW_OSK_HOME_SHARE,
    ).length,
    aged60Living,
    aged60HomesWithChildrenOnly: households.filter(
      (home) =>
        home.members.some((m) => m.counted && isAged(m, 60)) &&
        home.members.some((m) => isAged(m, 0, 14)) &&
        hasNobodyAged(home, 15, 59),
    ).length,
  };
}
