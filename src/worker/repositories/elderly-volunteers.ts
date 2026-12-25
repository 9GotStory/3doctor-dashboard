import {
  getScreenerState,
  getUniformResult,
  maskName,
  type ElderlyScreenersResponse,
  type ElderlyVolunteersResponse,
  type UniformResult,
} from '@shared/index';
import { paginate } from '../lib/paginate';
import { computeScreenerHash, normalizeScreenerName } from './dashboard';
import {
  compareUnitCodes,
  getPriorities,
  isAtRisk,
  loadElderlyPeople,
  villageKey,
  type ElderlyFilter,
  type ElderlyPeople,
  type ListedPerson,
  type MatchedPerson,
} from './elderly-people';

export interface Coverage {
  screened: number;
  waiting: number;
}

export interface Volunteer extends Coverage {
  unitCode: string;
  name: string;
  /** Of `screened`: with a known result group. */
  withResult: number;
  /** Of `withResult`: at risk in at least one dimension. */
  atRisk: number;
  priority: number;
  villages: Map<string, { tambon: string; villageNo: number; people: number }>;
}

interface NameOptions {
  screenerHmacKey: CryptoKey;
  maskNames: boolean;
}

export const emptyCoverage = (): Coverage => ({ screened: 0, waiting: 0 });

export function add(coverage: Coverage, person: ListedPerson): void {
  if (person.isScreened) coverage.screened += 1;
  else coverage.waiting += 1;
}

/** Volunteers who are named with a unit, and the people they have screened or still wait for. */
export function collectVolunteers(
  people: readonly MatchedPerson[],
  budgetYear: string,
): Volunteer[] {
  const volunteers = new Map<string, Volunteer>();
  // People who wait come first, so a volunteer keeps the spelling that the work sheets use
  for (const person of [...people].sort((a, b) => Number(a.isScreened) - Number(b.isScreened))) {
    const key = person.volunteerKey;
    if (key === null) continue;
    const volunteer = volunteers.get(key) ?? {
      ...emptyCoverage(),
      unitCode: person.unitCode,
      name: normalizeScreenerName(person.volunteer),
      withResult: 0,
      atRisk: 0,
      priority: 0,
      villages: new Map(),
    };
    volunteers.set(key, volunteer);
    add(volunteer, person);
    if (person.resultGroup) volunteer.withResult += 1;
    if (isAtRisk(person)) volunteer.atRisk += 1;
    if (getPriorities(person, budgetYear).isPriority) volunteer.priority += 1;
    if (person.villageNo !== null) {
      const { tambon, villageNo } = person;
      const place = villageKey(tambon, villageNo);
      const before = volunteer.villages.get(place)?.people ?? 0;
      volunteer.villages.set(place, { tambon, villageNo, people: before + 1 });
    }
  }
  return [...volunteers.values()];
}

/** What both lists of volunteers say about one, with the village where most of their people live. */
async function describeVolunteer(
  { unitCode, name, villages }: Volunteer,
  people: ElderlyPeople,
  { screenerHmacKey, maskNames }: NameOptions,
) {
  const [main] = [...villages.values()].sort(
    (a, b) => b.people - a.people || a.villageNo - b.villageNo,
  );
  return {
    screenerHash: await computeScreenerHash(unitCode, name, screenerHmacKey),
    name: maskNames ? maskName(name) : name,
    unitCode,
    unitName: people.unitNameOf(unitCode),
    village: main
      ? {
          tambon: main.tambon,
          villageNo: main.villageNo,
          villageName: people.villageNameOf(main.tambon, main.villageNo),
        }
      : null,
  };
}

/** The people waiting who belong to no volunteer of the list, by the name and unit of their row. */
async function collectWithoutVolunteer(
  people: ElderlyPeople,
  budgetYear: string,
  { screenerHmacKey, maskNames }: NameOptions,
): Promise<ElderlyVolunteersResponse['withoutVolunteer']> {
  const sheets = new Map<
    string,
    { unitCode: string; name: string; waiting: number; priority: number }
  >();
  for (const person of people.now) {
    if (person.isScreened || person.volunteerKey !== null) continue;
    const { unitCode } = person;
    const name = normalizeScreenerName(person.volunteer);
    const key = `${unitCode}|${name}`;
    const sheet = sheets.get(key) ?? { unitCode, name, waiting: 0, priority: 0 };
    sheets.set(key, sheet);
    sheet.waiting += 1;
    if (getPriorities(person, budgetYear).isPriority) sheet.priority += 1;
  }
  return Promise.all(
    [...sheets.values()]
      .sort((a, b) => b.waiting - a.waiting || compareUnitCodes(a.unitCode, b.unitCode))
      .map(async ({ name, ...sheet }) => ({
        ...sheet,
        screenerHash: await computeScreenerHash(sheet.unitCode, name, screenerHmacKey),
        name: maskNames ? maskName(name) : name,
        unitName: people.unitNameOf(sheet.unitCode),
      })),
  );
}

/** Volunteers with the people they have screened and still wait for, most urgent first (#102). */
export async function queryElderlyVolunteers(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ElderlyFilter & NameOptions,
): Promise<ElderlyVolunteersResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, options);
  if (!people) {
    return {
      budgetYear,
      updatedAt: '-',
      volunteers: [],
      withoutVolunteer: [],
      registryStatus: null,
    };
  }

  const volunteers = collectVolunteers(people.now, budgetYear).sort(
    (a, b) =>
      b.priority - a.priority || b.waiting - a.waiting || a.name.localeCompare(b.name, 'th'),
  );
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    volunteers: await Promise.all(
      volunteers.map(async (volunteer) => ({
        ...(await describeVolunteer(volunteer, people, options)),
        screened: volunteer.screened,
        waiting: volunteer.waiting,
        priority: volunteer.priority,
        state: getScreenerState(volunteer.screened, volunteer.waiting),
      })),
    ),
    withoutVolunteer: await collectWithoutVolunteer(people, budgetYear, options),
    registryStatus: people.registryStatus,
  };
}

/** Volunteers who recorded the same result for everyone they screened, most people first (#103). */
export async function queryElderlyScreeners(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ElderlyFilter & NameOptions & { result: UniformResult | null; page: number },
): Promise<ElderlyScreenersResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, options);
  if (!people) return { budgetYear, updatedAt: '-', records: [], total: 0, page: 1, pages: 0 };

  const uniform = collectVolunteers(people.now, budgetYear)
    .flatMap((volunteer) => {
      const result = getUniformResult(volunteer.atRisk, volunteer.withResult);
      if (result === null || (options.result && result !== options.result)) return [];
      return [{ volunteer, result }];
    })
    .sort(
      (a, b) =>
        b.volunteer.screened - a.volunteer.screened ||
        a.volunteer.unitCode.localeCompare(b.volunteer.unitCode) ||
        a.volunteer.name.localeCompare(b.volunteer.name, 'th'),
    );
  const { items, ...position } = paginate(uniform, options.page);
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    records: await Promise.all(
      items.map(async ({ volunteer, result }) => ({
        ...(await describeVolunteer(volunteer, people, options)),
        screened: volunteer.screened,
        atRisk: volunteer.atRisk,
        result,
      })),
    ),
    ...position,
  };
}
