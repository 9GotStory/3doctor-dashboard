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
  itemsDone: readonly [boolean, boolean];
  stage: CarbStage;
  /** `null`: done, but the status states no head count. */
  counted: number | null;
  inScope: boolean;
}

/** `new`: nobody of this name last year. `unclear`: listed, but not one to one. */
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
});

function addWork(work: Work, volunteer: Volunteer): void {
  work.volunteers += 1;
  work.stages[volunteer.stage] += 1;
  work.citizensCounted += volunteer.counted ?? 0;
}

function readVolunteer(row: SqlRow): Volunteer {
  return {
    tambon: row.tambon,
    unitCode: row.unit_code,
    fullName: `${row.prefix}${row.name}`,
    nameKey: `${row.tambon}|${row.name.replace(/\s+/g, '')}`,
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

/**
 * Pairs each volunteer with their own row of the fiscal year before: the same name in the same
 * tambon, and in the same unit when the tambon has more than one of that name (ADR-0018).
 */
function matchLastYear(
  now: readonly Volunteer[],
  last: readonly Volunteer[],
): Map<Volunteer, LastYearMatch> {
  const nowByName = groupByName(now);
  const lastByName = groupByName(last);
  return new Map(
    now.map((volunteer): [Volunteer, LastYearMatch] => {
      const before = lastByName.get(volunteer.nameKey) ?? [];
      if (before.length === 0) return [volunteer, 'new'];
      const today = nowByName.get(volunteer.nameKey) ?? [];
      const [only] = before;
      if (only && before.length === 1 && today.length === 1) return [volunteer, only];

      const ofUnit = (v: Volunteer) => v.unitCode === volunteer.unitCode;
      const [own, ...others] = before.filter(ofUnit);
      const isClear = own && others.length === 0 && today.filter(ofUnit).length === 1;
      return [volunteer, isClear ? own : 'unclear'];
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
  const ownPace = { reached: 0, half: 0, under: 0 };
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
    }
  }
  return { newNotStarted, returning, ownPace };
}

function summarizeLastYear(
  last: readonly Volunteer[],
  stageNow: ReadonlyMap<Volunteer, CarbStage>,
): Area['lastYear'] {
  if (last.length === 0) return null;
  const complete = last.filter((v) => v.stage === 'complete');
  return {
    volunteers: last.length,
    itemsDone: [
      last.filter((v) => v.itemsDone[0]).length,
      last.filter((v) => v.itemsDone[1]).length,
    ],
    citizensCounted: last.reduce((sum, v) => sum + (v.counted ?? 0), 0),
    complete: complete.length,
    completeStillListed: complete.filter((v) => stageNow.has(v)).length,
    completeNotStarted: complete.filter((v) => stageNow.get(v) === 'notStarted').length,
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
  const nothing: CarbSummaryResponse = {
    budgetYear,
    updatedAt: metaOf(budgetYear)?.updated_at ?? '-',
    total: null,
    units: [],
    careStatus: 'empty',
    registryUpdatedAt: null,
  };
  if (!runId) return nothing;

  // Rows outside the unit scope but in its tambons are read for matching the two years only:
  // whether a name is unique there must not depend on the filter. `in_scope` decides what counts.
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
  if (now.length === 0) return nothing;

  const matches = matchLastYear(allNow, allLast);
  const stageNow = new Map<Volunteer, CarbStage>();
  for (const [volunteer, before] of matches) {
    if (typeof before !== 'string') stageNow.set(before, volunteer.stage);
  }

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
      lastYear: summarizeLastYear(areaLast, stageNow),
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
    ...nothing,
    total: {
      ...summarizeArea(now, last, villages),
      citizens: binHeadCounts(now.map((v) => v.counted)),
      citizensLastYear: last.length > 0 ? binHeadCounts(last.map((v) => v.counted)) : null,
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
