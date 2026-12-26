import {
  getElderlyAge,
  maskName,
  type ElderlyGroup,
  type ElderlyListGroup,
  type ElderlyPeopleExportResponse,
  type ElderlyPeopleResponse,
} from '@shared/index';
import { paginate } from '../lib/paginate';
import {
  computeScreenerHash,
  enrichWaitRecord,
  formatShortUnitForSearch,
  normalizeScreenerName,
  volunteerNameKey,
  type ElderlyWaitSort,
} from './dashboard';
import {
  getPriorities,
  isAged80,
  isAtRisk,
  isHomebound,
  loadElderlyPeople,
  type ElderlyFilter,
  type ElderlyPeople,
  type MatchedPerson,
} from './elderly-people';

/** Every filter narrows the list further; one that is not set lets everybody through. */
export interface ElderlyListFilter {
  group: ElderlyListGroup | null;
  village: { tambon: string; villageNo: number } | null;
  /** Place in `ELDERLY_DIMENSIONS`, from 0. */
  dimension: number | null;
  riskLastYear: boolean;
  aged80: boolean;
  homebound: boolean;
  noLastYear: boolean;
  /** Only people whose service unit is unknown. */
  withoutUnit: boolean;
  search: string;
}

type Entry = ElderlyPeopleResponse['records'][number];

const groupOf = (person: MatchedPerson): ElderlyGroup | null =>
  person.isScreened ? person.resultGroup : 'waiting';

function isChosen(
  person: MatchedPerson,
  budgetYear: string,
  hasLastYear: boolean,
  filter: ElderlyListFilter,
): boolean {
  const { group, village, dimension } = filter;
  if (group === 'screened' ? !person.isScreened : group && groupOf(person) !== group) return false;
  if (village && (person.tambon !== village.tambon || person.villageNo !== village.villageNo)) {
    return false;
  }
  if (filter.withoutUnit && person.unitCode !== '') return false;
  if (dimension !== null && person.results[dimension] !== 'risk') return false;
  if (filter.riskLastYear && !(person.lastYear && isAtRisk(person.lastYear))) return false;
  if (filter.noLastYear && (!hasLastYear || person.lastYear)) return false;
  if (filter.aged80 && !isAged80(person, budgetYear)) return false;
  return !filter.homebound || isHomebound(person);
}

function toEntry(
  person: MatchedPerson,
  people: ElderlyPeople,
  budgetYear: string,
  maskNames: boolean,
): Entry {
  const { tambon, villageNo, unitCode, birthYear, registry } = person;
  const show = (name: string) => (maskNames ? maskName(name) : name);
  return {
    prefix: person.prefix,
    name: show(person.name),
    age: birthYear === null ? null : getElderlyAge(budgetYear, birthYear),
    unitCode,
    unitName: people.unitNameOf(unitCode),
    tambon,
    villageNo,
    villageName: villageNo === null ? '' : people.villageNameOf(tambon, villageNo),
    volunteer: show(person.volunteer),
    group: groupOf(person),
    lastYearRisks: person.lastYear?.riskDimensions ?? null,
    dependency: registry && registry.dependency !== 'unspecified' ? registry.dependency : null,
    results: person.isScreened ? [...person.results] : null,
  };
}

const forSearch = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Searches what the reader sees, so a masked name cannot be guessed letter by letter. */
const isFound = (entry: Entry, search: string) =>
  [
    entry.name,
    entry.volunteer,
    entry.unitName,
    formatShortUnitForSearch(entry.unitName),
    entry.villageName,
    `ต.${entry.tambon}`,
  ].some((text) => forSearch(text).includes(search));

/**
 * Who waits comes first: by the number of priority groups, where three or more dimensions at risk
 * last year count as one more. Screened people follow, those with most dimensions at risk first.
 */
function getUrgency(person: MatchedPerson, budgetYear: string): number {
  if (person.isScreened) return person.riskDimensions - 100;
  const { riskLastYear, aged80, homebound } = getPriorities(person, budgetYear);
  const manyRisks = person.lastYear?.resultGroup === 'threeOrMore';
  return Number(riskLastYear) + Number(manyRisks) + Number(aged80) + Number(homebound);
}

function getOrder(sort: ElderlyWaitSort) {
  const thai = new Intl.Collator('th');
  switch (sort) {
    case 'name_asc':
      return (a: Entry, b: Entry) => thai.compare(a.name, b.name);
    case 'name_desc':
      return (a: Entry, b: Entry) => thai.compare(b.name, a.name);
    case 'tambon_asc':
      return (a: Entry, b: Entry) => thai.compare(a.tambon, b.tambon);
    case 'tambon_desc':
      return (a: Entry, b: Entry) => thai.compare(b.tambon, a.tambon);
    default:
      return null;
  }
}

interface ListOptions extends ElderlyFilter {
  listFilter: ElderlyListFilter;
  /** Only the people of the อสม. that this token stands for (ADR-0026). */
  volunteer: { screenerHash: string; hmacKey: CryptoKey } | null;
  sort: ElderlyWaitSort;
  maskNames: boolean;
}

/**
 * The people of one อสม. among those in scope, or `null` when the token matches nobody there. The
 * token covers one spelling of the name. The people of every spelling count, as on the list of อสม.
 * of a service unit, so that both give the same number.
 */
async function findVolunteer(
  people: readonly MatchedPerson[],
  { screenerHash, hmacKey }: NonNullable<ListOptions['volunteer']>,
): Promise<{ name: string; people: MatchedPerson[] } | null> {
  const spellings = new Map<string, MatchedPerson>();
  for (const person of people) {
    if (person.volunteerKey === null) continue;
    const spelling = `${person.unitCode}|${normalizeScreenerName(person.volunteer)}`;
    if (!spellings.has(spelling)) spellings.set(spelling, person);
  }
  for (const { unitCode, volunteer } of spellings.values()) {
    if ((await computeScreenerHash(unitCode, volunteer, hmacKey)) !== screenerHash) continue;
    const key = volunteerNameKey(volunteer);
    return {
      name: normalizeScreenerName(volunteer),
      people: people.filter(
        (p) => p.unitCode === unitCode && volunteerNameKey(p.volunteer) === key,
      ),
    };
  }
  return null;
}

/** The people that pass the filters, in the chosen order, as the reader may see them. */
async function findPeople(
  people: ElderlyPeople,
  budgetYear: string,
  { listFilter, volunteer, sort, maskNames }: ListOptions,
): Promise<{
  found: Array<{ person: MatchedPerson; entry: Entry }>;
  volunteer: string | null;
}> {
  const chosen = volunteer && (await findVolunteer(people.now, volunteer));
  const listed = volunteer ? (chosen?.people ?? []) : people.now;
  const search = forSearch(listFilter.search);
  const order = getOrder(sort);
  const found = listed
    .filter((person) => isChosen(person, budgetYear, people.lastYear !== null, listFilter))
    .map((person) => ({ person, urgency: getUrgency(person, budgetYear) }))
    .sort((a, b) => b.urgency - a.urgency)
    .map(({ person }) => ({ person, entry: toEntry(person, people, budgetYear, maskNames) }))
    .filter(({ entry }) => search === '' || isFound(entry, search));
  if (order) found.sort((a, b) => order(a.entry, b.entry));
  return { found, volunteer: chosen && (maskNames ? maskName(chosen.name) : chosen.name) };
}

/** The whole filtered list for the Excel file, with the columns of the source lists (#107). */
export async function queryElderlyPeopleExport(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ListOptions,
): Promise<ElderlyPeopleExportResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, options, { withRecords: true });
  if (!people) return { budgetYear, updatedAt: '-', hasLastYear: false, records: [] };
  const { found } = await findPeople(people, budgetYear, options);
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    hasLastYear: people.lastYear !== null,
    records: found.map(({ person, entry }) => ({
      ...entry,
      birthYear: person.isScreened ? person.birthYear : null,
      source:
        person.recordJson === null
          ? null
          : enrichWaitRecord(
              {
                unit_code: person.unitCode,
                tambon: person.tambon,
                record_json: person.recordJson,
              },
              options.maskNames,
              people.unitNameOf,
              people.villageNameOf,
            ),
    })),
  };
}

/** The people of both lists, a page at a time (#103). */
export async function queryElderlyPeople(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ListOptions & { page: number },
): Promise<ElderlyPeopleResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, options);
  if (!people) {
    return {
      budgetYear,
      updatedAt: '-',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
      volunteer: null,
      hasLastYear: false,
      registryStatus: null,
    };
  }

  const { found, volunteer } = await findPeople(people, budgetYear, options);
  const { items, ...position } = paginate(found, options.page);
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    records: items.map(({ entry }) => entry),
    ...position,
    volunteer,
    hasLastYear: people.lastYear !== null,
    registryStatus: people.registryStatus,
  };
}
