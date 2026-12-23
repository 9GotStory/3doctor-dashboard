import {
  buildDashboardBudgetYears,
  FORBIDDEN_PII_HEADERS,
  getCurrentBudgetYear,
  maskName,
  NAME_HEADERS,
  NO_TAMBON_SENTINEL,
  NO_UNIT_SENTINEL,
  normalizeBudgetYear,
  type BudgetYearsResponse,
  type ElderlyJsonResponse,
  type ElderlyScreenedListResponse,
  type ElderlyScreenedRecord,
  type ElderlyScreenedResponse,
  type ElderlyScreenedSummary,
  type ElderlyWaitResponse,
  type GenericRecord,
  type NcdsResponse,
  type TambonsResponse,
} from '@shared/index';

export const ELDERLY_SCREENED_PAGE_SIZE = 50 as const;
export const MAX_TAMBON_FILTER_COUNT = 50 as const;
const MAX_BOUND_TAMBONS = 80 as const;
const MAX_BOUND_UNITS = 25 as const;
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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
export type GenericReadModuleKey = 'NCDS' | 'CARB';

interface SyncMetaRow {
  module_key: string;
  active_run_id: string | null;
  updated_at: string;
  last_status: string;
}

interface RecordJsonRow {
  record_json: string;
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

function buildTambonWhereClause(tambons: readonly string[] | null): {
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

function buildUnitWhereClause(unitScope: readonly string[] | null | undefined): {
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
 * Queries active `ncds_records` or `carb_records` for `budgetYear` pinned to
 * `sync_meta.active_run_id`, scoped strictly by `scope` (and `unitScope` when set),
 * with server-side PDPA `maskName()` applied to whitelisted name columns when `maskNames` is true.
 */
export async function queryGenericDataset(
  db: D1Database,
  moduleKey: GenericReadModuleKey,
  budgetYear: string,
  scope: readonly string[],
  options: { maskNames: boolean; unitScope?: readonly string[] | null },
): Promise<NcdsResponse> {
  const meta = await db
    .prepare(
      'SELECT module_key, active_run_id, updated_at, last_status FROM sync_meta WHERE budget_year = ? AND module_key = ?',
    )
    .bind(budgetYear, moduleKey)
    .first<SyncMetaRow>();

  if (!meta?.active_run_id) {
    return {
      budgetYear,
      updatedAt: meta?.updated_at ?? '-',
      lastStatus: meta?.last_status ?? 'unknown',
      total: 0,
      records: [],
    };
  }

  const effectiveScope = resolveEffectiveTambonFilter(scope);
  const whereTambon = buildTambonWhereClause(effectiveScope);
  const whereUnit = buildUnitWhereClause(options.unitScope);
  const tableName = moduleKey === 'NCDS' ? 'ncds_records' : 'carb_records';

  const rows = await db
    .prepare(
      `SELECT record_json
       FROM ${tableName}
       WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}
       ORDER BY row_index ASC`,
    )
    .bind(budgetYear, meta.active_run_id, ...whereTambon.params, ...whereUnit.params)
    .all<RecordJsonRow>();

  const records = rows.results.map((row) =>
    parseAndSanitizeRecord(row.record_json, options.maskNames),
  );

  return {
    budgetYear,
    updatedAt: meta.updated_at,
    lastStatus: meta.last_status,
    total: records.length,
    records,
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
 * Queries the combined Elderly dashboard overview (`wait`, `screened.summary`, `allTambons`)
 * in a single batched D1 round-trip after metadata lookup:
 * - `wait` records are stripped of `เลขบัตรประชาชน` and server-side masked for non-`SUPER_ADMIN`
 * - `screened.summary` (`normal`, `risk`, per-`tambons`, 9-dimension `dimCounts`) is computed
 *   in pure SQL `GROUP BY` respecting both `scope` and optional UI `tambonFilter`
 * - `allTambons` is derived from active `elderly_ok_records` respecting `scope` ONLY
 *   (before UI `tambonFilter`) so dropdown choices remain populated.
 */
export async function queryElderlyOverview(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  options: {
    maskNames: boolean;
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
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

  const scopeOnlyFilter = resolveEffectiveTambonFilter(scope);
  const effectiveFilter = resolveEffectiveTambonFilter(scope, options.tambonFilter);

  const scopeWhere = buildTambonWhereClause(scopeOnlyFilter);
  const effectiveWhere = buildTambonWhereClause(effectiveFilter);
  const unitWhere = buildUnitWhereClause(options.unitScope);

  const batchStmts: D1PreparedStatement[] = [];
  let waitIdx = -1;
  let allTambonsIdx = -1;
  let totalsIdx = -1;
  let perTambonIdx = -1;

  if (waitMeta?.active_run_id) {
    waitIdx = batchStmts.length;
    batchStmts.push(
      db
        .prepare(
          `SELECT record_json
           FROM elderly_wait_records
           WHERE budget_year = ? AND sync_run_id = ?${effectiveWhere.sql}${unitWhere.sql}
           ORDER BY row_index ASC`,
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
           WHERE budget_year = ? AND sync_run_id = ? AND tambon != ''${scopeWhere.sql}${unitWhere.sql}
           ORDER BY tambon ASC`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...scopeWhere.params, ...unitWhere.params),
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
           WHERE budget_year = ? AND sync_run_id = ?${effectiveWhere.sql}${unitWhere.sql}`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...effectiveWhere.params, ...unitWhere.params),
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
           WHERE budget_year = ? AND sync_run_id = ?${effectiveWhere.sql}${unitWhere.sql}
           GROUP BY tambon
           ORDER BY tambon ASC`,
        )
        .bind(budgetYear, okMeta.active_run_id, ...effectiveWhere.params, ...unitWhere.params),
    );
  }

  const batchResults = batchStmts.length > 0 ? await db.batch(batchStmts) : [];

  let wait: ElderlyWaitResponse;
  if (waitMeta?.active_run_id && waitIdx !== -1) {
    const waitRows = (batchResults[waitIdx]?.results ?? []) as RecordJsonRow[];
    const records = waitRows.map((row) =>
      parseAndSanitizeRecord(row.record_json, options.maskNames),
    );
    wait = {
      updatedAt: waitMeta.updated_at,
      lastStatus: waitMeta.last_status,
      total: records.length,
      records,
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

  if (okMeta?.active_run_id && allTambonsIdx !== -1 && totalsIdx !== -1 && perTambonIdx !== -1) {
    const tambonRows = (batchResults[allTambonsIdx]?.results ?? []) as TambonRow[];
    allTambons = deduplicateStrings(tambonRows.map((r) => r.tambon));
    allTambons.sort();

    const totalsRow = (batchResults[totalsIdx]?.results?.[0] ?? undefined) as
      ElderlySummaryTotalsRow | undefined;
    const perTambonRows = (batchResults[perTambonIdx]?.results ?? []) as ElderlyTambonAggRow[];

    const tambons = perTambonRows
      .map((row) => ({
        name: row.name,
        normal: Number(row.normal) || 0,
        risk: Number(row.risk) || 0,
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    const summary: ElderlyScreenedSummary = {
      normal: Number(totalsRow?.normal) || 0,
      risk: Number(totalsRow?.risk) || 0,
      tambons,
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

/**
 * Pure SQL pagination (`LIMIT 50 OFFSET ?`) over active `elderly_ok_records`
 * with Tambon scoping, optional tambon & result filters, page clamping,
 * and server-side PDPA `maskName()` on `name` and `screener` for non-`SUPER_ADMIN`.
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

  const effectiveFilter = resolveEffectiveTambonFilter(scope, options.tambonFilter);
  const whereTambon = buildTambonWhereClause(effectiveFilter);
  const whereUnit = buildUnitWhereClause(options.unitScope);

  const resultClause = options.resultFilter ? ' AND summary_result = ?' : '';
  const filterParams: (string | number)[] = [
    budgetYear,
    meta.active_run_id,
    ...whereTambon.params,
    ...whereUnit.params,
    ...(options.resultFilter ? [options.resultFilter] : []),
  ];

  const countRow = await db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM elderly_ok_records
       WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${resultClause}`,
    )
    .bind(...filterParams)
    .first<{ total: number }>();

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

  const pages = Math.ceil(total / ELDERLY_SCREENED_PAGE_SIZE);
  const safeRequested = Number.isFinite(options.page) ? Math.trunc(options.page) : 1;
  const effectivePage = Math.max(1, Math.min(safeRequested, pages));
  const offset = (effectivePage - 1) * ELDERLY_SCREENED_PAGE_SIZE;

  const rows = await db
    .prepare(
      `SELECT prefix, full_name, birth_year_be, tambon, screener
       FROM elderly_ok_records
       WHERE budget_year = ? AND sync_run_id = ?${whereTambon.sql}${whereUnit.sql}${resultClause}
       ORDER BY row_index ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...filterParams, ELDERLY_SCREENED_PAGE_SIZE, offset)
    .all<ElderlyScreenedSqlRow>();

  const records: ElderlyScreenedRecord[] = rows.results.map((row) => ({
    prefix: row.prefix,
    name: options.maskNames ? maskName(row.full_name) : row.full_name,
    birth: row.birth_year_be,
    tambon: row.tambon,
    screener: options.maskNames ? maskName(row.screener) : row.screener,
  }));

  return {
    budgetYear,
    records,
    total,
    page: effectivePage,
    pages,
  };
}
