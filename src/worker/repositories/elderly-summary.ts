import {
  ELDERLY_AGE_BANDS,
  getElderlyAge,
  getElderlyAgeBand,
  getElderlyGroup,
  getScreenerState,
  maskName,
  type ElderlySummaryResponse,
  type ElderlySummaryUnit,
  type ElderlyVolunteersResponse,
} from '@shared/index';
import {
  buildTambonWhereClause,
  buildUnitWhereClause,
  computeScreenerHash,
  normalizeScreenerName,
  queryDashboardTrends,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  SQL_COUNTED_UNIT_CODE,
  stripThaiPrefix,
} from './dashboard';
import {
  loadElderlyPeople,
  villageKey,
  type ElderlyFilter,
  type ElderlyPeople,
  type ListedPerson,
  type MatchedPerson,
  type Village,
} from './elderly-people';

type Area = Omit<ElderlySummaryUnit, 'unitCode' | 'unitName' | 'villages' | 'withoutVillage'>;
type VillageWork = ElderlySummaryUnit['withoutVillage'];
type Coverage = Pick<VillageWork, 'screened' | 'waiting'>;
type Quality = NonNullable<ElderlySummaryResponse['total']>['quality'];

interface Final extends Coverage {
  budgetYear: string;
  unitCode: string;
}

interface Volunteer extends Coverage {
  unitCode: string;
  name: string;
  priority: number;
  villages: Map<string, { tambon: string; villageNo: number; people: number }>;
}

const emptyCoverage = (): Coverage => ({ screened: 0, waiting: 0 });

function add(coverage: Coverage, person: ListedPerson): void {
  if (person.isScreened) coverage.screened += 1;
  else coverage.waiting += 1;
}

const isAtRisk = (person: ListedPerson) => person.riskDimensions > 0;

/** The three priority groups (ADR-0020). Only someone who still waits can be in one. */
function getPriorities(person: MatchedPerson, budgetYear: string) {
  const { birthYear, isScreened, lastYear, registry } = person;
  const dependency = registry?.dependency;
  const riskLastYear = !isScreened && lastYear !== null && isAtRisk(lastYear);
  const aged80 = !isScreened && birthYear !== null && getElderlyAge(budgetYear, birthYear) >= 80;
  const homebound = !isScreened && (dependency === 'homebound' || dependency === 'bedridden');
  return { riskLastYear, aged80, homebound, any: riskLastYear || aged80 || homebound };
}

const volunteerKey = (person: ListedPerson) => {
  const name = stripThaiPrefix(person.volunteer).replace(/\s+/g, '');
  return name === '' ? null : `${person.unitCode}|${name}`;
};

/** One entry per volunteer: a name without prefix or spaces, inside one service unit. */
function collectVolunteers(people: readonly MatchedPerson[], budgetYear: string): Volunteer[] {
  const volunteers = new Map<string, Volunteer>();
  // People who wait come first, so a volunteer keeps the spelling that the work sheets use
  for (const person of [...people].sort((a, b) => Number(a.isScreened) - Number(b.isScreened))) {
    const key = volunteerKey(person);
    if (key === null) continue;
    const volunteer = volunteers.get(key) ?? {
      ...emptyCoverage(),
      unitCode: person.unitCode,
      name: normalizeScreenerName(person.volunteer),
      priority: 0,
      villages: new Map(),
    };
    volunteers.set(key, volunteer);
    add(volunteer, person);
    if (getPriorities(person, budgetYear).any) volunteer.priority += 1;
    if (person.villageNo !== null) {
      const { tambon, villageNo } = person;
      const place = villageKey(tambon, villageNo);
      const before = volunteer.villages.get(place)?.people ?? 0;
      volunteer.villages.set(place, { tambon, villageNo, people: before + 1 });
    }
  }
  return [...volunteers.values()];
}

function summarizeVolunteers(
  people: readonly MatchedPerson[],
  budgetYear: string,
): Pick<Area, 'volunteers' | 'backlog' | 'withoutVolunteer'> {
  const states = {
    finished: { volunteers: 0, ...emptyCoverage() },
    partWay: { volunteers: 0, ...emptyCoverage() },
    notStarted: { volunteers: 0, ...emptyCoverage() },
  };
  const backlog = new Map<number, number>();
  for (const { screened, waiting } of collectVolunteers(people, budgetYear)) {
    const state = states[getScreenerState(screened, waiting)];
    state.volunteers += 1;
    state.screened += screened;
    state.waiting += waiting;
    if (waiting > 0) backlog.set(waiting, (backlog.get(waiting) ?? 0) + 1);
  }
  return {
    volunteers: states,
    backlog: [...backlog]
      .sort(([a], [b]) => a - b)
      .map(([waiting, volunteers]) => ({ waiting, volunteers })),
    withoutVolunteer: people.filter((p) => !p.isScreened && volunteerKey(p) === null).length,
  };
}

function summarizeYearOnYear(
  now: readonly MatchedPerson[],
  lastYear: NonNullable<ElderlyPeople['lastYear']>,
): NonNullable<Area['yearOnYear']> {
  const empty = () => ({ risk: 0, normal: 0, waiting: 0 });
  const result = {
    risk: { ...empty(), notListed: 0 },
    normal: { ...empty(), notListed: 0 },
    noResult: empty(),
  };
  for (const person of now) {
    const before = person.lastYear
      ? result[isAtRisk(person.lastYear) ? 'risk' : 'normal']
      : result.noResult;
    before[!person.isScreened ? 'waiting' : isAtRisk(person) ? 'risk' : 'normal'] += 1;
  }
  for (const person of lastYear) {
    if (!person.isListed) result[isAtRisk(person) ? 'risk' : 'normal'].notListed += 1;
  }
  return result;
}

function summarizeRegistry(
  now: readonly MatchedPerson[],
  elders: NonNullable<ElderlyPeople['registryElders']>,
): NonNullable<Area['registry']> {
  const result = {
    dependency: {
      social: emptyCoverage(),
      homebound: emptyCoverage(),
      bedridden: emptyCoverage(),
      unspecified: emptyCoverage(),
    },
    sex: { female: emptyCoverage(), male: emptyCoverage(), unspecified: emptyCoverage() },
    unmatched: emptyCoverage(),
  };
  for (const person of now) {
    if (!person.registry) {
      add(result.unmatched, person);
      continue;
    }
    add(result.dependency[person.registry.dependency], person);
    add(result.sex[person.registry.sex], person);
  }
  return {
    ...result,
    aged60: elders.length,
    notListed: elders.filter((elder) => !elder.isListed).length,
  };
}

function summarizeArea(
  people: ElderlyPeople,
  budgetYear: string,
  isInArea: (unitCode: string) => boolean,
  finals: readonly Final[],
): Area {
  const now = people.now.filter((p) => isInArea(p.unitCode));
  const work = emptyCoverage();
  const groups = { normal: 0, oneOrTwo: 0, threeOrMore: 0 };
  const ageBands = ELDERLY_AGE_BANDS.map(emptyCoverage);
  const ageOutside = emptyCoverage();
  const riskLastYear = { people: 0, threeOrMore: 0 };
  const aged80 = { people: 0, riskLastYear: 0 };
  let homebound = 0;
  let any = 0;
  for (const person of now) {
    add(work, person);
    if (person.isScreened) groups[getElderlyGroup(person.riskDimensions)] += 1;

    const age = person.birthYear === null ? null : getElderlyAge(budgetYear, person.birthYear);
    const band = getElderlyAgeBand(age);
    add((band !== null && ageBands[ELDERLY_AGE_BANDS.indexOf(band)]) || ageOutside, person);

    const priority = getPriorities(person, budgetYear);
    if (priority.any) any += 1;
    if (priority.homebound) homebound += 1;
    if (priority.aged80) aged80.people += 1;
    if (priority.riskLastYear) {
      riskLastYear.people += 1;
      if ((person.lastYear?.riskDimensions ?? 0) >= 3) riskLastYear.threeOrMore += 1;
      if (priority.aged80) aged80.riskLastYear += 1;
    }
  }

  const unitVillages = new Set(
    people.villages
      .filter((v) => isInArea(v.unitCode))
      .map((v) => villageKey(v.tambon, v.villageNo)),
  );
  const elders = people.registryElders?.filter((e) =>
    unitVillages.has(villageKey(e.tambon, e.villageNo)),
  );
  const years = [...new Set(finals.map((f) => f.budgetYear))].sort((a, b) => Number(b) - Number(a));
  return {
    ...work,
    groups,
    finals: years.flatMap((year) => {
      const rows = finals.filter((f) => f.budgetYear === year && isInArea(f.unitCode));
      const screened = rows.reduce((sum, f) => sum + f.screened, 0);
      const waiting = rows.reduce((sum, f) => sum + f.waiting, 0);
      return screened + waiting > 0 ? [{ budgetYear: year, screened, waiting }] : [];
    }),
    ...summarizeVolunteers(now, budgetYear),
    yearOnYear:
      people.lastYear &&
      summarizeYearOnYear(
        now,
        people.lastYear.filter((p) => isInArea(p.unitCode)),
      ),
    ageBands,
    ageOutside,
    priority: {
      riskLastYear: people.lastYear && riskLastYear,
      aged80,
      homebound: elders ? homebound : null,
      any,
    },
    registry: elders ? summarizeRegistry(now, elders) : null,
  };
}

/** A village appears under the unit that people are listed with, also if another unit owns it. */
function summarizeVillages(
  people: ElderlyPeople,
  budgetYear: string,
  unitCode: string,
): Pick<ElderlySummaryUnit, 'villages' | 'withoutVillage'> {
  const newWork = () => ({
    ...emptyCoverage(),
    priority: 0,
    aged80: 0,
    volunteers: new Set<string>(),
  });
  const toWork = ({ volunteers, ...work }: ReturnType<typeof newWork>): VillageWork => ({
    ...work,
    volunteers: volunteers.size,
  });
  const works = new Map<string, Omit<Village, 'unitCode'> & { work: ReturnType<typeof newWork> }>();
  const addVillage = (tambon: string, villageNo: number) => {
    const key = villageKey(tambon, villageNo);
    const village = works.get(key) ?? {
      tambon,
      villageNo,
      villageName: people.villageNameOf(tambon, villageNo),
      work: newWork(),
    };
    works.set(key, village);
    return village;
  };
  const owned = people.villages.filter((v) => v.unitCode === unitCode);
  for (const { tambon, villageNo } of owned) addVillage(tambon, villageNo);

  const withoutVillage = newWork();
  for (const person of people.now) {
    if (person.unitCode !== unitCode) continue;
    const work =
      person.villageNo === null ? withoutVillage : addVillage(person.tambon, person.villageNo).work;
    add(work, person);
    if (person.isScreened) continue;
    const priority = getPriorities(person, budgetYear);
    if (priority.any) work.priority += 1;
    if (priority.aged80) work.aged80 += 1;
    const volunteer = volunteerKey(person);
    if (volunteer !== null) work.volunteers.add(volunteer);
  }

  const notListed = new Map<string, number>();
  for (const elder of people.registryElders ?? []) {
    if (elder.isListed) continue;
    const key = villageKey(elder.tambon, elder.villageNo);
    notListed.set(key, (notListed.get(key) ?? 0) + 1);
  }
  const ownedKeys = new Set(owned.map((v) => villageKey(v.tambon, v.villageNo)));
  return {
    villages: [...works]
      .map(([key, { work, ...village }]) => ({
        ...village,
        ...toWork(work),
        // Counted with the unit that owns the village
        notListed: people.registryElders && ownedKeys.has(key) ? (notListed.get(key) ?? 0) : null,
      }))
      .sort((a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.villageNo - b.villageNo),
    withoutVillage: toWork(withoutVillage),
  };
}

function summarizeQuality(now: readonly MatchedPerson[]): Quality {
  const countRepeated = (people: readonly MatchedPerson[]) => {
    const keys = people
      .filter((p) => p.name.trim() !== '' && p.birthYear !== null)
      .map((p) => `${p.tambon}|${p.name.replace(/\s+/g, '')}|${p.birthYear}`);
    return keys.length - new Set(keys).size;
  };
  const screened = now.filter((p) => p.isScreened);
  const waiting = now.filter((p) => !p.isScreened);
  return {
    repeatedScreened: countRepeated(screened),
    repeatedWaiting: countRepeated(waiting),
    onBothLists: waiting.filter((p) => p.isOnBothLists).length,
    withoutUnit: screened.filter((p) => p.unitCode === '').length,
    riskWithoutDimension: screened.filter((p) => p.isSummarisedAtRisk && !isAtRisk(p)).length,
  };
}

/** How many people each list of the two fiscal years before held, per service unit. */
async function queryFinals(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  filter: ElderlyFilter,
): Promise<Final[]> {
  const years = [String(Number(budgetYear) - 1), String(Number(budgetYear) - 2)];
  const whereTambon = buildTambonWhereClause(
    resolveEffectiveTambonFilter(scope, filter.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(
    resolveEffectiveUnitFilter(filter.unitScope, filter.unitFilter),
  );
  const count = (table: string, moduleKey: string) =>
    db
      .prepare(
        `SELECT budget_year, ${SQL_COUNTED_UNIT_CODE} AS unit_code, COUNT(*) AS people
         FROM ${table}
         WHERE sync_run_id IN (
             SELECT active_run_id FROM sync_meta WHERE module_key = ? AND budget_year IN (?, ?)
           )${whereTambon.sql}${whereUnit.sql}
         GROUP BY 1, 2`,
      )
      .bind(moduleKey, ...years, ...whereTambon.params, ...whereUnit.params);
  const [screenedRes, waitingRes, syncedRes] = await db.batch([
    count('elderly_ok_records', 'ELDERLY_OK'),
    count('elderly_wait_records', 'ELDERLY_WAIT'),
    db
      .prepare(
        `SELECT budget_year FROM sync_meta
         WHERE module_key IN ('ELDERLY_OK', 'ELDERLY_WAIT') AND budget_year IN (?, ?)
           AND active_run_id IS NOT NULL
         GROUP BY budget_year HAVING COUNT(*) = 2`,
      )
      .bind(...years),
  ]);
  const synced = new Set(
    ((syncedRes?.results ?? []) as Array<{ budget_year: string }>).map((r) => r.budget_year),
  );
  type CountRow = { budget_year: string; unit_code: string; people: number };
  const read = (rows: unknown, list: keyof Coverage) =>
    ((rows ?? []) as CountRow[]).map((r) => ({
      ...emptyCoverage(),
      budgetYear: r.budget_year,
      unitCode: r.unit_code,
      [list]: r.people,
    }));
  // With one list missing, the share screened would be wrong
  return [
    ...read(screenedRes?.results, 'screened'),
    ...read(waitingRes?.results, 'waiting'),
  ].filter((f) => synced.has(f.budgetYear));
}

async function queryTrend(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  { unitScope, unitFilter, tambonFilter }: ElderlyFilter,
) {
  // A snapshot counts whole units, which can cover several tambons
  if (tambonFilter && tambonFilter.length > 0) return null;
  const { points } = await queryDashboardTrends(db, budgetYear, scope, {
    days: 365,
    unitScope,
    unitFilter,
  });
  return points
    .filter((p) => p.elderlyScreened + p.elderlyWait > 0)
    .map((p) => ({ date: p.date, screened: p.elderlyScreened, waiting: p.elderlyWait }));
}

/**
 * Figures of the ความคืบหน้า part of the คัดกรองผู้สูงอายุ tab (#102, ADR-0020). People are matched
 * in the Worker and only counted: no name, birth year or registry row is returned.
 */
export async function queryElderlySummary(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  filter: ElderlyFilter,
): Promise<ElderlySummaryResponse> {
  const [people, finals, trend] = await Promise.all([
    loadElderlyPeople(db, budgetYear, scope, filter),
    queryFinals(db, budgetYear, scope, filter),
    queryTrend(db, budgetYear, scope, filter),
  ]);
  if (!people) {
    return {
      budgetYear,
      updatedAt: '-',
      total: null,
      units: [],
      registryStatus: null,
      registryUpdatedAt: null,
    };
  }

  const unitCodes = new Set([
    ...people.now.map((p) => p.unitCode),
    ...people.villages.map((v) => v.unitCode),
  ]);
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    total: {
      ...summarizeArea(people, budgetYear, () => true, finals),
      trend,
      quality: summarizeQuality(people.now),
    },
    units: [...unitCodes]
      // People without a unit come last, as in the other unit lists
      .sort((a, b) => Number(a === '') - Number(b === '') || a.localeCompare(b))
      .map((unitCode) => ({
        unitCode,
        unitName: people.unitNameOf(unitCode),
        ...summarizeArea(people, budgetYear, (code) => code === unitCode, finals),
        ...summarizeVillages(people, budgetYear, unitCode),
      })),
    registryStatus: people.registryStatus,
    registryUpdatedAt: people.registryUpdatedAt,
  };
}

/** Volunteers with the people they have screened and still wait for, most urgent first (#102). */
export async function queryElderlyVolunteers(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: ElderlyFilter & { screenerHmacKey: CryptoKey; maskNames: boolean },
): Promise<ElderlyVolunteersResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, options);
  if (!people) return { budgetYear, updatedAt: '-', volunteers: [], registryStatus: null };

  const volunteers = collectVolunteers(people.now, budgetYear).sort(
    (a, b) =>
      b.priority - a.priority || b.waiting - a.waiting || a.name.localeCompare(b.name, 'th'),
  );
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    volunteers: await Promise.all(
      volunteers.map(async ({ villages, name, ...volunteer }) => {
        const [main] = [...villages.values()].sort(
          (a, b) => b.people - a.people || a.villageNo - b.villageNo,
        );
        return {
          ...volunteer,
          screenerHash: await computeScreenerHash(
            volunteer.unitCode,
            name,
            options.screenerHmacKey,
          ),
          name: options.maskNames ? maskName(name) : name,
          unitName: people.unitNameOf(volunteer.unitCode),
          village: main
            ? {
                tambon: main.tambon,
                villageNo: main.villageNo,
                villageName: people.villageNameOf(main.tambon, main.villageNo),
              }
            : null,
          state: getScreenerState(volunteer.screened, volunteer.waiting),
        };
      }),
    ),
    registryStatus: people.registryStatus,
  };
}
