/**
 * Pure utility functions for NCDs dashboard.
 *
 * All functions are pure (no React, no fetch, no side effects) → easy to test.
 * Importable by both components and tests.
 */

import { NCDS_STATUSES, type NcdsRecord, type NcdsKpi, type NcdsChartDatum, type NcdsFilters, type NcdsSort } from './types'

// ─── Status helpers ───

/**
 * Check if a status value means "done / passed".
 *
 * Matches values used by 3doctor.hss.moph.go.th:
 *   - "ดำเนินการสำเร็จ" (and variants like "ดำเนินการสำเร็จ (3 คน)")
 *   - "ผ่าน" (legacy/fallback)
 *   - "done", "true", "1" (English/numeric fallbacks)
 *
 * Uses startsWith for "ดำเนินการสำเร็จ" to handle extra text like "(3 คน)".
 */
export function isStatusDone(value: unknown): boolean {
  if (value == null || value === '') return false
  const s = String(value).trim()
  return (
    s.startsWith('ดำเนินการสำเร็จ') ||
    s === 'ผ่าน' ||
    s === 'done' ||
    s === 'true' ||
    s === '1'
  )
}

/**
 * Check if ALL 6 statuses in a record are done.
 */
export function isComplete(record: NcdsRecord): boolean {
  return NCDS_STATUSES.every((status) => isStatusDone(record[status.key]))
}

// ─── Aggregation ───

/**
 * Compute KPI summary for each of the 6 status columns.
 * Returns array of NcdsKpi (one per status).
 */
export function computeKpis(records: NcdsRecord[]): NcdsKpi[] {
  const total = records.length
  return NCDS_STATUSES.map((status) => {
    const done = records.filter((r) => isStatusDone(r[status.key])).length
    return {
      key: status.key,
      short: status.short,
      description: status.description,
      color: status.color,
      done,
      pending: total - done,
      total,
      percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
    }
  })
}

/**
 * Compute chart data from records — one data point per status.
 * Shape matches what Recharts BarChart expects.
 */
export function computeChartData(records: NcdsRecord[]): NcdsChartDatum[] {
  return computeKpis(records).map((k) => ({
    short: k.short,
    percent: k.percent,
    done: k.done,
    pending: k.pending,
    color: k.color,
  }))
}

// ─── Unit performance ───

export interface NcdsUnitPerformanceDatum {
  unit: string
  percent: number
  qualified: number
  total: number
  roles: Array<{ short: string; done: number; percent: number }>
}

/**
 * "5 บทบาท NCDs" excludes self-screening.
 * Qualification = both 2 core roles complete AND at least 1 of 3 additional roles complete.
 */
export function isFiveRoleQualified(record: NcdsRecord): boolean {
  const coreRoles = [NCDS_STATUSES[1], NCDS_STATUSES[2]]
  const additionalRoles = [NCDS_STATUSES[3], NCDS_STATUSES[4], NCDS_STATUSES[5]]
  return (
    coreRoles.every((status) => isStatusDone(record[status.key])) &&
    additionalRoles.some((status) => isStatusDone(record[status.key]))
  )
}

/**
 * Aggregate 5-role NCDs qualification by service unit.
 * Blank unit names are excluded because they cannot be attributed safely.
 * Results are sorted from lowest to highest completion percentage.
 */
export function computeUnitPerformance(records: NcdsRecord[]): NcdsUnitPerformanceDatum[] {
  const groups = new Map<string, NcdsRecord[]>()

  records.forEach((record) => {
    const unit = String(record['สังกัดหน่วยบริการ'] ?? '').trim()
    if (!unit) return
    const rows = groups.get(unit)
    if (rows) rows.push(record)
    else groups.set(unit, [record])
  })

  return Array.from(groups.entries())
    .map(([unit, rows]) => {
      const total = rows.length
      const qualified = rows.filter(isFiveRoleQualified).length
      const fiveRoles = NCDS_STATUSES.slice(1)
      const roles = fiveRoles.map((status) => {
        const done = rows.filter((r) => isStatusDone(r[status.key])).length
        return {
          short: status.short,
          done,
          percent: total > 0 ? Math.round((done / total) * 1000) / 10 : 0,
        }
      })

      return {
        unit,
        total,
        qualified,
        roles,
        percent: total > 0 ? Math.round((qualified / total) * 1000) / 10 : 0,
      }
    })
    .sort((a, b) => a.percent - b.percent || a.unit.localeCompare(b.unit, 'th'))
}

// ─── Filtering ───

/**
 * Filter records by search text + tambon + status filter.
 *
 * Search matches ANY field value (case-insensitive substring).
 * Tambon is exact match.
 * statusFilter: 'complete' = all 6 statuses done, 'pending' = any not done.
 */
export function filterRecords(records: NcdsRecord[], filters: NcdsFilters): NcdsRecord[] {
  const q = filters.search.trim().toLowerCase()
  return records.filter((r) => {
    // Tambon filter
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false
    // Status filter
    if (filters.statusFilter === 'complete' && !isComplete(r)) return false
    if (filters.statusFilter === 'pending' && isComplete(r)) return false
    // Search: match ANY field value
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q)
      )
      if (!matches) return false
    }
    return true
  })
}

// ─── Sorting (Thai locale-aware) ───

/**
 * Sort records by a column using Thai locale comparison.
 * Returns a NEW array (does not mutate input).
 */
export function sortRecords(records: NcdsRecord[], sort: NcdsSort): NcdsRecord[] {
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '')
    const bv = String(b[sort.column] ?? '')
    const cmp = av.localeCompare(bv, 'th')
    return sort.direction === 'asc' ? cmp : -cmp
  })
}

// ─── Unique values ───

/**
 * Get sorted list of unique tambons from records.
 * Sorted using Thai locale.
 */
export function getUniqueTambons(records: NcdsRecord[]): string[] {
  const set = new Set(
    records
      .map((r) => r['ตำบล'])
      .filter((v): v is string => typeof v === 'string' && v !== '')
  )
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))
}

// ─── Export ───
// Excel (.xlsx) export lives in @/lib/excel — uses SheetJS via dynamic import.
// CSV utilities removed in favor of real .xlsx files (better Thai support,
// proper column widths, no Excel encoding hacks).
