import { CARB_STATUSES } from './types'
import type { CarbRecord, CarbKpi, CarbChartDatum, CarbFilters, CarbSort } from './types'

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

export function isComplete(record: CarbRecord): boolean {
  return CARB_STATUSES.every((status) => isStatusDone(record[status.key]))
}

export function computeKpis(records: CarbRecord[]): CarbKpi[] {
  const total = records.length
  return CARB_STATUSES.map((status) => {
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

export function computeChartData(records: CarbRecord[]): CarbChartDatum[] {
  return computeKpis(records).map((k) => ({
    short: k.short,
    percent: k.percent,
    done: k.done,
    pending: k.pending,
    color: k.color,
  }))
}

export function filterRecords(records: CarbRecord[], filters: CarbFilters): CarbRecord[] {
  const q = filters.search.trim().toLowerCase()
  return records.filter((r) => {
    if (filters.tambon && r['ตำบล'] !== filters.tambon) return false
    if (filters.statusFilter === 'complete' && !isComplete(r)) return false
    if (filters.statusFilter === 'pending' && isComplete(r)) return false
    if (q) {
      const matches = Object.values(r).some(
        (v) => v != null && String(v).toLowerCase().includes(q)
      )
      if (!matches) return false
    }
    return true
  })
}

export function sortRecords(records: CarbRecord[], sort: CarbSort): CarbRecord[] {
  return [...records].sort((a, b) => {
    const av = String(a[sort.column] ?? '')
    const bv = String(b[sort.column] ?? '')
    const cmp = av.localeCompare(bv, 'th')
    return sort.direction === 'asc' ? cmp : -cmp
  })
}

export function getUniqueTambons(records: CarbRecord[]): string[] {
  const set = new Set(
    records
      .map((r) => r['ตำบล'])
      .filter((v): v is string => typeof v === 'string' && v !== '')
  )
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))
}

const CSV_BOM = '﻿'

export function toCsv(records: CarbRecord[]): string {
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
