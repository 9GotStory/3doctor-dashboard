import {
  getElderlyAge,
  maskName,
  type ElderlyGroup,
  type ElderlyPeopleResponse,
} from '@shared/index';
import { paginate } from '../lib/paginate';
import type { ElderlyWaitSort } from './dashboard';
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
  group: ElderlyGroup | null;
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
  if (group && groupOf(person) !== group) return false;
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
  [entry.name, entry.volunteer, entry.unitName, entry.villageName].some((text) =>
    forSearch(text).includes(search),
  );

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

/** The people of both lists, a page at a time (#103). */
export async function queryElderlyPeople(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ElderlyFilter & {
    listFilter: ElderlyListFilter;
    sort: ElderlyWaitSort;
    page: number;
    maskNames: boolean;
  },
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
      hasLastYear: false,
      registryStatus: null,
    };
  }

  const hasLastYear = people.lastYear !== null;
  const search = forSearch(options.listFilter.search);
  const order = getOrder(options.sort);
  const found = people.now
    .filter((person) => isChosen(person, budgetYear, hasLastYear, options.listFilter))
    .map((person) => ({ person, urgency: getUrgency(person, budgetYear) }))
    .sort((a, b) => b.urgency - a.urgency)
    .map(({ person }) => toEntry(person, people, budgetYear, options.maskNames))
    .filter((entry) => search === '' || isFound(entry, search));
  const { items, ...position } = paginate(order ? found.sort(order) : found, options.page);
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    records: items,
    ...position,
    hasLastYear,
    registryStatus: people.registryStatus,
  };
}
