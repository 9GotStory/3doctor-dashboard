import {
  BIRTH_DATE_COLUMN,
  ELDERLY_AGE_BANDS,
  getBirthYearFromAge,
  getElderlyAge,
  getElderlyGroup,
  findRepeated,
  indexPeople,
  PERSONAL_ELDERLY_GROUP_MAP,
  readBirthDay,
  readBirthYear,
  readIdDigits,
  SOURCE_MASKED_ID_COLUMN,
  type ElderlyDimensionResult,
  type ElderlyResultGroup,
  type PersonIdentity,
  type RESPONSE_COLUMNS,
} from '@shared/index';
import { latestSyncDateTime } from '../lib/thai-datetime';
import {
  readRegistryPerson,
  SQL_REGISTRY_PERSON,
  type RegistryPersonRow,
} from '../services/registry-person';
import {
  DISTRICT_OFFICE_SERVICE_TYPE,
  NAMED_UNITS_SQL,
  normalizeVillageNo,
  type NamedUnitRow,
} from '../services/unit-resolution';
import {
  buildScreenedTambonsQuery,
  buildTambonWhereClause,
  buildUnitWhereClause,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  SQL_COUNTED_UNIT_CODE,
  SQL_FILE_VILLAGE_NO,
  UNMAPPED_UNIT_LABEL,
  volunteerNameKey,
} from './dashboard';

export interface ElderlyFilter {
  tambonFilter?: readonly string[];
  unitScope?: readonly string[] | null;
  unitFilter?: readonly string[];
}

/** A row of the screened list or of the waiting list. */
export interface ListedPerson extends PersonIdentity {
  isScreened: boolean;
  unitCode: string;
  /** Whether the row counts for the reader. The others of the tambon only serve matching. */
  inScope: boolean;
  prefix: string;
  /** The screener, or the volunteer responsible while the person waits. */
  volunteer: string;
  /** In the order of `ELDERLY_DIMENSIONS`; empty while the person waits. */
  results: readonly ElderlyDimensionResult[];
  /** How many of `results` are at risk. */
  riskDimensions: number;
  /** `null` while the person waits, and when their results are not known. */
  resultGroup: ElderlyResultGroup | null;
  isSummarisedAtRisk: boolean;
  /** Of the screened list; `null` for a row stored without its source, and while the person waits. */
  houseNumber: string | null;
  /** As the file of the list states it. A `MatchedPerson` without one takes that of the registry. */
  villageNo: number | null;
  /** The whole row of the waiting list, only when it was asked for. */
  recordJson: string | null;
}

export type DependencyGroup = 'social' | 'homebound' | 'bedridden' | 'unspecified';
export type Sex = 'female' | 'male' | 'unspecified';

export interface RegistryElder extends PersonIdentity {
  villageNo: number;
  dependency: DependencyGroup;
  sex: Sex;
}

export interface Village {
  unitCode: string;
  tambon: string;
  villageNo: number;
  villageName: string;
}

export interface MatchedPerson extends ListedPerson {
  /** Their result of the fiscal year before; the one with most dimensions at risk if repeated. */
  lastYear: ListedPerson | null;
  /** `null` when nobody, or more than one person, fits. */
  registry: RegistryElder | null;
  /** Waiting, and on the screened list too. */
  isOnBothLists: boolean;
  /** An earlier row of the same list is about this person. */
  isRepeated: boolean;
  /** `null` when the row names no volunteer or no service unit. */
  volunteerKey: string | null;
}

/** On either list of this year, in any unit of the tambons read. */
type WithListed<T> = T & { isListed: boolean };

export interface ElderlyPeople {
  updatedAt: string;
  /** In scope, one entry per list row. */
  now: MatchedPerson[];
  /** With a result in the fiscal year before, in scope; `null` when it was never synced. */
  lastYear: WithListed<ListedPerson>[] | null;
  /** Aged 60 or over in the villages in scope; `null` without the registry. */
  registryElders: WithListed<RegistryElder>[] | null;
  registryStatus: 'ok' | 'empty' | 'failed';
  registryUpdatedAt: string | null;
  /** Active villages of the units in scope. */
  villages: Village[];
  villageNameOf: (tambon: string, villageNo: number) => string;
  unitNameOf: (unitCode: string) => string;
}

const DEPENDENCY_BY_LABEL = new Map<string, DependencyGroup>([
  [PERSONAL_ELDERLY_GROUP_MAP['1'] ?? '', 'social'],
  [PERSONAL_ELDERLY_GROUP_MAP['2'] ?? '', 'homebound'],
  [PERSONAL_ELDERLY_GROUP_MAP['3'] ?? '', 'bedridden'],
]);
const SEX_BY_LABEL = new Map<string, Sex>([
  ['หญิง', 'female'],
  ['ชาย', 'male'],
]);

/** By code; people without a unit come last, as in the other unit lists. */
export const compareUnitCodes = (a: string, b: string) =>
  Number(a === '') - Number(b === '') || a.localeCompare(b);

export const villageKey = (tambon: string, villageNo: number) => `${tambon}|${villageNo}`;

/** The results of the nine dimensions as one letter each. */
const SQL_RESULTS = Array.from(
  { length: 9 },
  (_, i) => `CASE dim${i + 1} WHEN 'เสี่ยง' THEN 'R' WHEN 'ปกติ' THEN 'N' ELSE '-' END`,
).join(' || ');

/** Typed so that only a column that a response may carry can be read here. */
const HOUSE_NUMBER_COLUMN: (typeof RESPONSE_COLUMNS.ELDERLY_OK)[number] = 'บ้านเลขที่';
/** Empty when the file says nothing, and `NULL` when the row was stored without its source. */
const SQL_HOUSE_NUMBER = `CASE WHEN record_json IS NOT NULL
  THEN trim(coalesce(json_extract(record_json, '$."${HOUSE_NUMBER_COLUMN}"'), '')) END`;

/** Read to match people, and never returned (ADR-0029). */
const SQL_SOURCE_MASKED_ID = `json_extract(record_json, '$."${SOURCE_MASKED_ID_COLUMN}"')`;
const SQL_BIRTH_DATE = `json_extract(record_json, '$."${BIRTH_DATE_COLUMN}"')`;

const readResults = (letters: string): ElderlyDimensionResult[] =>
  Array.from(letters, (letter) => (letter === 'R' ? 'risk' : letter === 'N' ? 'normal' : null));

export const isAtRisk = (person: ListedPerson) => person.riskDimensions > 0;

/** The three priority groups (ADR-0020). Only someone who still waits can be in one. */
export function getPriorities(person: MatchedPerson, budgetYear: string) {
  const isWaiting = !person.isScreened;
  const riskLastYear = isWaiting && person.lastYear !== null && isAtRisk(person.lastYear);
  const aged80 = isWaiting && isAged80(person, budgetYear);
  const homebound = isWaiting && isHomebound(person);
  return { riskLastYear, aged80, homebound, isPriority: riskLastYear || aged80 || homebound };
}

export const isAged80 = ({ birthYear }: ListedPerson, budgetYear: string) =>
  birthYear !== null && getElderlyAge(budgetYear, birthYear) >= 80;

/** ติดบ้าน or ติดเตียง in the registry. */
export const isHomebound = ({ registry }: MatchedPerson) =>
  registry?.dependency === 'homebound' || registry?.dependency === 'bedridden';

const withoutSpaces = (name: string) => name.replace(/\s+/g, '');

/**
 * Tells volunteers apart: by name without prefix or spaces inside one service unit. The prefix
 * counts only where one unit has the same name under two prefixes, as นาย and นาง.
 */
function identifyVolunteers(
  people: readonly ListedPerson[],
): (person: ListedPerson) => string | null {
  const nameOf = (p: ListedPerson) => volunteerNameKey(p.volunteer);
  const prefixOf = (p: ListedPerson) => {
    const full = withoutSpaces(p.volunteer);
    return full.slice(0, full.length - nameOf(p).length);
  };
  const prefixes = new Map<string, Set<string>>();
  for (const person of people) {
    const prefix = prefixOf(person);
    if (prefix === '') continue;
    const key = `${person.unitCode}|${nameOf(person)}`;
    prefixes.set(key, (prefixes.get(key) ?? new Set()).add(prefix));
  }
  return (person) => {
    if (person.unitCode === '' || nameOf(person) === '') return null;
    const key = `${person.unitCode}|${nameOf(person)}`;
    return (prefixes.get(key)?.size ?? 0) > 1 ? `${key}|${prefixOf(person)}` : key;
  };
}

interface ScreenedSqlRow {
  budget_year: string;
  tambon: string;
  unit_code: string;
  name: string;
  masked_id: string | null;
  birth_date: string | null;
  birth_year_be: string;
  volunteer: string;
  prefix: string;
  results: string;
  house_number: string | null;
  village_no: number;
  at_risk: number;
  in_scope: number;
}

interface WaitingSqlRow {
  tambon: string;
  unit_code: string;
  name: string;
  masked_id: string | null;
  age: number | null;
  village_no: number | null;
  prefix: string;
  volunteer: string;
  in_scope: number;
  record_json: string | null;
}

interface VillageSqlRow {
  tambon: string;
  village_no: number;
  name_th: string;
  unit_code: string;
}

interface RegistrySqlRow extends RegistryPersonRow {
  village_no: number;
  sex: string;
  elderly_group: string;
}

/**
 * Reads the registry fields that ADR-0020 allows: dependency group, sex and village, with what
 * people are matched by. The year of slack lets a person match whose sources differ by one.
 * People without a usable birth year are read too: their name and tambon decide.
 */
async function readRegistryElders(
  db: D1Database,
  budgetYear: string,
  tambons: readonly string[] | null,
): Promise<{ elders: RegistryElder[]; updatedAt: string | null }> {
  const latestBirthYear = getBirthYearFromAge(budgetYear, ELDERLY_AGE_BANDS[0]) + 1;
  const whereTambon = buildTambonWhereClause(tambons);
  const [eldersRes, metaRes] = await db.batch([
    db
      .prepare(
        `SELECT ${SQL_REGISTRY_PERSON},
                CAST(pr.moo AS INTEGER) AS village_no, pr.sex, pr.elderly_group
         FROM personal_records pr
         WHERE pr.is_active = 1 AND CAST(pr.birth_year_be AS INTEGER) <= ?${whereTambon.sql}`,
      )
      .bind(latestBirthYear, ...whereTambon.params),
    db.prepare('SELECT last_detail_sync_at FROM personal_sync_meta WHERE id = 1'),
  ]);
  const updatedAt = (metaRes?.results?.[0] as { last_detail_sync_at?: string } | undefined)
    ?.last_detail_sync_at;
  return {
    elders: ((eldersRes?.results ?? []) as RegistrySqlRow[]).map((r) => ({
      ...readRegistryPerson(r),
      villageNo: r.village_no,
      dependency: DEPENDENCY_BY_LABEL.get(r.elderly_group) ?? 'unspecified',
      sex: SEX_BY_LABEL.get(r.sex) ?? 'unspecified',
    })),
    updatedAt: updatedAt && updatedAt !== '-' ? updatedAt : null,
  };
}

/**
 * Reads both elderly lists of a fiscal year and finds each person on last year's screened list
 * and in the 3-doctor registry (ADR-0020). Matching runs here and not in SQL, where a
 * join over names can read hundreds of millions of rows.
 *
 * Returns `null` when one of the two lists was never synced, or the scope has no people and no
 * villages.
 */
export async function loadElderlyPeople(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  filter: ElderlyFilter,
  { withRecords = false } = {},
): Promise<ElderlyPeople | null> {
  const previousYear = String(Number(budgetYear) - 1);
  const scopeTambons = resolveEffectiveTambonFilter(scope);
  const units = resolveEffectiveUnitFilter(filter.unitScope, filter.unitFilter);
  const whereUnit = buildUnitWhereClause(units);

  const [metaRes, screenedTambonsRes] = await db.batch([
    db
      .prepare(
        `SELECT budget_year, module_key, active_run_id, updated_at FROM sync_meta
         WHERE module_key IN ('ELDERLY_OK', 'ELDERLY_WAIT') AND budget_year IN (?, ?)`,
      )
      .bind(budgetYear, previousYear),
    ...(scopeTambons && units
      ? [buildScreenedTambonsQuery(db, [budgetYear, previousYear], units)]
      : []),
  ]);
  const meta = (metaRes?.results ?? []) as Array<{
    budget_year: string;
    module_key: string;
    active_run_id: string | null;
    updated_at: string;
  }>;
  // Everyone in these tambons is read to match on, also where only screened rows of the unit lie
  const tambons = resolveEffectiveTambonFilter(
    [
      ...(scopeTambons ?? []),
      ...((screenedTambonsRes?.results ?? []) as Array<{ tambon: string }>).map((r) => r.tambon),
    ],
    filter.tambonFilter,
  );
  const whereTambon = buildTambonWhereClause(tambons);
  // A screened row can lack a tambon, and still counts for its unit unless a tambon is chosen
  const whereScreenedTambon = buildTambonWhereClause(
    tambons && !filter.tambonFilter?.length ? [...tambons, ''] : tambons,
  );
  const runOf = (year: string, module: string) =>
    meta.find((m) => m.budget_year === year && m.module_key === module)?.active_run_id;
  const screenedRun = runOf(budgetYear, 'ELDERLY_OK');
  const waitingRun = runOf(budgetYear, 'ELDERLY_WAIT');
  const lastRun = runOf(previousYear, 'ELDERLY_OK');
  if (!screenedRun || !waitingRun) return null;

  const [listsRes, registry] = await Promise.all([
    db.batch([
      db
        .prepare(
          `SELECT budget_year, tambon, ${SQL_COUNTED_UNIT_CODE} AS unit_code, full_name AS name,
                  ${SQL_SOURCE_MASKED_ID} AS masked_id, ${SQL_BIRTH_DATE} AS birth_date, birth_year_be,
                  screener AS volunteer, prefix, ${SQL_RESULTS} AS results,
                  ${SQL_HOUSE_NUMBER} AS house_number, ${SQL_FILE_VILLAGE_NO} AS village_no,
                  summary_result = 'เสี่ยง' AS at_risk, (1 = 1${whereUnit.sql}) AS in_scope
           FROM elderly_ok_records
           WHERE sync_run_id IN (?, ?)${whereScreenedTambon.sql}`,
        )
        .bind(...whereUnit.params, screenedRun, lastRun ?? '', ...whereScreenedTambon.params),
      db
        .prepare(
          `SELECT tambon, ${SQL_COUNTED_UNIT_CODE} AS unit_code,
                  coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name,
                  ${SQL_SOURCE_MASKED_ID} AS masked_id,
                  CAST(json_extract(record_json, '$."อายุ (ปี)"') AS INTEGER) AS age,
                  ${SQL_FILE_VILLAGE_NO} AS village_no,
                  coalesce(json_extract(record_json, '$."คำนำหน้า"'), '') AS prefix,
                  coalesce(json_extract(record_json, '$."อสม.รับผิดชอบ"'), '') AS volunteer,
                  (1 = 1${whereUnit.sql}) AS in_scope,
                  ${withRecords ? 'record_json' : 'NULL AS record_json'}
           FROM elderly_wait_records
           WHERE sync_run_id = ?${whereTambon.sql}`,
        )
        .bind(...whereUnit.params, waitingRun, ...whereTambon.params),
      db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
      db.prepare(NAMED_UNITS_SQL),
    ]),
    readRegistryElders(db, budgetYear, tambons).catch((err: unknown) => {
      // The report stays usable without the registry
      console.error('[elderly] registry skipped:', err instanceof Error ? err.message : '?');
      return null;
    }),
  ]);

  const screenedRows = (listsRes[0]?.results ?? []) as ScreenedSqlRow[];
  const waitingRows = (listsRes[1]?.results ?? []) as WaitingSqlRow[];
  const villageRows = (listsRes[2]?.results ?? []) as VillageSqlRow[];
  const namedUnits = (listsRes[3]?.results ?? []) as NamedUnitRow[];

  const readScreened = (year: string): ListedPerson[] =>
    screenedRows
      .filter((r) => r.budget_year === year)
      .map((r) => {
        const results = readResults(r.results);
        return {
          isScreened: true,
          tambon: r.tambon,
          unitCode: r.unit_code,
          inScope: r.in_scope === 1,
          prefix: r.prefix,
          name: r.name,
          idDigits: readIdDigits(r.masked_id),
          birthYear: readBirthYear(r.birth_year_be, Number(year) - 1),
          birthDay: readBirthDay(r.birth_date),
          volunteer: r.volunteer,
          results,
          riskDimensions: results.filter((result) => result === 'risk').length,
          resultGroup: getElderlyGroup(results),
          isSummarisedAtRisk: r.at_risk === 1,
          houseNumber: r.house_number,
          // The number means nothing without its tambon
          villageNo: r.tambon === '' ? null : normalizeVillageNo(r.village_no),
          recordJson: null,
        };
      });
  const screened = readScreened(budgetYear);
  const lastYear = readScreened(previousYear).filter((p) => p.resultGroup !== null);
  const waiting = waitingRows.map((r): ListedPerson => ({
    isScreened: false,
    tambon: r.tambon,
    unitCode: r.unit_code,
    inScope: r.in_scope === 1 && (scopeTambons?.includes(r.tambon) ?? true),
    prefix: r.prefix,
    name: r.name,
    idDigits: readIdDigits(r.masked_id),
    birthYear: r.age && r.age > 0 ? getBirthYearFromAge(budgetYear, r.age) : null,
    birthDay: '',
    volunteer: r.volunteer,
    results: [],
    riskDimensions: 0,
    resultGroup: null,
    isSummarisedAtRisk: false,
    houseNumber: null,
    villageNo: normalizeVillageNo(r.village_no),
    recordJson: r.record_json,
  }));

  // Someone without a birth year can be matched, but nobody knows whether they are aged 60 or over
  const withBirthYear = registry?.elders.filter((elder) => elder.birthYear !== null) ?? [];
  const elders = withBirthYear.length > 0 ? withBirthYear : null;
  const findScreened = indexPeople(screened);
  const findWaiting = indexPeople(waiting);
  const findLastYear = indexPeople(lastYear);
  const findElder = indexPeople(elders && registry ? registry.elders : []);
  const repeated = new Set([...findRepeated(screened), ...findRepeated(waiting)]);
  const withListed = <T extends PersonIdentity>(person: T): WithListed<T> => ({
    ...person,
    isListed: findScreened(person).length > 0 || findWaiting(person).length > 0,
  });

  const listed = [...screened, ...waiting].filter((p) => p.inScope);
  const volunteerKeyOf = identifyVolunteers(listed);
  const now = listed.map((person): MatchedPerson => {
    const sameLastYear = findLastYear(person);
    const sameInRegistry = findElder(person);
    const elder = sameInRegistry.length === 1 ? (sameInRegistry[0] ?? null) : null;
    return {
      ...person,
      villageNo: person.villageNo ?? (elder?.villageNo || null),
      lastYear: sameLastYear.reduce<ListedPerson | null>(
        (worst, p) => (worst && worst.riskDimensions >= p.riskDimensions ? worst : p),
        null,
      ),
      registry: elder,
      isOnBothLists: !person.isScreened && findScreened(person).length > 0,
      isRepeated: repeated.has(person),
      volunteerKey: volunteerKeyOf(person),
    };
  });
  const officeCodes = new Set(
    namedUnits.filter((u) => u.service_type === DISTRICT_OFFICE_SERVICE_TYPE).map((u) => u.code),
  );
  const villages = villageRows
    .filter((v) => v.unit_code !== '' && !officeCodes.has(v.unit_code))
    .filter(
      (v) => (!units || units.includes(v.unit_code)) && (!tambons || tambons.includes(v.tambon)),
    )
    .map((v) => ({
      unitCode: v.unit_code,
      tambon: v.tambon,
      villageNo: v.village_no,
      villageName: v.name_th,
    }));
  if (now.length === 0 && villages.length === 0) return null;

  const inScopeKeys = new Set(villages.map((v) => villageKey(v.tambon, v.villageNo)));
  const latestBirthYear = getBirthYearFromAge(budgetYear, ELDERLY_AGE_BANDS[0]);
  const villageNames = new Map(
    villageRows.map((v) => [villageKey(v.tambon, v.village_no), v.name_th]),
  );
  const unitNames = new Map(namedUnits.map((u) => [u.code, u.name.trim()]));

  return {
    updatedAt: latestSyncDateTime(
      meta.filter((m) => m.budget_year === budgetYear).map((m) => m.updated_at),
    ),
    now,
    lastYear: lastRun ? lastYear.filter((p) => p.inScope).map(withListed) : null,
    registryElders:
      elders
        ?.filter(
          (e) =>
            (e.birthYear ?? 0) <= latestBirthYear &&
            inScopeKeys.has(villageKey(e.tambon, e.villageNo)),
        )
        .map(withListed) ?? null,
    registryStatus: registry ? (elders ? 'ok' : 'empty') : 'failed',
    registryUpdatedAt: registry?.updatedAt ?? null,
    villages,
    villageNameOf: (tambon, villageNo) => villageNames.get(villageKey(tambon, villageNo)) ?? '',
    unitNameOf: (unitCode) => unitNames.get(unitCode) ?? UNMAPPED_UNIT_LABEL,
  };
}
