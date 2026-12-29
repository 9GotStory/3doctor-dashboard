/**
 * Thai Buddhist Era fiscal year (ปีงบประมาณ พ.ศ.) and 3doctor module config helpers.
 *
 * Semantics (ADR-0006 / ADR-0007):
 * - Fixed UTC+7 (`Asia/Bangkok`, no DST)
 * - Rolls over on October 1 00:00:00 ICT (e.g., 2026-10-01 -> "2570")
 * - Strict 4-digit BE fiscal year range: `2565..2650` (fail-closed)
 * - Dynamic upstream export params: `report_budget` for NCDS/CARB, `bgYear` for ELDERLY_*
 */

import { maskPII } from './pdpa';

export const MIN_BUDGET_YEAR = 2565;
export const MAX_BUDGET_YEAR = 2650;
export const LEGACY_BUDGET_YEAR = '2569' as const;
export const SYNC_BACKFILL_YEARS = 2;

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

export const UPSTREAM_BASE_URL = 'https://3doctor.hss.moph.go.th' as const;

export const MODULE_KEYS = Object.freeze(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const);
export type DatasetModuleKey = (typeof MODULE_KEYS)[number];
export type ModuleGroupKey = DatasetModuleKey | 'ELDERLY' | 'ALL';
export type BudgetYearParamName = 'report_budget' | 'bgYear';

export interface ModuleConfigEntry {
  readonly key: DatasetModuleKey;
  readonly url: string;
  readonly payload: string;
  readonly referer: string;
  readonly headerRows: 1 | 2;
  readonly budgetYearParam: BudgetYearParamName;
}

export interface ModulePayloadInput {
  readonly key?: DatasetModuleKey;
  readonly payload: string;
  readonly budgetYearParam?: BudgetYearParamName;
}

const DEFAULT_LOCATION_PARAMS =
  'report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88' +
  '&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87' +
  '&report_tb=&report_hosp=';

export const MODULE_CONFIG: Readonly<Record<DatasetModuleKey, ModuleConfigEntry>> = Object.freeze({
  NCDS: Object.freeze({
    key: 'NCDS',
    url: `${UPSTREAM_BASE_URL}/main/export-osm-ncds`,
    payload: `${DEFAULT_LOCATION_PARAMS}&report_budget=${LEGACY_BUDGET_YEAR}`,
    referer: 'rp-export-osm-ncds',
    headerRows: 1,
    budgetYearParam: 'report_budget',
  }),
  CARB: Object.freeze({
    key: 'CARB',
    url: `${UPSTREAM_BASE_URL}/main/export-carb-health`,
    payload: DEFAULT_LOCATION_PARAMS,
    referer: 'rp-export-carb',
    headerRows: 1,
    budgetYearParam: 'report_budget',
  }),
  ELDERLY_WAIT: Object.freeze({
    key: 'ELDERLY_WAIT',
    url: `${UPSTREAM_BASE_URL}/main/export-elderly-wait`,
    payload: `bgYear=${LEGACY_BUDGET_YEAR}&${DEFAULT_LOCATION_PARAMS}`,
    referer: 'rp_export_elderly',
    headerRows: 1,
    budgetYearParam: 'bgYear',
  }),
  ELDERLY_OK: Object.freeze({
    key: 'ELDERLY_OK',
    url: `${UPSTREAM_BASE_URL}/main/export-elderly-success`,
    payload: `bgYear=${LEGACY_BUDGET_YEAR}&${DEFAULT_LOCATION_PARAMS}`,
    referer: 'rp_export_elderly',
    headerRows: 2,
    budgetYearParam: 'bgYear',
  }),
});

export const MODULE_GROUPS: Readonly<Record<ModuleGroupKey, readonly DatasetModuleKey[]>> =
  Object.freeze({
    NCDS: Object.freeze(['NCDS'] as const),
    CARB: Object.freeze(['CARB'] as const),
    ELDERLY_WAIT: Object.freeze(['ELDERLY_WAIT'] as const),
    ELDERLY_OK: Object.freeze(['ELDERLY_OK'] as const),
    ELDERLY: Object.freeze(['ELDERLY_WAIT', 'ELDERLY_OK'] as const),
    ALL: Object.freeze(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const),
  });

/**
 * Resolves a single module key or group alias (`ELDERLY`, `ALL`) into an array
 * of concrete dataset module keys, or `null` if unknown.
 */
export function resolveModuleKeys(moduleKey: string): readonly DatasetModuleKey[] | null {
  if (!Object.hasOwn(MODULE_GROUPS, moduleKey)) return null;
  return MODULE_GROUPS[moduleKey as ModuleGroupKey];
}

/**
 * Computes the current Thai Buddhist Era fiscal year in fixed UTC+7 (`Asia/Bangkok`).
 * Oct 1 00:00:00 ICT rolls over to the next fiscal year.
 */
export function getCurrentBudgetYear(now?: Date | string | number): string {
  const date = now instanceof Date ? now : now !== undefined ? new Date(now) : new Date();
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date passed to getCurrentBudgetYear');
  }
  const bangkok = new Date(date.getTime() + ICT_OFFSET_MS);
  const ceYear = bangkok.getUTCFullYear();
  const month = bangkok.getUTCMonth() + 1;
  const fiscalCeYear = month >= 10 ? ceYear + 1 : ceYear;
  return String(fiscalCeYear + 543);
}

/** Whether the last day of a fiscal year has passed in Thailand. */
export const isBudgetYearEnded = (budgetYear: string, now?: Date | number): boolean =>
  Number(getCurrentBudgetYear(now)) > Number(budgetYear);

/**
 * Strictly validates a 4-digit Thai Buddhist Era fiscal year in `[2565, 2650]`.
 * Fails closed (`null`) on any malformed, out-of-range, non-integer, or injection input.
 */
export function normalizeBudgetYear(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (typeof value === 'number' && !Number.isInteger(value)) return null;
  if (typeof value === 'string' && /[\r\n]/.test(value)) return null;

  const trimmed = String(value).trim();
  if (!/^\d{4}$/.test(trimmed)) return null;

  const num = Number.parseInt(trimmed, 10);
  if (num < MIN_BUDGET_YEAR || num > MAX_BUDGET_YEAR) return null;
  return trimmed;
}

/**
 * Builds the URL-encoded upstream export POST payload for a module and target fiscal year.
 * Replaces or appends `report_budget=<YEAR>` (NCDS/CARB) or `bgYear=<YEAR>` (ELDERLY_*).
 * Fails closed (throws) when `budgetYear` is invalid.
 */
export function buildModulePayload(
  moduleCfgOrKey: DatasetModuleKey | ModulePayloadInput,
  budgetYear?: string | number | null,
): string {
  const cfg: ModulePayloadInput | undefined =
    typeof moduleCfgOrKey === 'string'
      ? Object.hasOwn(MODULE_CONFIG, moduleCfgOrKey)
        ? MODULE_CONFIG[moduleCfgOrKey]
        : undefined
      : moduleCfgOrKey;

  if (!cfg || typeof cfg.payload !== 'string') {
    throw new Error('Invalid module config for buildModulePayload');
  }

  const year =
    budgetYear === undefined || budgetYear === null || budgetYear === ''
      ? getCurrentBudgetYear()
      : normalizeBudgetYear(budgetYear);

  if (!year) {
    throw new Error(`Invalid budgetYear: ${maskPII(String(budgetYear)).slice(0, 50)}`);
  }

  const paramName: BudgetYearParamName =
    cfg.budgetYearParam ??
    (cfg.key === 'ELDERLY_WAIT' || cfg.key === 'ELDERLY_OK' ? 'bgYear' : 'report_budget');

  const escapedParam = paramName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|&)${escapedParam}=[^&]*`);
  const replacement = `${paramName}=${encodeURIComponent(year)}`;

  if (re.test(cfg.payload)) {
    return cfg.payload.replace(re, `$1${replacement}`);
  }
  return `${cfg.payload ? `${cfg.payload}&` : ''}${replacement}`;
}

function collectSortedDesc(candidates: Iterable<unknown>): string[] {
  const unique = new Set<string>();
  for (const item of candidates) {
    const normalized = normalizeBudgetYear(item);
    if (normalized) unique.add(normalized);
  }
  return Array.from(unique).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10));
}

function resolveCurrentYear(currentBudgetYear?: string): string {
  return normalizeBudgetYear(currentBudgetYear) ?? getCurrentBudgetYear();
}

/**
 * Returns descending deduplicated fiscal years for Dashboard selection,
 * always including `currentBudgetYear`.
 */
export function buildDashboardBudgetYears(
  availableYears?: readonly string[],
  currentBudgetYear?: string,
): string[] {
  const current = resolveCurrentYear(currentBudgetYear);
  const years = Array.isArray(availableYears) ? availableYears : [];
  return collectSortedDesc([...years, current]);
}

/**
 * Returns descending deduplicated fiscal years for Sync Console selection,
 * including `currentBudgetYear`, all `availableYears`, and up to `SYNC_BACKFILL_YEARS` prior years.
 */
export function buildSyncBudgetYears(
  availableYears?: readonly string[],
  currentBudgetYear?: string,
): string[] {
  const current = resolveCurrentYear(currentBudgetYear);
  const currentNum = Number.parseInt(current, 10);
  const backfill: string[] = [];
  for (let offset = 0; offset <= SYNC_BACKFILL_YEARS; offset++) {
    const candidate = currentNum - offset;
    if (candidate >= MIN_BUDGET_YEAR && candidate <= MAX_BUDGET_YEAR) {
      backfill.push(String(candidate));
    }
  }
  const years = Array.isArray(availableYears) ? availableYears : [];
  return collectSortedDesc([...years, ...backfill]);
}
