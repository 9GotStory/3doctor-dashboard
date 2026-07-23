/**
 * Pure utility functions for ElderlyDashboard.
 * All functions are pure — no React, no fetch, no side effects.
 */

import { ELDERLY_DIMS } from './types'
import type {
  ElderlyWaitRecord,
  ElderlyWaitFilters,
  ElderlySort,
  ElderlyScreenedSummary,
  DimChartDatum,
  TambonChartDatum,
  ResultChartDatum,
  ElderlyScreenedRecord,
} from './types'

// ─── Wait records (client-side operations) ───

export function filterWaitRecords(
  records: ElderlyWaitRecord[],
  filters: ElderlyWaitFilters
): ElderlyWaitRecord[] {
  const q = filters.search.trim().toLowerCase()
  return records.filter((r) => {
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q)
      )
      if (!matches) return false
    }
    return true
  })
}

export function sortWaitRecords(
  records: ElderlyWaitRecord[],
  sort: ElderlySort | null
): ElderlyWaitRecord[] {
  if (!sort) return records
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '')
    const bv = String(b[sort.column] ?? '')
    const cmp = av.localeCompare(bv, 'th')
    return sort.direction === 'asc' ? cmp : -cmp
  })
}

export function getUniqueWaitTambons(records: ElderlyWaitRecord[]): string[] {
  const set = new Set(
    records
      .map((r) => r['ตำบล'])
      .filter((v): v is string => typeof v === 'string' && v !== '')
  )
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))
}

// ─── Chart data from pre-aggregated summary ───

export function computeDimChartData(summary: ElderlyScreenedSummary): DimChartDatum[] {
  return ELDERLY_DIMS.map((dim) => {
    // 3doctor exports ด้านที่ 1 with prefix 'ผลการคัดกรอง_' — handle both keys
    const counts = summary.dimCounts[dim] ?? summary.dimCounts['ผลการคัดกรอง_' + dim]
    const total = counts?.total ?? 0
    const risk = counts?.risk ?? 0
    return {
      dim,
      total,
      risk,
      percent: total > 0 ? Math.round((risk / total) * 1000) / 10 : 0,
    }
  })
}

export function computeTambonChartData(summary: ElderlyScreenedSummary): TambonChartDatum[] {
  return (summary.tambons ?? []).map((t) => ({
    name: t.name,
    normal: t.normal,
    risk: t.risk,
  }))
}

export function computeResultChartData(summary: ElderlyScreenedSummary): ResultChartDatum[] {
  return [
    { name: 'ปกติ', value: summary.normal, color: '#10b981' },
    { name: 'เสี่ยง', value: summary.risk, color: '#ef4444' },
  ]
}

// ─── CSV export ───

const CSV_BOM = '﻿'

export function toCsvWait(records: ElderlyWaitRecord[]): string {
  if (records.length === 0) return CSV_BOM
  const headers = Object.keys(records[0])
  const escapeCell = (val: unknown): string => {
    const s = String(val ?? '')
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }
  const rows = records.map((r) => headers.map((h) => escapeCell(r[h])).join(','))
  return CSV_BOM + headers.join(',') + '\n' + rows.join('\n')
}

export function toCsvScreened(records: ElderlyScreenedRecord[]): string {
  if (records.length === 0) return CSV_BOM
  const headers = ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ปีเกิด (พ.ศ.)', 'ตำบล', 'ผู้คัดกรอง']
  const rows = records.map((r) =>
    [r.prefix, r.name, r.birth, r.tambon, r.screener]
      .map((v) => {
        const s = String(v ?? '')
        return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s
      })
      .join(',')
  )
  return CSV_BOM + headers.join(',') + '\n' + rows.join('\n')
}

export function downloadCsv(csv: string, filename: string): void {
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
