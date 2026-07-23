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

// ─── CSV export ───

/** UTF-8 BOM — tells Excel to read the file as UTF-8 (Thai characters). */
const CSV_BOM = '﻿'

/**
 * Generate CSV string from records.
 *
 * - First row = column headers (from first record's keys)
 * - Comma-separated, with proper escaping (quotes doubled, fields with commas wrapped in quotes)
 * - Prepended with UTF-8 BOM for Excel compatibility
 */
export function toCsv(records: NcdsRecord[]): string {
  if (records.length === 0) return CSV_BOM

  const headers = Object.keys(records[0])

  function escapeCell(val: unknown): string {
    const s = String(val ?? '')
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }

  const headerRow = headers.join(',')
  const dataRows = records.map((r) => headers.map((h) => escapeCell(r[h])).join(','))
  return CSV_BOM + headerRow + '\n' + dataRows.join('\n')
}

/**
 * Trigger CSV download in browser.
 * Creates a Blob, generates a temporary URL, clicks a hidden <a> element.
 */
export function downloadCsv(records: NcdsRecord[], filename: string): void {
  const csv = toCsv(records)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
