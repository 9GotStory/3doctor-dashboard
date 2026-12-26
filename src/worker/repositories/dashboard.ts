import {
  UNNAMED_SCREENER_LABEL,
  buildDashboardBudgetYears,
  CARB_STATUS_COLUMNS,
  countByCitizensScreened,
  FORBIDDEN_PII_HEADERS,
  getCurrentBudgetYear,
  getNcdsStage,
  isStatusDone,
  readStatusHeadCount,
  maskName,
  NAME_HEADERS,
  NCDS_STATUS_COLUMNS,
  NO_TAMBON_SENTINEL,
  NO_UNIT_SENTINEL,
  normalizeBudgetYear,
  readNcdsItems,
  type BudgetYearsResponse,
  type DashboardOverviewResponse,
  type DashboardOverviewUnitRow,
  type DashboardTrendPoint,
  type DashboardUnitDetailResponse,
  type DashboardTrendsResponse,
  type DashboardUnitOption,
  type DashboardUnitsResponse,
  type ElderlyActionPlanResponse,
  type ElderlyActionPlanScreenerRow,
  type ElderlyActionPlanVillageRow,
  type ElderlyJsonResponse,
  type ElderlyScreenedListResponse,
  type ElderlyScreenedRecord,
  type ElderlyScreenedResponse,
  type ElderlyScreenedSummary,
  type ElderlyScreenedUnitStat,
  type ElderlyWaitListResponse,
  type ElderlyWaitResponse,
  type ElderlyWaitVillageOption,
  type GenericRecord,
  type NcdsLastYearResponse,
  type NcdsResponse,
  type TambonsResponse,
} from '@shared/index';
import { computeOpaqueKey, importOpaqueKeySecret } from '../lib/opaque-key';
import { latestSyncDateTime } from '../lib/thai-datetime';
import {
  DISTRICT_OFFICE_SERVICE_TYPE,
  NAMED_UNITS_SQL,
  normalizeVillageNo,
  resolveDistrictOffice,
  type NamedUnitRow,
} from '../services/unit-resolution';
import { queryVolunteerCare } from './volunteer-care';

export const ELDERLY_SCREENED_PAGE_SIZE = 50 as const;
export const ELDERLY_WAIT_PAGE_SIZE = 50 as const;
export const UNMAPPED_UNIT_LABEL = 'ยังไม่ระบุหน่วยบริการ';
const UNIT_NAME_COLUMN = 'สังกัดหน่วยบริการ';
const MAX_BOUND_TAMBONS = 65 as const;
const MAX_BOUND_UNITS = 25 as const;
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type ElderlyWaitSort = '' | 'name_asc' | 'name_desc' | 'tambon_asc' | 'tambon_desc';

export const ELDERLY_DIM_KEYS = Object.freeze([
  'ด้านที่ 1',
  'ด้านที่ 2',
  'ด้านที่ 3',
  'ด้านที่ 4',
  'ด้านที่ 5',
  'ด้านที่ 6',
  'ด้านที่ 7',
  'ด้านที่ 8',
  'ด้านที่ 9',
] as const);

export type ElderlyResultFilter = '' | 'ปกติ' | 'เสี่ยง';

interface SyncMetaRow {
  module_key: string;
  active_run_id: string | null;
  updated_at: string;
  last_status: string;
}

interface RecordJsonRow {
  unit_code: string;
  record_json: string;
}

interface WaitRecordJsonRow {
  unit_code: string;
  tambon: string;
  record_json: string;
  raw_screener?: string;
}

interface UnitLookupRow {
  code: string;
  name: string;
  tambon: string;
  active?: number;
}

interface VillageLookupRow {
  tambon: string;
  village_no: number;
  name_th: string;
  unit_code: string;
}

interface SubdistrictNameRow {
  name_th: string;
}

interface NcdsUnitAggRow {
  unit_code: string;
  total: number;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  s5: number;
  s6: number;
  none_done: number;
}

interface CarbUnitAggRow {
  unit_code: string;
  total: number;
  c1: number;
  c2: number;
  none_done: number;
}

interface WaitUnitAggRow {
  unit_code: string;
  total: number;
}

interface WaitVillageCountSqlRow {
  tambon: string;
  village_no: number | null;
  cnt: number;
}

interface ActionPlanWaitAggRow {
  unit_code: string;
  tambon: string;
  village_no: number | null;
  screener: string;
  wait_cnt: number;
}

interface ActionPlanScreenedAggRow {
  unit_code: string;
  screener: string;
  screened_cnt: number;
}

interface TrendAggSqlRow {
  snapshot_date: string;
  ncds_total: number;
  ncds_weighted: number;
  carb_total: number;
  carb_weighted: number;
  elderly_screened: number;
  elderly_normal: number;
  elderly_risk: number;
  elderly_wait: number;
}

interface ElderlyUnitAggRow {
  unit_code: string;
  total: number;
  normal: number;
  risk: number;
}

interface TambonRow {
  tambon: string;
}

interface ActiveNcdsSourceRow {
  budget_year: string;
  active_run_id: string;
}

interface ElderlySummaryTotalsRow {
  total: number;
  normal: number;
  risk: number;
  dim1_total: number;
  dim1_risk: number;
  dim2_total: number;
  dim2_risk: number;
  dim3_total: number;
  dim3_risk: number;
  dim4_total: number;
  dim4_risk: number;
  dim5_total: number;
  dim5_risk: number;
  dim6_total: number;
  dim6_risk: number;
  dim7_total: number;
  dim7_risk: number;
  dim8_total: number;
  dim8_risk: number;
  dim9_total: number;
  dim9_risk: number;
}

interface ElderlyTambonAggRow {
  name: string;
  normal: number;
  risk: number;
}

interface ElderlyScreenedSqlRow {
  prefix: string;
  full_name: string;
  birth_year_be: string;
  tambon: string;
  screener: string;
  unit_code: string;
}

function deduplicateStrings(values: readonly string[] | undefined): string[] {
  if (!values || values.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Computes the effective SQL `tambon IN (...)` filter list by combining:
 * - `scope`: from `computeUserScope(user)` (`[]` = SUPER_ADMIN unrestricted,
 *   `['__NO_TAMBON__']` = fail-closed, or assigned tambons)
 * - `requestedTambons`: optional UI multi-tambon filter
 *
 * Security invariant: UI filter may ONLY narrow `scope`, NEVER widen it.
 * Returns `null` ONLY when `scope` is empty (SUPER_ADMIN) and no UI filter is active.
 */
export function resolveEffectiveTambonFilter(
  scope: readonly string[],
  requestedTambons?: readonly string[],
): string[] | null {
  const cleanRequested = deduplicateStrings(requestedTambons);

  if (scope.length === 0) {
    return cleanRequested.length > 0 ? cleanRequested : null;
  }

  if (scope.includes(NO_TAMBON_SENTINEL)) {
    return [NO_TAMBON_SENTINEL];
  }

  const cleanScope = deduplicateStrings(scope);
  if (cleanScope.length === 0) {
    return [NO_TAMBON_SENTINEL];
  }

  if (cleanRequested.length === 0) {
    return cleanScope;
  }

  const scopeSet = new Set(cleanScope);
  const intersection = cleanRequested.filter((t) => scopeSet.has(t));
  return intersection.length > 0 ? intersection : [NO_TAMBON_SENTINEL];
}

/**
 * The tambon filter for `elderly_ok_records` (ADR-0023). The tambon of a screened row says nothing
 * about its unit, so for unit users `unit_code` alone limits the rows and a chosen tambon only
 * narrows them. Never use it without the unit filter of the same reader.
 */
export function resolveScreenedTambonFilter(
  scope: readonly string[],
  unitScope: readonly string[] | null | undefined,
  requestedTambons?: readonly string[],
): string[] | null {
  const isUnitUser = unitScope !== null && unitScope !== undefined;
  if (!isUnitUser || scope.includes(NO_TAMBON_SENTINEL)) {
    return resolveEffectiveTambonFilter(scope, requestedTambons);
  }
  return resolveEffectiveTambonFilter([], requestedTambons);
}

export function buildTambonWhereClause(tambons: readonly string[] | null): {
  sql: string;
  params: string[];
} {
  if (tambons === null) {
    return { sql: '', params: [] };
  }
  if (tambons.length === 0) {
    return { sql: ' AND tambon IN (?)', params: [NO_TAMBON_SENTINEL] };
  }
  if (tambons.length > MAX_BOUND_TAMBONS) {
    throw new Error(`Tambon filter exceeds safe D1 parameter bound (${MAX_BOUND_TAMBONS})`);
  }
  const placeholders = tambons.map(() => '?').join(', ');
  return { sql: ` AND tambon IN (${placeholders})`, params: [...tambons] };
}

/**
 * Computes the effective SQL `unit_code IN (...)` filter list by combining:
 * - `unitScope`: from `resolveUserAccessScope()` (`null` = district role unrestricted,
 *   `['__NO_UNIT__']` = fail-closed, or assigned active unit codes)
 * - `requestedUnits`: optional UI multi-unit filter
 *
 * Security invariant: UI filter may ONLY narrow `unitScope`, NEVER widen it.
 * Returns `null` ONLY when `unitScope` is `null`/`undefined` (district role) and no UI filter is active.
 */
export function resolveEffectiveUnitFilter(
  unitScope: readonly string[] | null | undefined,
  requestedUnits?: readonly string[],
): string[] | null {
  const cleanRequested = deduplicateStrings(requestedUnits);

  if (unitScope === null || unitScope === undefined) {
    return cleanRequested.length > 0 ? cleanRequested : null;
  }

  if (unitScope.includes(NO_UNIT_SENTINEL)) {
    return [NO_UNIT_SENTINEL];
  }

  const cleanScope = deduplicateStrings(unitScope);
  if (cleanScope.length === 0) {
    return [NO_UNIT_SENTINEL];
  }

  if (cleanRequested.length === 0) {
    return cleanScope;
  }

  const scopeSet = new Set(cleanScope);
  const intersection = cleanRequested.filter((u) => scopeSet.has(u));
  return intersection.length > 0 ? intersection : [NO_UNIT_SENTINEL];
}

export function buildUnitWhereClause(unitScope: readonly string[] | null | undefined): {
  sql: string;
  params: string[];
} {
  if (unitScope === null || unitScope === undefined) {
    return { sql: '', params: [] };
  }
  const clean = deduplicateStrings(unitScope);
  if (clean.length === 0) {
    return { sql: ' AND unit_code IN (?)', params: [NO_UNIT_SENTINEL] };
  }
  if (clean.length > MAX_BOUND_UNITS) {
    throw new Error(`Unit filter exceeds safe D1 parameter bound (${MAX_BOUND_UNITS})`);
  }
  const placeholders = clean.map(() => '?').join(', ');
  return { sql: ` AND unit_code IN (${placeholders})`, params: clean };
}

/**
 * Rows stored under the district office before #79 count as unmapped until their dataset is
 * re-resolved, so district totals stay complete without an office row.
 */
export const SQL_COUNTED_UNIT_CODE = `CASE
  WHEN unit_code IN (SELECT code FROM units WHERE service_type = '${DISTRICT_OFFICE_SERVICE_TYPE}') THEN ''
  ELSE unit_code END`;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function percent1(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return round1((numerator / denominator) * 100);
}

/** `null` when there is nothing to divide by: "no data" must stay distinct from a real 0%. */
function percentOrNull(numerator: number, denominator: number): number | null {
  return denominator > 0 ? percent1(numerator, denominator) : null;
}

/** Mean of the item percentages, or `null` when no rows exist. */
function averagePercentOrNull(doneCounts: readonly unknown[], total: number): number | null {
  if (total <= 0) return null;
  const sum = doneCounts.reduce<number>((acc, n) => acc + percent1(Number(n) || 0, total), 0);
  return round1(sum / doneCounts.length);
}

const ncdsDoneCounts = (row: NcdsUnitAggRow | undefined) =>
  [row?.s1, row?.s2, row?.s3, row?.s4, row?.s5, row?.s6].map((n) => Number(n) || 0);

const carbDoneCounts = (row: CarbUnitAggRow | undefined) =>
  [row?.c1, row?.c2].map((n) => Number(n) || 0);

const addCounts = (a: readonly number[], b: readonly number[]) => a.map((n, i) => n + (b[i] ?? 0));

/** Mean of the job percentages that a unit has, or `null` when it has none. */
function averageOfAvailable(row: DashboardOverviewUnitRow): number | null {
  const values = [row.ncdsAvgPercent, row.carbAvgPercent, row.elderlyCoveragePercent].filter(
    (v) => v !== null,
  );
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** The same rule as `isStatusDone`, for a column already read in SQL. */
function sqlColumnIsDone(alias: string): string {
  return `(${alias} LIKE 'ดำเนินการสำเร็จ%' OR ${alias} IN ('ผ่าน', 'done', 'true', '1'))`;
}

function sqlNoneDone(aliases: readonly string[]): string {
  return `NOT (${aliases.map(sqlColumnIsDone).join(' OR ')})`;
}

function buildUnitDirectory(
  unitRows: readonly UnitLookupRow[],
  villageRows: readonly VillageLookupRow[],
): {
  unitByCode: Map<string, UnitLookupRow>;
  coveredTambonsByUnit: Map<string, string[]>;
  villageCountByUnit: Map<string, number>;
  villageNameByKey: Map<string, string>;
} {
  const unitByCode = new Map<string, UnitLookupRow>();
  const tambonSets = new Map<string, Set<string>>();
  const villageCountByUnit = new Map<string, number>();
  const villageNameByKey = new Map<string, string>();

  for (const u of unitRows) {
    unitByCode.set(u.code, u);
    const set = new Set<string>();
    const home = u.tambon.trim();
    if (home) set.add(home);
    tambonSets.set(u.code, set);
    villageCountByUnit.set(u.code, 0);
  }

  for (const v of villageRows) {
    const t = v.tambon.trim();
    if (t && Number.isInteger(v.village_no) && v.name_th.trim()) {
      villageNameByKey.set(`${t}|${v.village_no}`, v.name_th.trim());
    }
    const uCode = v.unit_code.trim();
    if (!uCode || !unitByCode.has(uCode)) continue;
    villageCountByUnit.set(uCode, (villageCountByUnit.get(uCode) ?? 0) + 1);
    if (t) {
      tambonSets.get(uCode)?.add(t);
    }
  }

  const coveredTambonsByUnit = new Map<string, string[]>();
  for (const [code, set] of tambonSets.entries()) {
    coveredTambonsByUnit.set(
      code,
      Array.from(set).sort((a, b) => a.localeCompare(b, 'th')),
    );
  }

  return { unitByCode, coveredTambonsByUnit, villageCountByUnit, villageNameByKey };
}

function parseAndSanitizeRecord(recordJson: string, maskNames: boolean): GenericRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(recordJson);
  } catch {
    return {};
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }

  // Single-pass strip (เลขบัตรประชาชน + prototype-pollution keys), normalize, and PDPA mask
  // to minimize per-row allocations under Workers Free 10ms CPU limit.
  const out: GenericRecord = {};
  for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key) || FORBIDDEN_PII_HEADERS.has(key.trim())) {
      continue;
    }
    if (val === undefined) continue;
    if (maskNames && NAME_HEADERS.has(key)) {
      out[key] = maskName(val);
    } else if (
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean' ||
      val === null
    ) {
      out[key] = val;
    } else {
      out[key] = String(val);
    }
  }

  return out;
}

/**
 * Scans `sync_meta` (`active_run_id IS NOT NULL`) and returns descending Thai fiscal years
 * plus the smart `defaultBudgetYear` (current year if synced, else newest synced year,
 * else current year).
 */
export async function queryBudgetYears(
  db: D1Database,
  nowMs?: number,
): Promise<BudgetYearsResponse> {
  const currentBudgetYear = getCurrentBudgetYear(nowMs !== undefined ? new Date(nowMs) : undefined);

  const rows = await db
    .prepare(
      'SELECT DISTINCT budget_year FROM sync_meta WHERE active_run_id IS NOT NULL ORDER BY CAST(budget_year AS INTEGER) DESC',
    )
    .all<{ budget_year: string }>();

  const syncedYears: string[] = [];
  const seen = new Set<string>();
  for (const row of rows.results) {
    const normalized = normalizeBudgetYear(row.budget_year);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      syncedYears.push(normalized);
    }
  }
  syncedYears.sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));

  const availableYears = buildDashboardBudgetYears(syncedYears, currentBudgetYear);
  const defaultBudgetYear = syncedYears.includes(currentBudgetYear)
    ? currentBudgetYear
    : (syncedYears[0] ?? currentBudgetYear);

  return {
    currentBudgetYear,
    defaultBudgetYear,
    availableYears,
    syncedYears,
  };
}

/**
 * Resolves an optional `budgetYear` query parameter:
 * - omitted / empty -> smart `defaultBudgetYear` from `queryBudgetYears()`
 * - non-empty -> strictly validated via `normalizeBudgetYear()` (`null` if invalid)
 */
export async function resolveTargetBudgetYear(
  db: D1Database,
  rawBudgetYear: string | undefined,
  nowMs?: number,
): Promise<string | null> {
  if (rawBudgetYear === undefined || rawBudgetYear === '') {
    const info = await queryBudgetYears(db, nowMs);
    return info.defaultBudgetYear;
  }
  return normalizeBudgetYear(rawBudgetYear);
}

/**
 * Queries distinct non-empty tambons from active `ncds_records` for `budgetYear`,
 * falling back to the newest synced `NCDS` year when `budgetYear` has no active NCDS data yet.
 * Strictly enforces `scope` via SQL `WHERE tambon IN (...)`.
 */
export async function queryTambons(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  unitScope?: readonly string[] | null,
): Promise<TambonsResponse> {
  const source = await db
    .prepare(
      `SELECT sm.budget_year, sm.active_run_id
       FROM sync_meta sm
       WHERE sm.module_key = 'NCDS'
         AND sm.active_run_id IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM ncds_records nr
           WHERE nr.budget_year = sm.budget_year
             AND nr.sync_run_id = sm.active_run_id
             AND nr.tambon != ''
         )
       ORDER BY CASE WHEN sm.budget_year = ? THEN 0 ELSE 1 END, CAST(sm.budget_year AS INTEGER) DESC
       LIMIT 1`,
    )
    .bind(budgetYear)
    .first<ActiveNcdsSourceRow>();

  if (!source) {
    return { budgetYear, tambons: [] };
  }

  const effectiveScope = resolveEffectiveTambonFilter(scope);
  const whereTambon = buildTambonWhereClause(effectiveScope);
  const whereUnit = buildUnitWhereClause(unitScope);

  const rows = await db
    .prepare(
      `SELECT DISTINCT tambon
       FROM ncds_records
       WHERE budget_year = ? AND sync_run_id = ? AND tambon != ''${whereTambon.sql}${whereUnit.sql}
       ORDER BY tambon ASC`,
    )
    .bind(source.budget_year, source.active_run_id, ...whereTambon.params, ...whereUnit.params)
    .all<TambonRow>();

  const tambons = deduplicateStrings(rows.results.map((r) => r.tambon));
  tambons.sort();

  return { budgetYear, tambons };
}

/**
 * SQL for the tambons that the screened rows of some units name, in the given fiscal years. They
 * can lie outside the villages of those units (ADR-0023).
 */
export function buildScreenedTambonsQuery(
  db: D1Database,
  budgetYears: readonly string[],
  units: readonly string[],
): D1PreparedStatement {
  const years = budgetYears.map(() => '?').join(', ');
  const whereUnit = buildUnitWhereClause(units);
  return db
    .prepare(
      `SELECT DISTINCT tambon FROM elderly_ok_records
       WHERE budget_year IN (${years})
         AND sync_run_id IN (
           SELECT active_run_id FROM sync_meta
           WHERE module_key = 'ELDERLY_OK' AND budget_year IN (${years})
         )${whereUnit.sql} AND tambon != ''`,
    )
    .bind(...budgetYears, ...budgetYears, ...whereUnit.params);
}

/**
 * Queries user-scoped canonical Song District subdistricts and active service units
 * (with covered tambons and village counts from `villages`) for the cascading
 * `GlobalFilterBar` (`GET /api/dashboard/units`).
 */
export async function queryDashboardUnits(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  unitScope: readonly string[] | null,
): Promise<DashboardUnitsResponse> {
  if (
    tambonScope.includes(NO_TAMBON_SENTINEL) ||
    (unitScope !== null && (unitScope.length === 0 || unitScope.includes(NO_UNIT_SENTINEL)))
  ) {
    return { budgetYear, tambons: [], units: [] };
  }

  const [unitsRes, villagesRes, subdistrictsRes, screenedTambonsRes] = await db.batch([
    db
      .prepare(
        'SELECT code, name, tambon FROM units WHERE active = 1 AND service_type != ? ORDER BY code ASC',
      )
      .bind(DISTRICT_OFFICE_SERVICE_TYPE),
    db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
    db.prepare('SELECT name_th FROM subdistricts ORDER BY code ASC'),
    ...(unitScope ? [buildScreenedTambonsQuery(db, [budgetYear], unitScope)] : []),
  ]);

  const allUnits = (unitsRes?.results ?? []) as UnitLookupRow[];
  const allVillages = (villagesRes?.results ?? []) as VillageLookupRow[];
  const allSubdistricts = (subdistrictsRes?.results ?? []) as SubdistrictNameRow[];

  const { coveredTambonsByUnit, villageCountByUnit } = buildUnitDirectory(allUnits, allVillages);

  const allowedUnitSet = unitScope === null ? null : new Set(deduplicateStrings(unitScope));

  const units: DashboardUnitOption[] = allUnits
    .filter((u) => allowedUnitSet === null || allowedUnitSet.has(u.code))
    .map((u) => ({
      code: u.code,
      name: u.name,
      tambon: u.tambon,
      coveredTambons: coveredTambonsByUnit.get(u.code) ?? (u.tambon ? [u.tambon] : []),
      villageCount: villageCountByUnit.get(u.code) ?? 0,
    }))
    .sort((a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.name.localeCompare(b.name, 'th'));

  let tambons: string[];
  if (tambonScope.length === 0 && allowedUnitSet === null) {
    const canonical = deduplicateStrings(allSubdistricts.map((s) => s.name_th));
    tambons =
      canonical.length > 0 ? canonical : deduplicateStrings(units.flatMap((u) => u.coveredTambons));
  } else {
    const fromUnits = deduplicateStrings(units.flatMap((u) => u.coveredTambons));
    const fromScope = deduplicateStrings(tambonScope);
    if (fromScope.length > 0 && fromUnits.length > 0) {
      const scopeSet = new Set(fromScope);
      const intersected = fromUnits.filter((t) => scopeSet.has(t));
      tambons = intersected.length > 0 ? intersected : fromUnits;
    } else {
      tambons = fromUnits.length > 0 ? fromUnits : fromScope;
    }
    const fromScreened = (screenedTambonsRes?.results ?? []) as TambonRow[];
    tambons = deduplicateStrings([...tambons, ...fromScreened.map((r) => r.tambon)]);
  }
  tambons.sort((a, b) => a.localeCompare(b, 'th'));

  return {
    budgetYear,
    tambons,
    units,
  };
}

/**
 * Pure-SQL Executive Overview aggregation across all 4 active dataset runs
 * (`NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK`) grouped by `unit_code`
 * (`GET /api/dashboard/overview`, ADR-0010).
 *
 * Strictly enforces fail-closed narrowing for both `tambonScope` and `unitScope`,
 * includes a trailing `ยังไม่ระบุหน่วยบริการ` row for district roles when unmapped rows
 * exist so table sums equal KPI totals 100%, and performs zero D1 writes.
 */
export async function queryDashboardOverview(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  } = {},
): Promise<DashboardOverviewResponse> {
  const effectiveTambons = resolveEffectiveTambonFilter(tambonScope, options.tambonFilter);
  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);

  const [metaRes, unitsRes, villagesRes] = await db.batch([
    db
      .prepare(
        "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')",
      )
      .bind(budgetYear),
    db
      .prepare(
        'SELECT code, name, tambon, active FROM units WHERE service_type != ? ORDER BY code ASC',
      )
      .bind(DISTRICT_OFFICE_SERVICE_TYPE),
    db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
  ]);

  const metaByKey = new Map<string, SyncMetaRow>();
  for (const row of (metaRes?.results ?? []) as SyncMetaRow[]) {
    metaByKey.set(row.module_key, row);
  }

  const allUnits = (unitsRes?.results ?? []) as UnitLookupRow[];
  const activeUnits = allUnits.filter((u) => Number(u.active ?? 1) === 1);
  const activeUnitCodeSet = new Set(activeUnits.map((u) => u.code));
  const activeVillages = (villagesRes?.results ?? []) as VillageLookupRow[];
  const { unitByCode, coveredTambonsByUnit, villageCountByUnit } = buildUnitDirectory(
    allUnits,
    activeVillages,
  );

  const whereTambon = buildTambonWhereClause(effectiveTambons);
  const whereScreenedTambon = buildTambonWhereClause(
    resolveScreenedTambonFilter(tambonScope, options.unitScope, options.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(effectiveUnits);

  const ncdsMeta = metaByKey.get('NCDS');
  const carbMeta = metaByKey.get('CARB');
  const waitMeta = metaByKey.get('ELDERLY_WAIT');
  const okMeta = metaByKey.get('ELDERLY_OK');

  const aggStmts: D1PreparedStatement[] = [];
  let ncdsIdx = -1;
  let carbIdx = -1;
  let waitIdx = -1;
  let okIdx = -1;

  if (ncdsMeta?.active_run_id) {
    ncdsIdx = aggStmts.length;
    aggStmts.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v1')} THEN 1 ELSE 0 END), 0) AS s1,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v2')} THEN 1 ELSE 0 END), 0) AS s2,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v3')} THEN 1 ELSE 0 END), 0) AS s3,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v4')} THEN 1 ELSE 0 END), 0) AS s4,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v5')} THEN 1 ELSE 0 END), 0) AS s5,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v6')} THEN 1 ELSE 0 END), 0) AS s6,
             COALESCE(SUM(CASE WHEN ${sqlNoneDone(['v1', 'v2', 'v3', 'v4', 'v5', 'v6'])} THEN 1 ELSE 0 END), 0) AS none_done
           FROM (
             SELECT
               unit_code,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[0]}"'), '')) AS v1,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[1]}"'), '')) AS v2,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[2]}"'), '')) AS v3,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[3]}"'), '')) AS v4,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[4]}"'), '')) AS v5,
               trim(coalesce(json_extract(record_json, '$."${NCDS_STATUS_COLUMNS[5]}"'), '')) AS v6
             FROM ncds_records
             WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
           )
           GROUP BY 1`,
        )
        .bind(budgetYear, ncdsMeta.active_run_id, ...whereTambon.params, ...whereUnit.params),
    );
  }

  if (carbMeta?.active_run_id) {
    carbIdx = aggStmts.length;
    aggStmts.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v1')} THEN 1 ELSE 0 END), 0) AS c1,
             COALESCE(SUM(CASE WHEN ${sqlColumnIsDone('v2')} THEN 1 ELSE 0 END), 0) AS c2,
             COALESCE(SUM(CASE WHEN ${sqlNoneDone(['v1', 'v2'])} THEN 1 ELSE 0 END), 0) AS none_done
           FROM (
             SELECT
               unit_code,
               trim(coalesce(json_extract(record_json, '$."${CARB_STATUS_COLUMNS[0]}"'), '')) AS v1,
               trim(coalesce(json_extract(record_json, '$."${CARB_STATUS_COLUMNS[1]}"'), '')) AS v2
             FROM carb_records
             WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
           )
           GROUP BY 1`,
        )
        .bind(budgetYear, carbMeta.active_run_id, ...whereTambon.params, ...whereUnit.params),
    );
  }

  if (waitMeta?.active_run_id) {
    waitIdx = aggStmts.length;
    aggStmts.push(
      db
        .prepare(
          `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, COUNT(*) AS total
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
           GROUP BY 1`,
        )
        .bind(budgetYear, waitMeta.active_run_id, ...whereTambon.params, ...whereUnit.params),
    );
  }

  if (okMeta?.active_run_id) {
    okIdx = aggStmts.length;
    aggStmts.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN summary_result = 'ปกติ' THEN 1 ELSE 0 END), 0) AS normal,
             COALESCE(SUM(CASE WHEN summary_result = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS risk
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ?${whereScreenedTambon.sql}${whereUnit.sql}
           GROUP BY 1`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...whereScreenedTambon.params, ...whereUnit.params),
    );
  }

  const aggResults = aggStmts.length > 0 ? await db.batch(aggStmts) : [];

  const ncdsByUnit = new Map<string, NcdsUnitAggRow>();
  if (ncdsIdx !== -1) {
    for (const r of (aggResults[ncdsIdx]?.results ?? []) as NcdsUnitAggRow[]) {
      ncdsByUnit.set(r.unit_code ?? '', r);
    }
  }

  const carbByUnit = new Map<string, CarbUnitAggRow>();
  if (carbIdx !== -1) {
    for (const r of (aggResults[carbIdx]?.results ?? []) as CarbUnitAggRow[]) {
      carbByUnit.set(r.unit_code ?? '', r);
    }
  }

  const waitByUnit = new Map<string, number>();
  if (waitIdx !== -1) {
    for (const r of (aggResults[waitIdx]?.results ?? []) as WaitUnitAggRow[]) {
      waitByUnit.set(r.unit_code ?? '', Number(r.total) || 0);
    }
  }

  const okByUnit = new Map<string, ElderlyUnitAggRow>();
  if (okIdx !== -1) {
    for (const r of (aggResults[okIdx]?.results ?? []) as ElderlyUnitAggRow[]) {
      okByUnit.set(r.unit_code ?? '', r);
    }
  }

  const effectiveUnitSet = effectiveUnits === null ? null : new Set(effectiveUnits);
  const effectiveTambonSet = effectiveTambons === null ? null : new Set(effectiveTambons);
  const failClosed =
    (effectiveUnits !== null && effectiveUnits.includes(NO_UNIT_SENTINEL)) ||
    tambonScope.includes(NO_TAMBON_SENTINEL);

  const candidateCodes = new Set<string>();
  if (!failClosed) {
    for (const u of activeUnits) {
      if (effectiveUnitSet !== null && !effectiveUnitSet.has(u.code)) continue;
      const covered = coveredTambonsByUnit.get(u.code) ?? (u.tambon ? [u.tambon] : []);
      const hasData =
        ncdsByUnit.has(u.code) ||
        carbByUnit.has(u.code) ||
        (waitByUnit.get(u.code) ?? 0) > 0 ||
        okByUnit.has(u.code);
      if (
        effectiveTambonSet === null ||
        hasData ||
        covered.some((t) => effectiveTambonSet.has(t))
      ) {
        candidateCodes.add(u.code);
      }
    }
    // Include any non-empty unit_code present in data even if unit metadata was later deactivated
    for (const code of [
      ...ncdsByUnit.keys(),
      ...carbByUnit.keys(),
      ...waitByUnit.keys(),
      ...okByUnit.keys(),
    ]) {
      if (code && (effectiveUnitSet === null || effectiveUnitSet.has(code))) {
        candidateCodes.add(code);
      }
    }
  }

  // Coverage divides one dataset by both: with only one of them it would read as 0% or 100%
  const hasElderlyPair = Boolean(waitMeta?.active_run_id && okMeta?.active_run_id);
  const elderlyCoverageOf = (screened: number, target: number) =>
    hasElderlyPair ? percentOrNull(screened, target) : null;

  const buildUnitRow = (code: string, isUnmapped: boolean): DashboardOverviewUnitRow => {
    const meta = unitByCode.get(code);
    const ncds = ncdsByUnit.get(code);
    const carb = carbByUnit.get(code);
    const ok = okByUnit.get(code);
    const elderlyWait = waitByUnit.get(code) ?? 0;

    const ncdsTotal = Number(ncds?.total) || 0;
    const ncdsDone = ncdsDoneCounts(ncds);

    const carbTotal = Number(carb?.total) || 0;
    const carbDone = carbDoneCounts(carb);

    const elderlyScreened = Number(ok?.total) || 0;
    const elderlyNormal = Number(ok?.normal) || 0;
    const elderlyRisk = Number(ok?.risk) || 0;
    const elderlyTarget = elderlyScreened + elderlyWait;

    return {
      unitCode: code,
      unitName: isUnmapped ? UNMAPPED_UNIT_LABEL : (meta?.name ?? code),
      tambon: isUnmapped ? '' : (meta?.tambon ?? ''),
      coveredTambons: isUnmapped
        ? []
        : (coveredTambonsByUnit.get(code) ?? (meta?.tambon ? [meta.tambon] : [])),
      villageCount: isUnmapped ? 0 : (villageCountByUnit.get(code) ?? 0),
      ncdsTotal,
      ncdsAvgPercent: averagePercentOrNull(ncdsDone, ncdsTotal),
      ncdsDone,
      ncdsNotStarted: Number(ncds?.none_done) || 0,
      carbTotal,
      carbAvgPercent: averagePercentOrNull(carbDone, carbTotal),
      carbDone,
      carbNotStarted: Number(carb?.none_done) || 0,
      elderlyScreened,
      elderlyNormal,
      elderlyRisk,
      elderlyWait,
      elderlyCoveragePercent: elderlyCoverageOf(elderlyScreened, elderlyTarget),
      elderlyRiskPercent: percentOrNull(elderlyRisk, elderlyScreened),
      ...(isUnmapped ? { isUnmapped: true } : {}),
    };
  };

  const activeRows = Array.from(candidateCodes)
    .map((code) => buildUnitRow(code, false))
    .sort((a, b) => {
      const avgA = averageOfAvailable(a);
      const avgB = averageOfAvailable(b);
      if (avgA === null || avgB === null) {
        if (avgA !== avgB) return avgA === null ? 1 : -1;
      } else if (avgA !== avgB) {
        return avgA - avgB;
      }
      return a.unitName.localeCompare(b.unitName, 'th');
    });

  const hasUnmappedData =
    !failClosed &&
    effectiveUnitSet === null &&
    ((Number(ncdsByUnit.get('')?.total) || 0) > 0 ||
      (Number(carbByUnit.get('')?.total) || 0) > 0 ||
      (waitByUnit.get('') ?? 0) > 0 ||
      (Number(okByUnit.get('')?.total) || 0) > 0);

  const units = hasUnmappedData ? [...activeRows, buildUnitRow('', true)] : activeRows;

  // Aggregate exact totals across all returned rows (including unmapped when present)
  let totalNcds = 0;
  let totalNcdsDone = ncdsDoneCounts(undefined);
  let totalNcdsNotStarted = 0;
  let totalCarb = 0;
  let totalCarbDone = carbDoneCounts(undefined);
  let totalCarbNotStarted = 0;
  let totalElderlyScreened = 0;
  let totalElderlyNormal = 0;
  let totalElderlyRisk = 0;
  let totalElderlyWait = 0;

  for (const row of units) {
    totalNcds += row.ncdsTotal;
    totalNcdsDone = addCounts(totalNcdsDone, row.ncdsDone);
    totalNcdsNotStarted += row.ncdsNotStarted;
    totalCarb += row.carbTotal;
    totalCarbDone = addCounts(totalCarbDone, row.carbDone);
    totalCarbNotStarted += row.carbNotStarted;
    totalElderlyScreened += row.elderlyScreened;
    totalElderlyNormal += row.elderlyNormal;
    totalElderlyRisk += row.elderlyRisk;
    totalElderlyWait += row.elderlyWait;
  }

  const totalVillages = activeRows
    .filter((r) => activeUnitCodeSet.has(r.unitCode))
    .reduce((sum, r) => sum + r.villageCount, 0);
  const activeUnitCount = activeRows.filter((r) => activeUnitCodeSet.has(r.unitCode)).length;

  // A module whose first sync failed has a row but no data in use, so it carries no date
  const dataDate = (meta: SyncMetaRow | undefined) =>
    meta?.active_run_id ? meta.updated_at || null : null;
  const moduleUpdatedAt = {
    ncds: dataDate(ncdsMeta),
    carb: dataDate(carbMeta),
    elderlyWait: dataDate(waitMeta),
    elderlyOk: dataDate(okMeta),
  };

  return {
    budgetYear,
    updatedAt: latestSyncDateTime(Object.values(moduleUpdatedAt)),
    moduleUpdatedAt,
    totals: {
      unitCount: activeUnitCount,
      villageCount: totalVillages,
      ncdsTotal: totalNcds,
      ncdsAvgPercent: averagePercentOrNull(totalNcdsDone, totalNcds),
      ncdsDone: totalNcdsDone,
      ncdsNotStarted: totalNcdsNotStarted,
      carbTotal: totalCarb,
      carbAvgPercent: averagePercentOrNull(totalCarbDone, totalCarb),
      carbDone: totalCarbDone,
      carbNotStarted: totalCarbNotStarted,
      elderlyScreened: totalElderlyScreened,
      elderlyNormal: totalElderlyNormal,
      elderlyRisk: totalElderlyRisk,
      elderlyWait: totalElderlyWait,
      elderlyCoveragePercent: elderlyCoverageOf(
        totalElderlyScreened,
        totalElderlyScreened + totalElderlyWait,
      ),
      elderlyRiskPercent: percentOrNull(totalElderlyRisk, totalElderlyScreened),
    },
    units,
  };
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export function formatBangkokDate(nowMs: number = Date.now()): string {
  return new Date(nowMs + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Counts behind one opened row of the Overview roster (#83): elderly backlog per village, and the
 * citizens that volunteers reported. Same scope rules as `queryDashboardOverview`; no names.
 */
export async function queryDashboardUnitDetail(
  db: D1Database,
  budgetYear: string,
  unitCode: string,
  tambonScope: readonly string[],
  options: { tambonFilter?: readonly string[]; unitScope?: readonly string[] | null } = {},
): Promise<DashboardUnitDetailResponse> {
  const whereTambon = buildTambonWhereClause(
    resolveEffectiveTambonFilter(tambonScope, options.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(resolveEffectiveUnitFilter(options.unitScope, [unitCode]));
  const activeRun =
    'sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = ?)';
  const statusStmt = (table: 'ncds_records' | 'carb_records', moduleKey: string, column: string) =>
    db
      .prepare(
        `SELECT coalesce(json_extract(record_json, '$."${column}"'), '') AS status
         FROM ${table}
         WHERE budget_year = ? AND ${activeRun}${whereTambon.sql}${whereUnit.sql}`,
      )
      .bind(budgetYear, budgetYear, moduleKey, ...whereTambon.params, ...whereUnit.params);

  const [metaRes, villageNamesRes, waitRes, ncdsRes, carbRes] = await db.batch([
    db
      .prepare(
        "SELECT module_key FROM sync_meta WHERE budget_year = ? AND module_key IN ('NCDS', 'CARB') AND active_run_id IS NOT NULL",
      )
      .bind(budgetYear),
    db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
    db
      .prepare(
        `SELECT tambon, ${SQL_WAIT_VILLAGE_NO_EXPR} AS village_no, COUNT(*) AS cnt
         FROM elderly_wait_records
         WHERE budget_year = ? AND ${activeRun}${whereTambon.sql}${whereUnit.sql}
         GROUP BY 1, 2`,
      )
      .bind(budgetYear, budgetYear, 'ELDERLY_WAIT', ...whereTambon.params, ...whereUnit.params),
    statusStmt('ncds_records', 'NCDS', NCDS_STATUS_COLUMNS[1]),
    statusStmt('carb_records', 'CARB', CARB_STATUS_COLUMNS[1]),
  ]);

  const { villageNameByKey } = buildUnitDirectory(
    [],
    (villageNamesRes?.results ?? []) as VillageLookupRow[],
  );
  const synced = new Set(
    ((metaRes?.results ?? []) as Array<{ module_key: string }>).map((r) => r.module_key),
  );
  const sumCitizens = (moduleKey: string, result: D1Result | undefined) =>
    synced.has(moduleKey)
      ? ((result?.results ?? []) as Array<{ status: string }>).reduce(
          (sum, r) => sum + (readStatusHeadCount(r.status) ?? 0),
          0,
        )
      : null;

  const waitVillages = ((waitRes?.results ?? []) as WaitVillageCountSqlRow[])
    .map((r) => {
      const tambon = (r.tambon ?? '').trim();
      const villageNo = normalizeVillageNo(r.village_no);
      return {
        tambon,
        villageNo,
        villageName:
          villageNo === null ? '' : (villageNameByKey.get(`${tambon}|${villageNo}`) ?? ''),
        count: Number(r.cnt) || 0,
      };
    })
    .sort(
      (a, b) =>
        Number(a.villageNo === null) - Number(b.villageNo === null) ||
        b.count - a.count ||
        a.tambon.localeCompare(b.tambon, 'th') ||
        (a.villageNo ?? 0) - (b.villageNo ?? 0),
    );

  return {
    budgetYear,
    unitCode,
    waitVillages,
    citizensScreened: sumCitizens('NCDS', ncdsRes),
    citizensInvited: sumCitizens('CARB', carbRes),
  };
}

/** Citizens that volunteers reported in the data in use, per counted service unit. */
async function queryCitizensByUnit(
  db: D1Database,
  budgetYear: string,
  moduleKey: 'NCDS' | 'CARB',
): Promise<Map<string, number>> {
  const [table, column] =
    moduleKey === 'NCDS'
      ? ['ncds_records', NCDS_STATUS_COLUMNS[1]]
      : ['carb_records', CARB_STATUS_COLUMNS[1]];
  const rows = await db
    .prepare(
      `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code,
              coalesce(json_extract(record_json, '$."${column}"'), '') AS status
       FROM ${table}
       WHERE budget_year = ?
         AND sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = ?)`,
    )
    .bind(budgetYear, budgetYear, moduleKey)
    .all<{ unit_code: string; status: string }>();

  const byUnit = new Map<string, number>();
  for (const row of rows.results) {
    const code = row.unit_code ?? '';
    byUnit.set(code, (byUnit.get(code) ?? 0) + (readStatusHeadCount(row.status) ?? 0));
  }
  return byUnit;
}

/**
 * Captures (or idempotently updates) today's `Asia/Bangkok` daily progress snapshot
 * for every active service unit (plus optional unmapped row) in `budgetYear`
 * (`unit_progress_snapshots`, ADR-0012, zero PII).
 */
export async function captureDailyProgressSnapshot(
  db: D1Database,
  budgetYear: string,
  nowMs: number = Date.now(),
  options?: { skipIfExistsForDate?: boolean },
): Promise<{ snapshotDate: string; unitCount: number; skipped?: boolean }> {
  const validYear = normalizeBudgetYear(budgetYear);
  if (!validYear) {
    throw new Error('Invalid budgetYear for daily progress snapshot');
  }

  const snapshotDate = formatBangkokDate(nowMs);

  if (options?.skipIfExistsForDate) {
    const existing = await db
      .prepare(
        'SELECT 1 AS present FROM unit_progress_snapshots WHERE budget_year = ? AND snapshot_date = ? LIMIT 1',
      )
      .bind(validYear, snapshotDate)
      .first<{ present: number }>();
    if (existing) {
      return { snapshotDate, unitCount: 0, skipped: true };
    }
  }

  const overview = await queryDashboardOverview(db, validYear, [], {});

  if (overview.units.length === 0) {
    return { snapshotDate, unitCount: 0 };
  }

  const [screenedByUnit, invitedByUnit] = await Promise.all([
    queryCitizensByUnit(db, validYear, 'NCDS'),
    queryCitizensByUnit(db, validYear, 'CARB'),
  ]);

  const presentCodes = overview.units.map((u) => u.unitCode);
  const placeholders = presentCodes.map(() => '?').join(', ');
  const pruneStaleStmt = db
    .prepare(
      `DELETE FROM unit_progress_snapshots
       WHERE budget_year = ? AND snapshot_date = ? AND unit_code NOT IN (${placeholders})`,
    )
    .bind(validYear, snapshotDate, ...presentCodes);

  const upsertStmts = overview.units.map((u) => {
    // A job without rows leaves its counts NULL, so "no data" stays distinct from "nobody yet"
    const ncdsCount = (count: number | undefined) => (u.ncdsTotal > 0 ? (count ?? 0) : null);
    const carbCount = (count: number | undefined) => (u.carbTotal > 0 ? (count ?? 0) : null);
    const metrics: Record<string, number | null> = {
      ncds_total: u.ncdsTotal,
      // The percent columns are NOT NULL; a zero total beside them marks "no data"
      ncds_avg_percent: u.ncdsAvgPercent ?? 0,
      ncds_done_self_screen: ncdsCount(u.ncdsDone[0]),
      ncds_done_citizen_screen: ncdsCount(u.ncdsDone[1]),
      ncds_done_advice: ncdsCount(u.ncdsDone[2]),
      ncds_done_osk: ncdsCount(u.ncdsDone[3]),
      ncds_done_home_visit: ncdsCount(u.ncdsDone[4]),
      ncds_done_campaign: ncdsCount(u.ncdsDone[5]),
      ncds_not_started: ncdsCount(u.ncdsNotStarted),
      ncds_citizens_screened: ncdsCount(screenedByUnit.get(u.unitCode)),
      carb_total: u.carbTotal,
      carb_avg_percent: u.carbAvgPercent ?? 0,
      carb_done_self: carbCount(u.carbDone[0]),
      carb_done_invite: carbCount(u.carbDone[1]),
      carb_not_started: carbCount(u.carbNotStarted),
      carb_citizens_invited: carbCount(invitedByUnit.get(u.unitCode)),
      elderly_screened: u.elderlyScreened,
      elderly_normal: u.elderlyNormal,
      elderly_risk: u.elderlyRisk,
      elderly_wait: u.elderlyWait,
      elderly_coverage_percent: u.elderlyCoveragePercent ?? 0,
      elderly_risk_percent: u.elderlyRiskPercent ?? 0,
    };
    const columns = Object.keys(metrics);
    return db
      .prepare(
        `INSERT INTO unit_progress_snapshots (
           budget_year, snapshot_date, unit_code, ${columns.join(', ')}, captured_at
         ) VALUES (?, ?, ?, ${columns.map(() => '?').join(', ')}, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
         ON CONFLICT(budget_year, snapshot_date, unit_code) DO UPDATE SET
           ${columns.map((column) => `${column} = excluded.${column}`).join(', ')},
           captured_at = excluded.captured_at`,
      )
      .bind(validYear, snapshotDate, u.unitCode, ...Object.values(metrics));
  });

  await db.batch([pruneStaleStmt, ...upsertStmts]);
  return { snapshotDate, unitCount: overview.units.length };
}

/**
 * Queries weighted daily progress trend points from `unit_progress_snapshots`
 * (`GET /api/dashboard/trends`, ADR-0012), strictly enforcing fail-closed
 * tambon/unit narrowing and excluding unmapped `unit_code = ''` rows for
 * non-district roles.
 */
export async function queryDashboardTrends(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: {
    days: 30 | 90 | 365;
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
    nowMs?: number;
  },
): Promise<DashboardTrendsResponse> {
  const days = options.days;
  const effectiveTambons = resolveEffectiveTambonFilter(tambonScope, options.tambonFilter);
  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);

  const failClosed =
    (effectiveTambons !== null && effectiveTambons.includes(NO_TAMBON_SENTINEL)) ||
    (effectiveUnits !== null && effectiveUnits.includes(NO_UNIT_SENTINEL));

  if (failClosed) {
    return { budgetYear, days, points: [] };
  }

  let scopedUnitCodes: string[] | null = effectiveUnits;

  // Only resolve tambon -> unit_code mapping when an explicit tambonFilter is applied
  // or when unitScope is unconstrained (district roles / legacy tambon-only scope).
  const needsTambonUnitLookup =
    effectiveTambons !== null &&
    ((options.tambonFilter?.length ?? 0) > 0 ||
      options.unitScope === null ||
      options.unitScope === undefined);

  if (needsTambonUnitLookup) {
    const [unitsRes, villagesRes] = await db.batch([
      db.prepare('SELECT code, name, tambon FROM units WHERE active = 1 ORDER BY code ASC'),
      db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
    ]);
    const activeUnits = (unitsRes?.results ?? []) as UnitLookupRow[];
    const activeVillages = (villagesRes?.results ?? []) as VillageLookupRow[];
    const { coveredTambonsByUnit } = buildUnitDirectory(activeUnits, activeVillages);
    const tambonSet = new Set(effectiveTambons);

    const tambonUnitCodes = activeUnits
      .filter((u) => {
        const covered = coveredTambonsByUnit.get(u.code) ?? (u.tambon ? [u.tambon] : []);
        return covered.some((t) => tambonSet.has(t));
      })
      .map((u) => u.code);

    if (scopedUnitCodes === null) {
      scopedUnitCodes = tambonUnitCodes;
    } else {
      const allowedSet = new Set(scopedUnitCodes);
      scopedUnitCodes = tambonUnitCodes.filter((code) => allowedSet.has(code));
    }

    if (scopedUnitCodes.length === 0) {
      return { budgetYear, days, points: [] };
    }
  }

  const whereUnit = buildUnitWhereClause(scopedUnitCodes);
  const dateClause = days < 365 ? ' AND snapshot_date >= ?' : '';
  const nowMs = options.nowMs ?? Date.now();
  const dateParams = days < 365 ? [formatBangkokDate(nowMs - (days - 1) * 86_400_000)] : [];

  const rows = await db
    .prepare(
      `SELECT
         snapshot_date,
         COALESCE(SUM(ncds_total), 0) AS ncds_total,
         COALESCE(SUM(ncds_avg_percent * ncds_total), 0) AS ncds_weighted,
         COALESCE(SUM(carb_total), 0) AS carb_total,
         COALESCE(SUM(carb_avg_percent * carb_total), 0) AS carb_weighted,
         COALESCE(SUM(elderly_screened), 0) AS elderly_screened,
         COALESCE(SUM(elderly_normal), 0) AS elderly_normal,
         COALESCE(SUM(elderly_risk), 0) AS elderly_risk,
         COALESCE(SUM(elderly_wait), 0) AS elderly_wait
       FROM unit_progress_snapshots
       WHERE budget_year = ?${whereUnit.sql}${dateClause}
       GROUP BY snapshot_date
       ORDER BY snapshot_date ASC`,
    )
    .bind(budgetYear, ...whereUnit.params, ...dateParams)
    .all<TrendAggSqlRow>();

  const points: DashboardTrendPoint[] = rows.results.map((r) => {
    const ncdsTotal = Number(r.ncds_total) || 0;
    const carbTotal = Number(r.carb_total) || 0;
    const elderlyScreened = Number(r.elderly_screened) || 0;
    const elderlyNormal = Number(r.elderly_normal) || 0;
    const elderlyRisk = Number(r.elderly_risk) || 0;
    const elderlyWait = Number(r.elderly_wait) || 0;

    return {
      date: r.snapshot_date,
      ncdsTotal,
      ncdsAvgPercent: ncdsTotal > 0 ? round1((Number(r.ncds_weighted) || 0) / ncdsTotal) : null,
      carbTotal,
      carbAvgPercent: carbTotal > 0 ? round1((Number(r.carb_weighted) || 0) / carbTotal) : null,
      elderlyScreened,
      elderlyNormal,
      elderlyRisk,
      elderlyWait,
      elderlyCoveragePercent: percentOrNull(elderlyScreened, elderlyScreened + elderlyWait),
      elderlyRiskPercent: percentOrNull(elderlyRisk, elderlyScreened),
    };
  });

  return {
    budgetYear,
    days,
    points,
  };
}

/** The NCDs rows stay usable when the registry cannot be read, so a failure only drops the counts. */
async function loadVolunteerCare(
  db: D1Database,
  budgetYear: string,
  runId: string,
  rows: readonly RecordJsonRow[],
  unitScope: readonly string[] | null,
): Promise<Pick<NcdsResponse, 'care' | 'careStatus'>> {
  const volunteers = rows.map((row) => {
    // Names are matched as stored; what the reader sees is masked separately
    const source = parseAndSanitizeRecord(row.record_json, false);
    return {
      unitCode: row.unit_code ?? '',
      name: `${source['คำนำหน้า'] ?? ''}${source['ชื่อ-นามสกุล'] ?? ''}`,
      hasAdvised: isStatusDone(source[NCDS_STATUS_COLUMNS[2]]),
      hasBuiltOsk: isStatusDone(source[NCDS_STATUS_COLUMNS[3]]),
      hasVisitedHomes: isStatusDone(source[NCDS_STATUS_COLUMNS[4]]),
    };
  });
  try {
    const care = await queryVolunteerCare(db, budgetYear, runId, volunteers, unitScope);
    return { care, careStatus: care ? 'ok' : 'empty' };
  } catch (err) {
    console.error('[ncds] volunteer care skipped:', err instanceof Error ? err.message : 'unknown');
    return { care: null, careStatus: 'failed' };
  }
}

/**
 * Queries active `ncds_records` for `budgetYear` pinned to `sync_meta.active_run_id`,
 * scoped strictly by `scope` (and `unitScope` / optional UI `tambonFilter` & `unitFilter`),
 * with server-side PDPA `maskName()` applied to whitelisted name columns when `maskNames`
 * is true.
 */
export async function queryNcdsRecords(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    maskNames: boolean;
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
    /** Adds counts of the people whom each volunteer looks after (ADR-0017). */
    withCare?: boolean;
  },
): Promise<NcdsResponse> {
  const meta = await db
    .prepare(
      "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key = 'NCDS'",
    )
    .bind(budgetYear)
    .first<SyncMetaRow>();

  if (!meta?.active_run_id) {
    return {
      budgetYear,
      updatedAt: meta?.updated_at ?? '-',
      lastStatus: meta?.last_status ?? 'unknown',
      total: 0,
      records: [],
      ...(options.withCare ? { care: null, careStatus: 'empty' as const } : {}),
    };
  }

  const effectiveScope = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);
  const whereTambon = buildTambonWhereClause(effectiveScope);
  const whereUnit = buildUnitWhereClause(effectiveUnits);

  const [rowsRes, unitsRes] = await db.batch([
    db
      .prepare(
        `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, record_json
         FROM ncds_records
         WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
         ORDER BY row_index ASC`,
      )
      .bind(budgetYear, meta.active_run_id, ...whereTambon.params, ...whereUnit.params),
    db.prepare(NAMED_UNITS_SQL),
  ]);

  // The stored record keeps the affiliation as the source wrote it; readers see who counts it
  const { officeNames, hospital } = resolveDistrictOffice(
    (unitsRes?.results ?? []) as NamedUnitRow[],
  );

  const rows = (rowsRes?.results ?? []) as RecordJsonRow[];
  const records = rows.map((row) => {
    const sanitized = parseAndSanitizeRecord(row.record_json, options.maskNames);
    if (officeNames.has(String(sanitized[UNIT_NAME_COLUMN] ?? '').trim())) {
      sanitized[UNIT_NAME_COLUMN] =
        hospital && row.unit_code === hospital.code ? hospital.name : UNMAPPED_UNIT_LABEL;
    }
    if (row.unit_code) {
      sanitized.unit_code = row.unit_code;
    }
    return sanitized;
  });

  return {
    budgetYear,
    updatedAt: meta.updated_at,
    lastStatus: meta.last_status,
    total: records.length,
    records,
    ...(options.withCare
      ? await loadVolunteerCare(db, budgetYear, meta.active_run_id, rows, effectiveUnits)
      : {}),
  };
}

/**
 * How the fiscal year before `budgetYear` ended for the volunteers in scope, and what those who
 * did all six items then have done since. Names are compared here and never returned.
 */
export async function queryNcdsLastYear(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  },
): Promise<NcdsLastYearResponse> {
  const lastYear = String(Number(budgetYear) - 1);
  const runs = await db
    .prepare(
      "SELECT budget_year, active_run_id FROM sync_meta WHERE module_key = 'NCDS' AND budget_year IN (?, ?)",
    )
    .bind(budgetYear, lastYear)
    .all<{ budget_year: string; active_run_id: string | null }>();
  const runOf = (year: string) =>
    runs.results.find((r) => r.budget_year === year)?.active_run_id ?? '';
  if (!runOf(lastYear)) return { budgetYear, lastYear: null };

  const whereTambon = buildTambonWhereClause(
    resolveEffectiveTambonFilter(scope, options.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(
    resolveEffectiveUnitFilter(options.unitScope, options.unitFilter),
  );
  const rows = await db
    .prepare(
      `SELECT budget_year, ${SQL_COUNTED_UNIT_CODE} AS unit_code, record_json
       FROM ncds_records
       WHERE sync_run_id IN (?, ?)${whereTambon.sql}${whereUnit.sql}`,
    )
    .bind(runOf(budgetYear), runOf(lastYear), ...whereTambon.params, ...whereUnit.params)
    .all<RecordJsonRow & { budget_year: string }>();

  let total = 0;
  let complete = 0;
  const itemsDone = NCDS_STATUS_COLUMNS.map(() => 0);
  const lastYearRecords: GenericRecord[] = [];
  // Two volunteers of one name in one unit are counted together, so none is counted twice.
  // The prefix is left out: it changes from one year to the next more often than the name does.
  const byName = new Map<string, { complete: number; listed: number; notStarted: number }>();
  for (const row of rows.results) {
    const record = parseAndSanitizeRecord(row.record_json, false);
    const items = readNcdsItems(record);
    const stage = getNcdsStage(items);
    const name = String(record['ชื่อ-นามสกุล'] ?? '').replace(/\s+/g, '');
    const key = `${row.unit_code}|${name}`;
    const person = byName.get(key) ?? { complete: 0, listed: 0, notStarted: 0 };
    if (name) byName.set(key, person);

    if (row.budget_year === lastYear) {
      total += 1;
      lastYearRecords.push(record);
      items.forEach((done, i) => {
        if (done) itemsDone[i] = (itemsDone[i] ?? 0) + 1;
      });
      if (stage === 'complete') {
        complete += 1;
        person.complete += 1;
      }
    } else {
      person.listed += 1;
      if (stage === 'notStarted') person.notStarted += 1;
    }
  }
  if (total === 0) return { budgetYear, lastYear: null };

  let completeStillListed = 0;
  let completeNotStarted = 0;
  for (const person of byName.values()) {
    completeStillListed += Math.min(person.complete, person.listed);
    completeNotStarted += Math.min(person.complete, person.notStarted);
  }
  return {
    budgetYear,
    lastYear: {
      budgetYear: lastYear,
      total,
      itemsDone,
      citizens: countByCitizensScreened(lastYearRecords),
      complete,
      completeStillListed,
      completeNotStarted,
    },
  };
}

function buildEmptyDimCounts(): ElderlyScreenedSummary['dimCounts'] {
  const dimCounts: ElderlyScreenedSummary['dimCounts'] = {};
  for (const key of ELDERLY_DIM_KEYS) {
    dimCounts[key] = { total: 0, risk: 0 };
  }
  return dimCounts;
}

function mapTotalsRowToDimCounts(
  row: ElderlySummaryTotalsRow | undefined,
): ElderlyScreenedSummary['dimCounts'] {
  if (!row) return buildEmptyDimCounts();
  return {
    [ELDERLY_DIM_KEYS[0]]: { total: Number(row.dim1_total) || 0, risk: Number(row.dim1_risk) || 0 },
    [ELDERLY_DIM_KEYS[1]]: { total: Number(row.dim2_total) || 0, risk: Number(row.dim2_risk) || 0 },
    [ELDERLY_DIM_KEYS[2]]: { total: Number(row.dim3_total) || 0, risk: Number(row.dim3_risk) || 0 },
    [ELDERLY_DIM_KEYS[3]]: { total: Number(row.dim4_total) || 0, risk: Number(row.dim4_risk) || 0 },
    [ELDERLY_DIM_KEYS[4]]: { total: Number(row.dim5_total) || 0, risk: Number(row.dim5_risk) || 0 },
    [ELDERLY_DIM_KEYS[5]]: { total: Number(row.dim6_total) || 0, risk: Number(row.dim6_risk) || 0 },
    [ELDERLY_DIM_KEYS[6]]: { total: Number(row.dim7_total) || 0, risk: Number(row.dim7_risk) || 0 },
    [ELDERLY_DIM_KEYS[7]]: { total: Number(row.dim8_total) || 0, risk: Number(row.dim8_risk) || 0 },
    [ELDERLY_DIM_KEYS[8]]: { total: Number(row.dim9_total) || 0, risk: Number(row.dim9_risk) || 0 },
  };
}

/**
 * Queries the lightweight Elderly dashboard overview (`wait` summary counts, `screened.summary`,
 * `allTambons`) in a single batched D1 round-trip after metadata lookup (ADR-0011):
 * - `wait` returns pure-SQL grouped totals with `records: []` (raw rows load lazily via `/api/elderly/wait`)
 * - `screened.summary` (`normal`, `risk`, per-`tambons`, per-`units`, 9-dimension `dimCounts`) is computed
 *   in pure SQL `GROUP BY` respecting both `scope` and optional UI `tambonFilter`/`unitFilter`
 * - `allTambons` is derived from active `elderly_ok_records` respecting `scope` ONLY
 *   (before UI `tambonFilter`) so dropdown choices remain populated.
 */
export async function queryElderlyOverview(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  },
): Promise<ElderlyJsonResponse> {
  const metaRows = await db
    .prepare(
      "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key IN ('ELDERLY_WAIT', 'ELDERLY_OK')",
    )
    .bind(budgetYear)
    .all<SyncMetaRow>();

  const metaByKey = new Map<string, SyncMetaRow>();
  for (const row of metaRows.results) {
    metaByKey.set(row.module_key, row);
  }

  const waitMeta = metaByKey.get('ELDERLY_WAIT');
  const okMeta = metaByKey.get('ELDERLY_OK');

  const effectiveFilter = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const effectiveUnitFilter = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);

  const effectiveWhere = buildTambonWhereClause(effectiveFilter);
  const screenedScopeWhere = buildTambonWhereClause(
    resolveScreenedTambonFilter(scope, options.unitScope),
  );
  const screenedWhere = buildTambonWhereClause(
    resolveScreenedTambonFilter(scope, options.unitScope, options.tambonFilter),
  );
  const scopeUnitWhere = buildUnitWhereClause(options.unitScope);
  const unitWhere = buildUnitWhereClause(effectiveUnitFilter);

  const batchStmts: D1PreparedStatement[] = [];
  const unitsLookupIdx = batchStmts.length;
  batchStmts.push(db.prepare('SELECT code, name, tambon FROM units ORDER BY code ASC'));

  let waitIdx = -1;
  let allTambonsIdx = -1;
  let totalsIdx = -1;
  let perTambonIdx = -1;
  let perUnitIdx = -1;

  if (waitMeta?.active_run_id) {
    waitIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, COUNT(*) AS total
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${effectiveWhere.sql}${unitWhere.sql}
           GROUP BY 1`,
        )
        .bind(budgetYear, waitMeta.active_run_id, ...effectiveWhere.params, ...unitWhere.params),
    );
  }

  if (okMeta?.active_run_id) {
    allTambonsIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT DISTINCT tambon
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ? AND tambon != ''${screenedScopeWhere.sql}${scopeUnitWhere.sql}
           ORDER BY tambon ASC`,
        )
        .bind(
          budgetYear,
          okMeta.active_run_id,
          ...screenedScopeWhere.params,
          ...scopeUnitWhere.params,
        ),
    );

    totalsIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN summary_result = 'ปกติ' THEN 1 ELSE 0 END), 0) AS normal,
             COALESCE(SUM(CASE WHEN summary_result = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS risk,
             COALESCE(SUM(CASE WHEN dim1 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim1_total,
             COALESCE(SUM(CASE WHEN dim1 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim1_risk,
             COALESCE(SUM(CASE WHEN dim2 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim2_total,
             COALESCE(SUM(CASE WHEN dim2 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim2_risk,
             COALESCE(SUM(CASE WHEN dim3 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim3_total,
             COALESCE(SUM(CASE WHEN dim3 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim3_risk,
             COALESCE(SUM(CASE WHEN dim4 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim4_total,
             COALESCE(SUM(CASE WHEN dim4 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim4_risk,
             COALESCE(SUM(CASE WHEN dim5 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim5_total,
             COALESCE(SUM(CASE WHEN dim5 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim5_risk,
             COALESCE(SUM(CASE WHEN dim6 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim6_total,
             COALESCE(SUM(CASE WHEN dim6 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim6_risk,
             COALESCE(SUM(CASE WHEN dim7 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim7_total,
             COALESCE(SUM(CASE WHEN dim7 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim7_risk,
             COALESCE(SUM(CASE WHEN dim8 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim8_total,
             COALESCE(SUM(CASE WHEN dim8 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim8_risk,
             COALESCE(SUM(CASE WHEN dim9 IN ('ปกติ', 'เสี่ยง') THEN 1 ELSE 0 END), 0) AS dim9_total,
             COALESCE(SUM(CASE WHEN dim9 = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS dim9_risk
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ?${screenedWhere.sql}${unitWhere.sql}`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...screenedWhere.params, ...unitWhere.params),
    );

    perTambonIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT
             tambon AS name,
             COALESCE(SUM(CASE WHEN summary_result = 'ปกติ' THEN 1 ELSE 0 END), 0) AS normal,
             COALESCE(SUM(CASE WHEN summary_result = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS risk
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ?${screenedWhere.sql}${unitWhere.sql}
           GROUP BY tambon
           ORDER BY tambon ASC`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...screenedWhere.params, ...unitWhere.params),
    );

    perUnitIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN summary_result = 'ปกติ' THEN 1 ELSE 0 END), 0) AS normal,
             COALESCE(SUM(CASE WHEN summary_result = 'เสี่ยง' THEN 1 ELSE 0 END), 0) AS risk
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ?${screenedWhere.sql}${unitWhere.sql}
           GROUP BY 1`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...screenedWhere.params, ...unitWhere.params),
    );
  }

  const batchResults = batchStmts.length > 0 ? await db.batch(batchStmts) : [];
  const unitRows = (batchResults[unitsLookupIdx]?.results ?? []) as UnitLookupRow[];
  const unitByCode = new Map<string, UnitLookupRow>();
  for (const u of unitRows) {
    unitByCode.set(u.code, u);
  }

  const waitCountByUnit = new Map<string, number>();
  let waitTotal = 0;

  let wait: ElderlyWaitResponse;
  if (waitMeta?.active_run_id && waitIdx !== -1) {
    const waitAggRows = (batchResults[waitIdx]?.results ?? []) as WaitUnitAggRow[];
    for (const row of waitAggRows) {
      const cnt = Number(row.total) || 0;
      const uCode = row.unit_code ?? '';
      waitCountByUnit.set(uCode, (waitCountByUnit.get(uCode) ?? 0) + cnt);
      waitTotal += cnt;
    }
    wait = {
      updatedAt: waitMeta.updated_at,
      lastStatus: waitMeta.last_status,
      total: waitTotal,
      // Lightweight overview (ADR-0011): raw rows are loaded lazily via GET /api/elderly/wait
      records: [],
    };
  } else {
    wait = {
      updatedAt: waitMeta?.updated_at ?? '-',
      lastStatus: waitMeta?.last_status ?? 'unknown',
      total: 0,
      records: [],
    };
  }

  let allTambons: string[] = [];
  let screened: ElderlyScreenedResponse;

  if (
    okMeta?.active_run_id &&
    allTambonsIdx !== -1 &&
    totalsIdx !== -1 &&
    perTambonIdx !== -1 &&
    perUnitIdx !== -1
  ) {
    const tambonRows = (batchResults[allTambonsIdx]?.results ?? []) as TambonRow[];
    allTambons = deduplicateStrings(tambonRows.map((r) => r.tambon));
    allTambons.sort();

    const totalsRow = (batchResults[totalsIdx]?.results?.[0] ?? undefined) as
      ElderlySummaryTotalsRow | undefined;
    const perTambonRows = (batchResults[perTambonIdx]?.results ?? []) as ElderlyTambonAggRow[];
    const perUnitRows = (batchResults[perUnitIdx]?.results ?? []) as ElderlyUnitAggRow[];

    const tambons = perTambonRows
      .map((row) => ({
        name: row.name,
        normal: Number(row.normal) || 0,
        risk: Number(row.risk) || 0,
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    const okByUnit = new Map<string, ElderlyUnitAggRow>();
    for (const r of perUnitRows) {
      okByUnit.set(r.unit_code ?? '', r);
    }

    const unitCodesInData = new Set<string>([...okByUnit.keys(), ...waitCountByUnit.keys()]);
    const mappedUnits: ElderlyScreenedUnitStat[] = [];
    let unmappedUnit: ElderlyScreenedUnitStat | null = null;

    for (const code of unitCodesInData) {
      const ok = okByUnit.get(code);
      const screenedCnt = Number(ok?.total) || 0;
      const normalCnt = Number(ok?.normal) || 0;
      const riskCnt = Number(ok?.risk) || 0;
      const waitCnt = waitCountByUnit.get(code) ?? 0;
      if (screenedCnt === 0 && waitCnt === 0) continue;

      if (code === '') {
        unmappedUnit = {
          unitCode: '',
          unitName: UNMAPPED_UNIT_LABEL,
          tambon: '',
          screened: screenedCnt,
          normal: normalCnt,
          risk: riskCnt,
          wait: waitCnt,
          coveragePercent: percent1(screenedCnt, screenedCnt + waitCnt),
          riskPercent: percent1(riskCnt, screenedCnt),
          isUnmapped: true,
        };
      } else {
        const meta = unitByCode.get(code);
        mappedUnits.push({
          unitCode: code,
          unitName: meta?.name ?? code,
          tambon: meta?.tambon ?? '',
          screened: screenedCnt,
          normal: normalCnt,
          risk: riskCnt,
          wait: waitCnt,
          coveragePercent: percent1(screenedCnt, screenedCnt + waitCnt),
          riskPercent: percent1(riskCnt, screenedCnt),
        });
      }
    }

    mappedUnits.sort(
      (a, b) => a.coveragePercent - b.coveragePercent || a.unitName.localeCompare(b.unitName, 'th'),
    );
    const units = unmappedUnit ? [...mappedUnits, unmappedUnit] : mappedUnits;

    const summary: ElderlyScreenedSummary = {
      normal: Number(totalsRow?.normal) || 0,
      risk: Number(totalsRow?.risk) || 0,
      tambons,
      units,
      dimCounts: mapTotalsRowToDimCounts(totalsRow),
    };

    screened = {
      total: Number(totalsRow?.total) || 0,
      updatedAt: okMeta.updated_at,
      lastStatus: okMeta.last_status,
      summary,
    };
  } else {
    screened = {
      total: 0,
      updatedAt: okMeta?.updated_at ?? '-',
      lastStatus: okMeta?.last_status ?? 'unknown',
      summary: null,
    };
  }

  return {
    budgetYear,
    wait,
    screened,
    allTambons,
  };
}

const THAI_PREFIX_RE = /^(?:นางสาว|เด็กหญิง|เด็กชาย|น\.ส\.|นาง|นาย)\s*/;

export function normalizeScreenerName(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function stripThaiPrefix(name: string): string {
  return normalizeScreenerName(name).replace(THAI_PREFIX_RE, '').trim();
}

/**
 * Imports a domain-separated HMAC-SHA-256 key from a Worker secret so opaque
 * `screenerHash` tokens cannot be offline brute-forced against masked names.
 */
export async function importScreenerHmacKey(secret: string): Promise<CryptoKey> {
  return importOpaqueKeySecret('elderly-screener-hash-v1', secret);
}

/**
 * Computes an opaque 32-hex keyed HMAC-SHA-256 lookup token for `(unitCode, rawScreenerName)`.
 * Lets a user filter/export a single volunteer's waiting-list worksheet via `?screenerHash=`
 * without a volunteer's name in a query URL (ADR-0011, ADR-0019).
 */
export async function computeScreenerHash(
  unitCode: string,
  rawScreenerName: string,
  hmacKey: CryptoKey,
): Promise<string> {
  return computeOpaqueKey(`${unitCode}|${normalizeScreenerName(rawScreenerName)}`, hmacKey);
}

export const SQL_WAIT_VILLAGE_NO_EXPR =
  "CAST(ltrim(replace(coalesce(json_extract(record_json, '$.\"หมู่ที่\"'), ''), '''', ''), '0') AS INTEGER)";

export function formatShortUnitForSearch(name: string): string {
  return name
    .replace(/โรงพยาบาลส่งเสริมสุขภาพตำบล/g, 'รพ.สต.')
    .replace(/โรงพยาบาล/g, 'รพ.')
    .trim()
    .toLowerCase();
}

/** A row of the waiting list as its lists, work sheets and Excel files show it. */
export function enrichWaitRecord(
  row: Pick<WaitRecordJsonRow, 'unit_code' | 'tambon' | 'record_json'>,
  maskNames: boolean,
  unitNameOf: (unitCode: string) => string | undefined,
  villageNameOf: (tambon: string, villageNo: number) => string | undefined,
): GenericRecord {
  const sanitized = parseAndSanitizeRecord(row.record_json, maskNames);
  const uCode = row.unit_code ?? '';
  if (uCode) {
    sanitized.unit_code = uCode;
    const unitName = unitNameOf(uCode);
    if (unitName) {
      sanitized['หน่วยบริการ'] = unitName;
    }
  }
  const vNo = normalizeVillageNo(sanitized['หมู่ที่']);
  const tambonName = String(sanitized['ตำบล'] ?? row.tambon ?? '').trim();
  if (vNo !== null && tambonName) {
    const villageName = villageNameOf(tambonName, vNo);
    if (villageName) {
      sanitized['ชื่อหมู่บ้าน'] = villageName;
    }
  }
  return sanitized;
}

export function parseVillageFilterKey(
  raw: string | undefined,
): { tambon: string; villageNo: number } | null {
  if (!raw) return null;
  const idx = raw.lastIndexOf('|');
  if (idx <= 0) return null;
  const tambon = raw.slice(0, idx).trim();
  const vNo = normalizeVillageNo(raw.slice(idx + 1));
  if (!tambon || vNo === null) return null;
  return { tambon, villageNo: vNo };
}

/**
 * Lazy server-paginated waiting-list endpoint (`GET /api/elderly/wait`, ADR-0011):
 * - Fast path (no `search`, `screenerHash`, or JS-only name sort): pure SQL `COUNT(*)` +
 *   `LIMIT 50 OFFSET ?` reading only 50 JSON rows even district-wide (supports SQL `tambon` sort).
 * - Filtered path (`search`, `screenerHash`, `name_*` sort): filters strictly in SQL by tambon/unit/village first,
 *   matches keyed HMAC `screenerHash` on SQL-extracted raw volunteer name server-side (zero oracle),
 *   and applies `search` ONLY after `parseAndSanitizeRecord(..., maskNames)` so a user who gets
 *   masked names can never probe masked characters.
 */
export async function queryElderlyWaitPage(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    page: number;
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
    villageFilter?: string;
    screenerHash?: string;
    screenerHmacKey?: CryptoKey;
    search?: string;
    sort?: ElderlyWaitSort;
    maskNames: boolean;
  },
): Promise<ElderlyWaitListResponse> {
  const meta = await db
    .prepare(
      "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key = 'ELDERLY_WAIT'",
    )
    .bind(budgetYear)
    .first<SyncMetaRow>();

  if (!meta?.active_run_id) {
    return {
      budgetYear,
      updatedAt: meta?.updated_at ?? '-',
      lastStatus: meta?.last_status ?? 'unknown',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
      villages: [],
    };
  }

  // Defense-in-depth fail-closed check for malformed non-empty villageFilter
  const rawVillageFilter = (options.villageFilter ?? '').trim();
  const parsedVillage = rawVillageFilter ? parseVillageFilterKey(rawVillageFilter) : null;
  if (rawVillageFilter && !parsedVillage) {
    return {
      budgetYear,
      updatedAt: meta.updated_at,
      lastStatus: meta.last_status,
      records: [],
      total: 0,
      page: 1,
      pages: 0,
      villages: [],
    };
  }

  const effectiveTambons = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);
  const whereTambon = buildTambonWhereClause(effectiveTambons);
  const whereUnit = buildUnitWhereClause(effectiveUnits);

  const villageClause = parsedVillage ? ` AND tambon = ? AND ${SQL_WAIT_VILLAGE_NO_EXPR} = ?` : '';
  const villageParams: (string | number)[] = parsedVillage
    ? [parsedVillage.tambon, parsedVillage.villageNo]
    : [];

  const baseParams: (string | number)[] = [
    budgetYear,
    meta.active_run_id,
    ...whereTambon.params,
    ...whereUnit.params,
  ];
  const filteredParams: (string | number)[] = [...baseParams, ...villageParams];

  const searchQuery = (options.search ?? '').trim().toLowerCase();
  const screenerHash = (options.screenerHash ?? '').trim().toLowerCase();
  if (screenerHash && !options.screenerHmacKey) {
    return {
      budgetYear,
      updatedAt: meta.updated_at,
      lastStatus: meta.last_status,
      records: [],
      total: 0,
      page: 1,
      pages: 0,
      villages: [],
    };
  }
  const sort = options.sort ?? '';
  const isSqlSortable = sort === '' || sort === 'tambon_asc' || sort === 'tambon_desc';
  const useFastSqlPagination = !searchQuery && !screenerHash && isSqlSortable;

  // Always compute scoped village dropdown options (before villageFilter) + units/villages lookups
  const lookupBatch: D1PreparedStatement[] = [
    db.prepare('SELECT code, name, tambon FROM units ORDER BY code ASC'),
    db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
    db
      .prepare(
        `SELECT tambon, ${SQL_WAIT_VILLAGE_NO_EXPR} AS village_no, COUNT(*) AS cnt
         FROM elderly_wait_records
         WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
         GROUP BY tambon, village_no`,
      )
      .bind(...baseParams),
  ];

  if (useFastSqlPagination) {
    lookupBatch.push(
      db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${villageClause}`,
        )
        .bind(...filteredParams),
    );
  } else {
    lookupBatch.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             tambon,
             record_json,
             trim(coalesce(json_extract(record_json, '$."อสม.รับผิดชอบ"'), '')) AS raw_screener
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${villageClause}
           ORDER BY row_index ASC`,
        )
        .bind(...filteredParams),
    );
  }

  const batchRes = await db.batch(lookupBatch);
  const unitRows = (batchRes[0]?.results ?? []) as UnitLookupRow[];
  const villageRows = (batchRes[1]?.results ?? []) as VillageLookupRow[];
  const villageCountRows = (batchRes[2]?.results ?? []) as WaitVillageCountSqlRow[];
  const { unitByCode, villageNameByKey } = buildUnitDirectory(unitRows, villageRows);
  const enrich = (row: WaitRecordJsonRow) =>
    enrichWaitRecord(
      row,
      options.maskNames,
      (code) => unitByCode.get(code)?.name,
      (tambon, villageNo) => villageNameByKey.get(`${tambon}|${villageNo}`),
    );

  const validVillageRows = villageCountRows.filter((r) => {
    const vNo = Number(r.village_no);
    return (r.tambon ?? '').trim() !== '' && Number.isInteger(vNo) && vNo >= 1 && vNo <= 99;
  });

  const uniqueVillageTambons = new Set(validVillageRows.map((r) => r.tambon.trim()));
  const multiTambon = uniqueVillageTambons.size > 1;
  const villages: ElderlyWaitVillageOption[] = validVillageRows
    .map((r) => {
      const tambon = r.tambon.trim();
      const vNo = Number(r.village_no);
      const vName = villageNameByKey.get(`${tambon}|${vNo}`) ?? '';
      const baseLabel = vName ? `หมู่ ${vNo} ${vName}` : `หมู่ ${vNo}`;
      return {
        key: `${tambon}|${vNo}`,
        label: multiTambon ? `ต.${tambon} ${baseLabel}` : baseLabel,
        tambon,
        villageNo: vNo,
        villageName: vName,
        count: Number(r.cnt) || 0,
      };
    })
    .sort((a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.villageNo - b.villageNo);

  const safeRequested = Number.isFinite(options.page) ? Math.trunc(options.page) : 1;

  if (useFastSqlPagination) {
    const countRow = (batchRes[3]?.results?.[0] ?? undefined) as { total: number } | undefined;
    const total = Number(countRow?.total) || 0;
    if (total === 0) {
      return {
        budgetYear,
        updatedAt: meta.updated_at,
        lastStatus: meta.last_status,
        records: [],
        total: 0,
        page: 1,
        pages: 0,
        villages,
      };
    }

    const pages = Math.ceil(total / ELDERLY_WAIT_PAGE_SIZE);
    const effectivePage = Math.max(1, Math.min(safeRequested, pages));
    const offset = (effectivePage - 1) * ELDERLY_WAIT_PAGE_SIZE;
    const orderBySql =
      sort === 'tambon_asc'
        ? 'tambon ASC, row_index ASC'
        : sort === 'tambon_desc'
          ? 'tambon DESC, row_index ASC'
          : 'row_index ASC';

    const pageRows = await db
      .prepare(
        `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, tambon, record_json
         FROM elderly_wait_records
         WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${villageClause}
         ORDER BY ${orderBySql}
         LIMIT ? OFFSET ?`,
      )
      .bind(...filteredParams, ELDERLY_WAIT_PAGE_SIZE, offset)
      .all<WaitRecordJsonRow>();

    const records = pageRows.results.map(enrich);

    return {
      budgetYear,
      updatedAt: meta.updated_at,
      lastStatus: meta.last_status,
      records,
      total,
      page: effectivePage,
      pages,
      villages,
    };
  }

  // Filtered/sorted path: enforce keyed HMAC screenerHash on SQL-extracted raw volunteer name
  // (skipping JSON.parse on non-matching rows), then sanitize & mask BEFORE applying `search`.
  const allRows = (batchRes[3]?.results ?? []) as WaitRecordJsonRow[];
  const hashCache = new Map<string, string>();
  const matchedRecords: GenericRecord[] = [];
  const hmacKey = options.screenerHmacKey;

  for (const row of allRows) {
    if (screenerHash && hmacKey) {
      const rawScreener = normalizeScreenerName(row.raw_screener ?? '');
      const cacheKey = `${row.unit_code ?? ''}|${rawScreener}`;
      let h = hashCache.get(cacheKey);
      if (!h) {
        h = await computeScreenerHash(row.unit_code ?? '', rawScreener, hmacKey);
        hashCache.set(cacheKey, h);
      }
      if (h !== screenerHash) continue;
    }

    const sanitized = enrich(row);

    if (searchQuery) {
      const unitShort = sanitized['หน่วยบริการ']
        ? formatShortUnitForSearch(String(sanitized['หน่วยบริการ']))
        : '';
      const matches =
        unitShort.includes(searchQuery) ||
        Object.values(sanitized).some(
          (v) => v != null && String(v).toLowerCase().includes(searchQuery),
        );
      if (!matches) continue;
    }

    matchedRecords.push(sanitized);
  }

  if (sort) {
    const col = sort.startsWith('tambon') ? 'ตำบล' : 'ชื่อ-นามสกุล';
    const mul = sort.endsWith('desc') ? -1 : 1;
    const thCollator = new Intl.Collator('th');
    matchedRecords.sort(
      (a, b) => thCollator.compare(String(a[col] ?? ''), String(b[col] ?? '')) * mul,
    );
  }

  const total = matchedRecords.length;
  if (total === 0) {
    return {
      budgetYear,
      updatedAt: meta.updated_at,
      lastStatus: meta.last_status,
      records: [],
      total: 0,
      page: 1,
      pages: 0,
      villages,
    };
  }

  const pages = Math.ceil(total / ELDERLY_WAIT_PAGE_SIZE);
  const effectivePage = Math.max(1, Math.min(safeRequested, pages));
  const offset = (effectivePage - 1) * ELDERLY_WAIT_PAGE_SIZE;

  return {
    budgetYear,
    updatedAt: meta.updated_at,
    lastStatus: meta.last_status,
    records: matchedRecords.slice(offset, offset + ELDERLY_WAIT_PAGE_SIZE),
    total,
    page: effectivePage,
    pages,
    villages,
  };
}

/**
 * Pure-SQL Village & Volunteer (อสม.) Action Plan aggregation (`GET /api/elderly/action-plan`, ADR-0011):
 * - Computes backlog counts per village (`villages[]`) and per responsible volunteer (`screeners[]`)
 *   paired with screened counts from `elderly_ok_records`.
 * - Enforces fail-closed tambon/unit narrowing, an opaque `screenerHash`, and server-side
 *   `maskName()` when `maskNames` is true.
 */
export async function queryElderlyActionPlan(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
    screenerHmacKey: CryptoKey;
    maskNames: boolean;
  },
): Promise<ElderlyActionPlanResponse> {
  const metaRows = await db
    .prepare(
      "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key IN ('ELDERLY_WAIT', 'ELDERLY_OK')",
    )
    .bind(budgetYear)
    .all<SyncMetaRow>();

  const metaByKey = new Map<string, SyncMetaRow>();
  for (const row of metaRows.results) {
    metaByKey.set(row.module_key, row);
  }
  const latestUpdatedAt = latestSyncDateTime(metaRows.results.map((row) => row.updated_at));

  const waitMeta = metaByKey.get('ELDERLY_WAIT');
  const okMeta = metaByKey.get('ELDERLY_OK');

  if (!waitMeta?.active_run_id && !okMeta?.active_run_id) {
    return {
      budgetYear,
      updatedAt: latestUpdatedAt,
      totals: { waitTotal: 0, screenedTotal: 0, villageCount: 0, screenerCount: 0 },
      villages: [],
      screeners: [],
    };
  }

  const effectiveTambons = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);
  const whereTambon = buildTambonWhereClause(effectiveTambons);
  const whereScreenedTambon = buildTambonWhereClause(
    resolveScreenedTambonFilter(scope, options.unitScope, options.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(effectiveUnits);

  const stmts: D1PreparedStatement[] = [
    db.prepare('SELECT code, name, tambon FROM units ORDER BY code ASC'),
    db.prepare('SELECT tambon, village_no, name_th, unit_code FROM villages WHERE active = 1'),
  ];
  let waitAggIdx = -1;
  let okAggIdx = -1;

  if (waitMeta?.active_run_id) {
    waitAggIdx = stmts.length;
    stmts.push(
      db
        .prepare(
          `SELECT
             ${SQL_COUNTED_UNIT_CODE} AS unit_code,
             tambon,
             ${SQL_WAIT_VILLAGE_NO_EXPR} AS village_no,
             trim(coalesce(json_extract(record_json, '$."อสม.รับผิดชอบ"'), '')) AS screener,
             COUNT(*) AS wait_cnt
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
           GROUP BY 1, 2, 3, 4`,
        )
        .bind(budgetYear, waitMeta.active_run_id, ...whereTambon.params, ...whereUnit.params),
    );
  }

  if (okMeta?.active_run_id) {
    okAggIdx = stmts.length;
    stmts.push(
      db
        .prepare(
          `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, trim(screener) AS screener, COUNT(*) AS screened_cnt
           FROM elderly_ok_records
           WHERE budget_year = ? AND sync_run_id = ?${whereScreenedTambon.sql}${whereUnit.sql}
           GROUP BY 1, 2`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...whereScreenedTambon.params, ...whereUnit.params),
    );
  }

  const batchRes = await db.batch(stmts);
  const unitRows = (batchRes[0]?.results ?? []) as UnitLookupRow[];
  const villageRows = (batchRes[1]?.results ?? []) as VillageLookupRow[];
  const waitAggRows = (
    waitAggIdx !== -1 ? (batchRes[waitAggIdx]?.results ?? []) : []
  ) as ActionPlanWaitAggRow[];
  const okAggRows = (
    okAggIdx !== -1 ? (batchRes[okAggIdx]?.results ?? []) : []
  ) as ActionPlanScreenedAggRow[];

  const { unitByCode, villageNameByKey } = buildUnitDirectory(unitRows, villageRows);

  // Separate prefixed vs unprefixed screened counts so mixed rows in elderly_ok_records
  // sum cleanly without under-counting or colliding distinct prefixes (นาย vs นาง).
  const screenedPrefixed = new Map<string, number>();
  const screenedNoPrefix = new Map<string, number>();
  const screenedAllByStripped = new Map<string, number>();
  let totalScreened = 0;

  for (const r of okAggRows) {
    const cnt = Number(r.screened_cnt) || 0;
    totalScreened += cnt;
    const uCode = r.unit_code ?? '';
    const norm = normalizeScreenerName(r.screener);
    if (!norm) continue;
    const stripped = stripThaiPrefix(norm);
    const hasPrefix = stripped !== norm;
    if (hasPrefix) {
      const exactKey = `${uCode}|${norm}`;
      screenedPrefixed.set(exactKey, (screenedPrefixed.get(exactKey) ?? 0) + cnt);
    } else {
      const noPrefixKey = `${uCode}|${norm}`;
      screenedNoPrefix.set(noPrefixKey, (screenedNoPrefix.get(noPrefixKey) ?? 0) + cnt);
    }
    if (stripped) {
      const stripKey = `${uCode}|${stripped}`;
      screenedAllByStripped.set(stripKey, (screenedAllByStripped.get(stripKey) ?? 0) + cnt);
    }
  }

  // 1. Aggregate villages[] & screeners[] from waitAggRows
  const villageMap = new Map<
    string,
    {
      villageKey: string;
      tambon: string;
      villageNo: number;
      villageName: string;
      unitCode: string;
      unitName: string;
      waitCount: number;
      screeners: Set<string>;
    }
  >();

  const screenerMap = new Map<
    string,
    {
      unitCode: string;
      rawName: string;
      tambons: Set<string>;
      villages: Set<string>;
      waitCount: number;
    }
  >();

  let totalWait = 0;

  for (const r of waitAggRows) {
    const cnt = Number(r.wait_cnt) || 0;
    if (cnt <= 0) continue;
    totalWait += cnt;

    const uCode = r.unit_code ?? '';
    const unitName = uCode ? (unitByCode.get(uCode)?.name ?? uCode) : UNMAPPED_UNIT_LABEL;
    const tambon = (r.tambon ?? '').trim();
    const rawVNo = Number(r.village_no);
    const vNo =
      r.village_no !== null && Number.isInteger(rawVNo) && rawVNo >= 1 && rawVNo <= 99 ? rawVNo : 0;
    const vName = vNo > 0 && tambon ? (villageNameByKey.get(`${tambon}|${vNo}`) ?? '') : '';
    const rawScreener = normalizeScreenerName(r.screener);

    // Village aggregation
    const vGroupKey = `${tambon}|${vNo}|${uCode}`;
    const existingVillage = villageMap.get(vGroupKey);
    if (existingVillage) {
      existingVillage.waitCount += cnt;
      if (rawScreener) existingVillage.screeners.add(rawScreener);
    } else {
      const scSet = new Set<string>();
      if (rawScreener) scSet.add(rawScreener);
      villageMap.set(vGroupKey, {
        villageKey: vNo > 0 && tambon ? `${tambon}|${vNo}` : '',
        tambon,
        villageNo: vNo,
        villageName: vName,
        unitCode: uCode,
        unitName,
        waitCount: cnt,
        screeners: scSet,
      });
    }

    // Screener aggregation
    const sKey = `${uCode}|${rawScreener}`;
    const vLabel = vNo > 0 ? (vName ? `หมู่ ${vNo} ${vName}` : `หมู่ ${vNo}`) : '';
    const existingScreener = screenerMap.get(sKey);
    if (existingScreener) {
      existingScreener.waitCount += cnt;
      if (tambon) existingScreener.tambons.add(tambon);
      if (vLabel) existingScreener.villages.add(vLabel);
    } else {
      const tSet = new Set<string>();
      const vSet = new Set<string>();
      if (tambon) tSet.add(tambon);
      if (vLabel) vSet.add(vLabel);
      screenerMap.set(sKey, {
        unitCode: uCode,
        rawName: rawScreener,
        tambons: tSet,
        villages: vSet,
        waitCount: cnt,
      });
    }
  }

  const villages: ElderlyActionPlanVillageRow[] = Array.from(villageMap.values())
    .map((v) => ({
      villageKey: v.villageKey,
      tambon: v.tambon,
      villageNo: v.villageNo,
      villageName: v.villageName,
      unitCode: v.unitCode,
      unitName: v.unitName,
      waitCount: v.waitCount,
      screenerCount: v.screeners.size,
    }))
    .sort(
      (a, b) =>
        b.waitCount - a.waitCount ||
        a.tambon.localeCompare(b.tambon, 'th') ||
        a.villageNo - b.villageNo,
    );

  const screeners: ElderlyActionPlanScreenerRow[] = [];
  let realScreenerCount = 0;
  for (const s of screenerMap.values()) {
    if (s.rawName) realScreenerCount += 1;
    const screenerHash = await computeScreenerHash(s.unitCode, s.rawName, options.screenerHmacKey);
    const stripped = s.rawName ? stripThaiPrefix(s.rawName) : '';
    const hasPrefix = Boolean(s.rawName) && stripped !== s.rawName;
    let screenedCount = 0;
    if (s.rawName) {
      if (hasPrefix) {
        screenedCount =
          (screenedPrefixed.get(`${s.unitCode}|${s.rawName}`) ?? 0) +
          (stripped ? (screenedNoPrefix.get(`${s.unitCode}|${stripped}`) ?? 0) : 0);
      } else {
        screenedCount = stripped
          ? (screenedAllByStripped.get(`${s.unitCode}|${stripped}`) ?? 0)
          : 0;
      }
    }
    const unitName = s.unitCode
      ? (unitByCode.get(s.unitCode)?.name ?? s.unitCode)
      : UNMAPPED_UNIT_LABEL;
    const displayName = s.rawName
      ? options.maskNames
        ? maskName(s.rawName)
        : s.rawName
      : UNNAMED_SCREENER_LABEL;

    screeners.push({
      screenerHash,
      screenerName: displayName,
      unitCode: s.unitCode,
      unitName,
      tambons: Array.from(s.tambons).sort((a, b) => a.localeCompare(b, 'th')),
      villages: Array.from(s.villages).sort((a, b) => a.localeCompare(b, 'th')),
      waitCount: s.waitCount,
      screenedCount,
      coveragePercent: percent1(screenedCount, screenedCount + s.waitCount),
    });
  }

  screeners.sort(
    (a, b) =>
      b.waitCount - a.waitCount ||
      a.coveragePercent - b.coveragePercent ||
      a.screenerName.localeCompare(b.screenerName, 'th'),
  );

  return {
    budgetYear,
    updatedAt: latestUpdatedAt,
    totals: {
      waitTotal: totalWait,
      screenedTotal: totalScreened,
      villageCount: villages.length,
      screenerCount: realScreenerCount,
    },
    villages,
    screeners,
  };
}

/**
 * Pure SQL pagination (`LIMIT 50 OFFSET ?`) over active `elderly_ok_records`
 * with Service-Unit scoping (ADR-0023), optional multi-tambon / multi-unit & result filters,
 * page clamping, unit name enrichment, and server-side PDPA `maskName()` on `name` and
 * `screener` when `maskNames` is true.
 */
export async function queryElderlyScreenedPage(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    page: number;
    tambonFilter?: readonly string[];
    resultFilter?: ElderlyResultFilter;
    maskNames: boolean;
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  },
): Promise<ElderlyScreenedListResponse> {
  const meta = await db
    .prepare(
      "SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key = 'ELDERLY_OK'",
    )
    .bind(budgetYear)
    .first<SyncMetaRow>();

  if (!meta?.active_run_id) {
    return {
      budgetYear,
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    };
  }

  const effectiveUnits = resolveEffectiveUnitFilter(options.unitScope, options.unitFilter);
  const whereTambon = buildTambonWhereClause(
    resolveScreenedTambonFilter(scope, options.unitScope, options.tambonFilter),
  );
  const whereUnit = buildUnitWhereClause(effectiveUnits);

  const resultClause = options.resultFilter ? ' AND summary_result = ?' : '';
  const filterParams: (string | number)[] = [
    budgetYear,
    meta.active_run_id,
    ...whereTambon.params,
    ...whereUnit.params,
    ...(options.resultFilter ? [options.resultFilter] : []),
  ];

  const [countRes, unitsRes] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM elderly_ok_records
         WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${resultClause}`,
      )
      .bind(...filterParams),
    db.prepare('SELECT code, name, tambon FROM units'),
  ]);

  const countRow = (countRes?.results?.[0] ?? undefined) as { total: number } | undefined;
  const total = Number(countRow?.total) || 0;
  if (total === 0) {
    return {
      budgetYear,
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    };
  }

  const unitNameByCode = new Map<string, string>();
  for (const u of (unitsRes?.results ?? []) as UnitLookupRow[]) {
    unitNameByCode.set(u.code, u.name);
  }

  const pages = Math.ceil(total / ELDERLY_SCREENED_PAGE_SIZE);
  const safeRequested = Number.isFinite(options.page) ? Math.trunc(options.page) : 1;
  const effectivePage = Math.max(1, Math.min(safeRequested, pages));
  const offset = (effectivePage - 1) * ELDERLY_SCREENED_PAGE_SIZE;

  const rows = await db
    .prepare(
      `SELECT prefix, full_name, birth_year_be, tambon, screener, ${SQL_COUNTED_UNIT_CODE} AS unit_code
       FROM elderly_ok_records
       WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${resultClause}
       ORDER BY row_index ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...filterParams, ELDERLY_SCREENED_PAGE_SIZE, offset)
    .all<ElderlyScreenedSqlRow>();

  const records: ElderlyScreenedRecord[] = rows.results.map((row) => {
    const uCode = row.unit_code ?? '';
    return {
      prefix: row.prefix,
      name: options.maskNames ? maskName(row.full_name) : row.full_name,
      birth: row.birth_year_be,
      tambon: row.tambon,
      screener: options.maskNames ? maskName(row.screener) : row.screener,
      unitCode: uCode,
      unitName: uCode ? (unitNameByCode.get(uCode) ?? uCode) : UNMAPPED_UNIT_LABEL,
    };
  });

  return {
    budgetYear,
    records,
    total,
    page: effectivePage,
    pages,
  };
}
