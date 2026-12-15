/**
 * Thai fiscal year (ปีงบประมาณ พ.ศ.) utilities.
 *
 * Matches Apps Script backend semantics in `src/Config.gs` and `src/Sheet.gs`:
 *   - Fixed UTC+7 (`Asia/Bangkok`, no DST)
 *   - Rolls over on Oct 1 00:00:00 ICT (e.g. 2026-10-01 -> "2570")
 *   - Valid range: 2565..2650 (strict 4-digit integer, fail-closed)
 */

export const MIN_BUDGET_YEAR = 2565
export const MAX_BUDGET_YEAR = 2650

/** Number of prior fiscal years offered in Sync Console for historical backfill. */
const SYNC_BACKFILL_YEARS = 2

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000

/**
 * normalizeBudgetYear — strict 4-digit Thai fiscal year validator.
 * Returns normalized 4-digit string or null if malformed / out of range.
 */
export function normalizeBudgetYear(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'number' && !Number.isInteger(value)) return null
  const trimmed = String(value).trim()
  if (!/^\d{4}$/.test(trimmed)) return null
  const num = Number.parseInt(trimmed, 10)
  if (num < MIN_BUDGET_YEAR || num > MAX_BUDGET_YEAR) return null
  return trimmed
}

/**
 * getCurrentBudgetYear — pure UTC+7 (Asia/Bangkok) Thai fiscal year.
 * Oct 1 00:00:00 ICT rolls over to the next Buddhist Era fiscal year.
 */
export function getCurrentBudgetYear(now?: Date | string | number): string {
  const d =
    now instanceof Date
      ? now
      : now !== undefined
        ? new Date(now)
        : new Date()
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid date passed to getCurrentBudgetYear')
  }
  const bangkok = new Date(d.getTime() + ICT_OFFSET_MS)
  const ceYear = bangkok.getUTCFullYear()
  const month = bangkok.getUTCMonth() + 1 // 1..12
  const fiscalCeYear = month >= 10 ? ceYear + 1 : ceYear
  return String(fiscalCeYear + 543)
}

function resolveCurrentYear(currentBudgetYear?: string): string {
  return normalizeBudgetYear(currentBudgetYear) ?? getCurrentBudgetYear()
}

function collectSortedDesc(candidates: Iterable<unknown>): string[] {
  const set = new Set<string>()
  for (const item of candidates) {
    const normalized = normalizeBudgetYear(item)
    if (normalized) set.add(normalized)
  }
  return Array.from(set).sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10))
}

/**
 * buildDashboardBudgetYears — ordered descending list of fiscal years for Dashboard.
 * Preserves every valid year in `availableYears` (all years with data) and always
 * includes `currentBudgetYear` so the dropdown degrades gracefully when offline/legacy.
 */
export function buildDashboardBudgetYears(
  availableYears?: readonly string[],
  currentBudgetYear?: string,
): string[] {
  const current = resolveCurrentYear(currentBudgetYear)
  const years = Array.isArray(availableYears) ? availableYears : []
  return collectSortedDesc([...years, current])
}

/**
 * buildSyncBudgetYears — ordered descending list of fiscal years for Sync Console.
 * Includes `currentBudgetYear`, all `availableYears`, plus up to 2 prior fiscal years
 * (clamped to `MIN_BUDGET_YEAR`) so SUPER_ADMIN can backfill historical years.
 */
export function buildSyncBudgetYears(
  availableYears?: readonly string[],
  currentBudgetYear?: string,
): string[] {
  const current = resolveCurrentYear(currentBudgetYear)
  const currentNum = Number.parseInt(current, 10)
  const backfill: string[] = []
  for (let offset = 0; offset <= SYNC_BACKFILL_YEARS; offset++) {
    const y = currentNum - offset
    if (y >= MIN_BUDGET_YEAR && y <= MAX_BUDGET_YEAR) {
      backfill.push(String(y))
    }
  }
  const years = Array.isArray(availableYears) ? availableYears : []
  return collectSortedDesc([...years, ...backfill])
}
