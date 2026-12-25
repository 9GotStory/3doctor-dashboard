import {
  binHeadCounts,
  CARB_COVERAGE_BANDS,
  CARB_STATUS_COLUMNS,
  getCarbCoverageBand,
  getCarbStage,
  isStatusDone,
  readCitizensCounted,
  type CarbStage,
  type CarbSummaryResponse,
  type CarbSummaryUnit,
} from '@shared/index';
import {
  DISTRICT_OFFICE_SERVICE_TYPE,
  NAMED_UNITS_SQL,
  type NamedUnitRow,
} from '../services/unit-resolution';
import {
  buildTambonWhereClause,
  buildUnitWhereClause,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  SQL_COUNTED_UNIT_CODE,
  UNMAPPED_UNIT_LABEL,
} from './dashboard';
import {
  queryRegistryCounts,
  type RegistryCare,
  type RegistryCounts,
  type RegistryVillage,
} from './volunteer-care';

type Area = Omit<CarbSummaryUnit, 'unitCode' | 'unitName' | 'villages' | 'withoutVillage'>;
type Work = CarbSummaryUnit['withoutVillage'];

interface SqlRow {
  budget_year: string;
  tambon: string;
  unit_code: string;
  prefix: string;
  name: string;
  self_status: string;
  citizens_status: string;
  in_scope: number;
}

interface Volunteer {
  tambon: string;
  unitCode: string;
  /** Prefix and name, to find the volunteer in the registry. */
  fullName: string;
  /** Name without the prefix, which changes from one year to the next more often. */
  nameKey: string;
  hasName: boolean;
  itemsDone: readonly [boolean, boolean];
  stage: CarbStage;
  /** `null`: done, but the status states no head count. */
  counted: number | null;
  inScope: boolean;
}

/** `new`: nobody of this name in the tambon last year. `unclear`: no safe match. */
type LastYearMatch = Volunteer | 'new' | 'unclear';

const perStage = <T>(create: () => T): Record<CarbStage, T> => ({
  notStarted: create(),
  selfOnly: create(),
  citizensOnly: create(),
  complete: create(),
});

const emptyWork = (): Work => ({
  volunteers: 0,
  stages: perStage(() => 0),
  citizensCounted: 0,
  unstated: 0,
});

function addWork(work: Work, volunteer: Volunteer): void {
  work.volunteers += 1;
  work.stages[volunteer.stage] += 1;
  work.citizensCounted += volunteer.counted ?? 0;
  if (volunteer.counted === null) work.unstated += 1;
}

function readVolunteer(row: SqlRow): Volunteer {
  return {
    tambon: row.tambon,
    unitCode: row.unit_code,
    fullName: `${row.prefix}${row.name}`,
    nameKey: `${row.tambon}|${row.name.replace(/\s+/g, '')}`,
    hasName: row.name.trim() !== '',
    itemsDone: [isStatusDone(row.self_status), isStatusDone(row.citizens_status)],
    stage: getCarbStage(row.self_status, row.citizens_status),
    counted: readCitizensCounted(row.citizens_status),
    inScope: row.in_scope === 1,
  };
}

function groupByName(volunteers: readonly Volunteer[]): Map<string, Volunteer[]> {
  const groups = new Map<string, Volunteer[]>();
  for (const volunteer of volunteers) {
    const group = groups.get(volunteer.nameKey);
    if (group) group.push(volunteer);
    else groups.set(volunteer.nameKey, [volunteer]);
  }
  return groups;
}

const countUnit = (volunteers: readonly Volunteer[], unitCode: string) =>
  volunteers.filter((v) => v.unitCode === unitCode).length;

/**
 * Pairs each volunteer with their own row of the fiscal year before, by name and service unit
 * (ADR-0018). A row of another unit in the tambon only tells that the volunteer may have moved:
 * its figures belong to the other unit.
 */
function matchLastYear(
  now: readonly Volunteer[],
  last: readonly Volunteer[],
): Map<Volunteer, LastYearMatch> {
  const nowByName = groupByName(now);
  const lastByName = groupByName(last);
  return new Map(
    now.map((volunteer): [Volunteer, LastYearMatch] => {
      if (!volunteer.hasName) return [volunteer, 'unclear'];
      const { unitCode, nameKey } = volunteer;
      const before = lastByName.get(nameKey) ?? [];
      const today = nowByName.get(nameKey) ?? [];
      const own = before.filter((v) => v.unitCode === unitCode);
      if (own.length === 0) {
        // Rows of last year whose unit still lists as many of that name belong to those people
        const hasSpareRow = before.some(
          (v) => countUnit(before, v.unitCode) > countUnit(today, v.unitCode),
        );
        return [volunteer, hasSpareRow ? 'unclear' : 'new'];
      }
      const isOneToOne = own.length === 1 && countUnit(today, unitCode) === 1;
      return [volunteer, (isOneToOne && own[0]) || 'unclear'];
    }),
  );
}

function summarizeYearOnYear(
  now: readonly Volunteer[],
  matches: ReadonlyMap<Volunteer, LastYearMatch>,
): Area['yearOnYear'] {
  let newNotStarted = 0;
  const returning = perStage(() => ({
    volunteers: 0,
    citizensCounted: 0,
    citizensCountedLastYear: 0,
    shortfall: 0,
  }));
  const ownPace = {
    reached: 0,
    half: 0,
    under: 0,
    citizensCounted: 0,
    citizensCountedLastYear: 0,
  };
  for (const volunteer of now) {
    const before = matches.get(volunteer);
    if (before === 'new' && volunteer.stage === 'notStarted') newNotStarted += 1;
    // Someone without a head count in either year cannot be compared
    if (!before || typeof before === 'string') continue;
    if (volunteer.counted === null || before.counted === null) continue;
    const group = returning[volunteer.stage];
    group.volunteers += 1;
    group.citizensCounted += volunteer.counted;
    group.citizensCountedLastYear += before.counted;
    group.shortfall += Math.max(before.counted - volunteer.counted, 0);
    if (volunteer.counted > 0 && before.counted > 0) {
      const share = volunteer.counted / before.counted;
      ownPace[share >= 1 ? 'reached' : share >= 0.5 ? 'half' : 'under'] += 1;
      ownPace.citizensCounted += volunteer.counted;
      ownPace.citizensCountedLastYear += before.counted;
    }
  }
  return { newNotStarted, returning, ownPace };
}

function summarizeLastYear(
  last: readonly Volunteer[],
  now: readonly Volunteer[],
): Area['lastYear'] {
  if (last.length === 0) return null;
  // Two volunteers of one name in one unit are counted together, as on the NCDs tab
  const people = new Map<string, { complete: number; listed: number; notStarted: number }>();
  const personOf = (v: Volunteer) => {
    const key = `${v.unitCode}|${v.nameKey}`;
    const person = people.get(key) ?? { complete: 0, listed: 0, notStarted: 0 };
    if (v.hasName) people.set(key, person);
    return person;
  };
  for (const v of last) if (v.stage === 'complete') personOf(v).complete += 1;
  for (const v of now) {
    const person = personOf(v);
    person.listed += 1;
    if (v.stage === 'notStarted') person.notStarted += 1;
  }
  let completeStillListed = 0;
  let completeNotStarted = 0;
  for (const person of people.values()) {
    completeStillListed += Math.min(person.complete, person.listed);
    completeNotStarted += Math.min(person.complete, person.notStarted);
  }
  return {
    volunteers: last.length,
    itemsDone: [
      last.filter((v) => v.itemsDone[0]).length,
      last.filter((v) => v.itemsDone[1]).length,
    ],
    citizensCounted: last.reduce((sum, v) => sum + (v.counted ?? 0), 0),
    complete: last.filter((v) => v.stage === 'complete').length,
    completeStillListed,
    completeNotStarted,
  };
}

/** How many citizens each volunteer counted for; the middle half leaves out those with none. */
function summarizeHeadCounts(volunteers: readonly Volunteer[]) {
  const counts = volunteers.flatMap((v) => (v.counted ? [v.counted] : [])).sort((a, b) => a - b);
  const at = (share: number) => counts[Math.ceil(counts.length * share) - 1] ?? 0;
  return {
    bins: binHeadCounts(volunteers.map((v) => v.counted)).bins,
    middleHalf: counts.length > 0 ? { from: at(0.25), to: at(0.75) } : null,
  };
}

function summarizeCare(
  now: readonly Volunteer[],
  careOf: (volunteer: Volunteer) => RegistryCare | null,
  population: number,
): Area['care'] {
  const stages = perStage(() => ({
    volunteers: 0,
    people: 0,
    diabetes: 0,
    volunteersWithDiabetes: 0,
    citizensCounted: 0,
    peopleStated: 0,
    citizensReached: 0,
  }));
  const coverage = CARB_COVERAGE_BANDS.map(() => 0);
  let matched = 0;
  for (const volunteer of now) {
    const care = careOf(volunteer);
    if (!care) continue;
    matched += 1;
    const group = stages[volunteer.stage];
    group.volunteers += 1;
    group.people += care.people;
    group.diabetes += care.diabetes;
    if (care.diabetes > 0) group.volunteersWithDiabetes += 1;
    group.citizensCounted += volunteer.counted ?? 0;
    if (volunteer.counted !== null) {
      group.peopleStated += care.people;
      group.citizensReached += Math.min(volunteer.counted, care.people);
    }
    if (volunteer.counted) {
      const band = getCarbCoverageBand(volunteer.counted, care.people);
      coverage[band] = (coverage[band] ?? 0) + 1;
    }
  }
  return matched === 0 && population === 0 ? null : { population, stages, coverage };
}

/** The work per village; volunteers without a known village are kept apart. */
function summarizeVillages(
  now: readonly Volunteer[],
  careOf: (volunteer: Volunteer) => RegistryCare | null,
  registryVillages: readonly RegistryVillage[],
  isInArea: (village: RegistryVillage) => boolean,
): Pick<CarbSummaryUnit, 'villages' | 'withoutVillage'> {
  const keyOf = (v: { tambon: string; villageNo: number }) => `${v.tambon}|${v.villageNo}`;
  const works = new Map(registryVillages.map((v) => [keyOf(v), { ...v, work: emptyWork() }]));
  const withoutVillage = emptyWork();
  for (const volunteer of now) {
    const care = careOf(volunteer);
    const village = care && works.get(keyOf(care.village));
    addWork(village ? village.work : withoutVillage, volunteer);
  }
  return {
    villages: [...works.values()]
      // A tambon filter keeps a village outside it only when a volunteer on view works there
      .filter((v) => isInArea(v) || v.work.volunteers > 0)
      .map(({ tambon, villageNo, villageName, people, work }) => ({
        tambon,
        villageNo,
        villageName,
        population: people,
        ...work,
      })),
    withoutVillage,
  };
}

/**
 * Figures of the นับคาร์บ tab (#93, ADR-0018) for the area in scope: the report of the fiscal year,
 * the year before it, and counts from the 3-doctor registry. Names are matched here and never
 * returned; neither is any figure of a single volunteer.
 */
export async function queryCarbSummary(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  },
): Promise<CarbSummaryResponse> {
  const lastYear = String(Number(budgetYear) - 1);
  const tambons = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const units = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);
  const whereTambon = buildTambonWhereClause(tambons);
  const whereUnit = buildUnitWhereClause(units);

  const meta = await db
    .prepare(
      "SELECT budget_year, active_run_id, updated_at FROM sync_meta WHERE module_key = 'CARB' AND budget_year IN (?, ?)",
    )
    .bind(budgetYear, lastYear)
    .all<{ budget_year: string; active_run_id: string | null; updated_at: string | null }>();
  const metaOf = (year: string) => meta.results.find((m) => m.budget_year === year);
  const runId = metaOf(budgetYear)?.active_run_id ?? '';
  const lastRunId = metaOf(lastYear)?.active_run_id ?? '';
  const withoutVolunteers: CarbSummaryResponse = {
    budgetYear,
    updatedAt: metaOf(budgetYear)?.updated_at ?? '-',
    total: null,
    units: [],
    careStatus: null,
    registryUpdatedAt: null,
  };
  if (!runId) return withoutVolunteers;

  // Rows outside the unit scope but in its tambons only tell whether a name was listed there last
  // year. `in_scope` decides what enters a figure.
  const [rowsRes, unitsRes] = await db.batch([
    db
      .prepare(
        `SELECT budget_year, tambon, ${SQL_COUNTED_UNIT_CODE} AS unit_code,
                coalesce(json_extract(record_json, '$."คำนำหน้า"'), '') AS prefix,
                coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name,
                coalesce(json_extract(record_json, '$."${CARB_STATUS_COLUMNS[0]}"'), '') AS self_status,
                coalesce(json_extract(record_json, '$."${CARB_STATUS_COLUMNS[1]}"'), '') AS citizens_status,
                (1 = 1${whereUnit.sql}) AS in_scope
         FROM carb_records
         WHERE sync_run_id IN (?, ?)${whereTambon.sql}`,
      )
      .bind(...whereUnit.params, runId, lastRunId, ...whereTambon.params),
    db.prepare(NAMED_UNITS_SQL),
  ]);
  const rows = (rowsRes?.results ?? []) as SqlRow[];
  const allNow = rows.filter((r) => r.budget_year === budgetYear).map(readVolunteer);
  const allLast = rows.filter((r) => r.budget_year === lastYear).map(readVolunteer);
  const now = allNow.filter((v) => v.inScope);
  const last = allLast.filter((v) => v.inScope);
  if (now.length === 0) return withoutVolunteers;

  const matches = matchLastYear(allNow, allLast);

  let registry: RegistryCounts | null = null;
  let careStatus: CarbSummaryResponse['careStatus'] = 'empty';
  try {
    registry = await queryRegistryCounts(db, { table: 'carb_records', budgetYear, runId }, units);
    if (registry) careStatus = 'ok';
  } catch (err) {
    // The report stays usable without the registry
    console.error('[carb] registry counts skipped:', err instanceof Error ? err.message : '?');
    careStatus = 'failed';
  }
  const careOf = (v: Volunteer) => registry?.careOf(v.unitCode, v.fullName) ?? null;
  const isInArea = (village: RegistryVillage) => !tambons || tambons.includes(village.tambon);
  const villages = registry?.villages ?? [];

  const summarizeArea = (
    areaNow: readonly Volunteer[],
    areaLast: readonly Volunteer[],
    areaVillages: readonly RegistryVillage[],
  ): Area => {
    const work = emptyWork();
    for (const volunteer of areaNow) addWork(work, volunteer);
    const population = areaVillages.filter(isInArea).reduce((sum, v) => sum + v.people, 0);
    return {
      ...work,
      yearOnYear: lastRunId ? summarizeYearOnYear(areaNow, matches) : null,
      lastYear: summarizeLastYear(areaLast, areaNow),
      care: registry && summarizeCare(areaNow, careOf, population),
    };
  };

  const namedUnits = (unitsRes?.results ?? []) as NamedUnitRow[];
  const officeCodes = new Set(
    namedUnits.filter((u) => u.service_type === DISTRICT_OFFICE_SERVICE_TYPE).map((u) => u.code),
  );
  const nameByCode = new Map(namedUnits.map((u) => [u.code, u.name.trim()]));
  const unitCodes = new Set([
    ...now.map((v) => v.unitCode),
    ...last.map((v) => v.unitCode),
    ...villages.filter(isInArea).map((v) => v.unitCode),
  ]);

  return {
    budgetYear,
    updatedAt: withoutVolunteers.updatedAt,
    total: {
      ...summarizeArea(now, last, villages),
      citizens: summarizeHeadCounts(now),
      citizensLastYear: last.length > 0 ? summarizeHeadCounts(last) : null,
    },
    units: [...unitCodes]
      .filter((code) => !officeCodes.has(code))
      // Volunteers without a unit come last, as in the other unit lists
      .sort((a, b) => Number(a === '') - Number(b === '') || a.localeCompare(b))
      .map((unitCode) => {
        const ofUnit = (v: { unitCode: string }) => v.unitCode === unitCode;
        const unitNow = now.filter(ofUnit);
        const unitVillages = villages.filter(ofUnit);
        return {
          unitCode,
          unitName: nameByCode.get(unitCode) ?? UNMAPPED_UNIT_LABEL,
          ...summarizeArea(unitNow, last.filter(ofUnit), unitVillages),
          ...summarizeVillages(unitNow, careOf, unitVillages, isInArea),
        };
      }),
    careStatus,
    registryUpdatedAt: registry?.updatedAt ?? null,
  };
}
