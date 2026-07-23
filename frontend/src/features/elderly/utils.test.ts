import { describe, it, expect } from 'vitest'
import {
  filterWaitRecords,
  sortWaitRecords,
  getUniqueWaitTambons,
  computeDimChartData,
  computeTambonChartData,
  computeResultChartData,
  toCsvWait,
  toCsvScreened,
} from './utils'
import type { ElderlyWaitRecord, ElderlyScreenedSummary } from './types'

function makeWaitRecord(overrides: Partial<ElderlyWaitRecord> = {}): ElderlyWaitRecord {
  return {
    unit_code: '10954',
    'คำนำหน้า': 'นาย',
    'ชื่อ-นามสกุล': 'สมชาย ทดสอบ',
    'ตำบล': 'ป่าแดด',
    'หมู่ที่': '5',
    'อสม.รับผิดชอบ': 'นาย A',
    'อายุ (ปี)': 70,
    ...overrides,
  }
}

const mockSummary: ElderlyScreenedSummary = {
  normal: 100,
  risk: 50,
  tambons: [
    { name: 'ป่าแดด', normal: 60, risk: 30 },
    { name: 'ตูม', normal: 40, risk: 20 },
  ],
  dimCounts: {
    'ผลการคัดกรอง_ด้านที่ 1': { total: 150, risk: 30 },
    'ด้านที่ 2': { total: 150, risk: 50 },
    'ด้านที่ 3': { total: 150, risk: 0 },
  },
}

// ─── filterWaitRecords ───
describe('filterWaitRecords', () => {
  const records = [
    makeWaitRecord(),
    makeWaitRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', 'ตำบล': 'ตูม' }),
  ]
  const emptyFilters = { search: '', tambon: '' }

  it('returns all with empty filters', () => {
    expect(filterWaitRecords(records, emptyFilters)).toHaveLength(2)
  })
  it('filters by search', () => {
    expect(filterWaitRecords(records, { ...emptyFilters, search: 'สมชาย' })).toHaveLength(1)
  })
  it('filters by tambon', () => {
    expect(filterWaitRecords(records, { ...emptyFilters, tambon: 'ตูม' })).toHaveLength(1)
  })
  it('combines filters', () => {
    expect(filterWaitRecords(records, { search: 'สมชาย', tambon: 'ป่าแดด' })).toHaveLength(1)
  })
  it('handles empty records', () => {
    expect(filterWaitRecords([], emptyFilters)).toHaveLength(0)
  })
})

// ─── sortWaitRecords ───
describe('sortWaitRecords', () => {
  const records = [
    makeWaitRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', 'ตำบล': 'ตูม' }),
    makeWaitRecord({ 'ชื่อ-นามสกุล': 'สมชาย', 'ตำบล': 'ป่าแดด' }),
  ]

  it('sorts by name ascending', () => {
    const sorted = sortWaitRecords(records, { column: 'ชื่อ-นามสกุล', direction: 'asc' })
    expect(sorted[0]['ชื่อ-นามสกุล']).toBe('สมชาย')
  })
  it('sorts by name descending', () => {
    const sorted = sortWaitRecords(records, { column: 'ชื่อ-นามสกุล', direction: 'desc' })
    expect(sorted[0]['ชื่อ-นามสกุล']).toBe('สมหญิง')
  })
  it('returns as-is when sort is null', () => {
    expect(sortWaitRecords(records, null)).toEqual(records)
  })
  it('does not mutate original', () => {
    const original = [...records]
    sortWaitRecords(records, { column: 'ชื่อ-นามสกุล', direction: 'asc' })
    expect(records).toEqual(original)
  })
})

// ─── getUniqueWaitTambons ───
describe('getUniqueWaitTambons', () => {
  it('returns unique sorted tambons', () => {
    const records = [
      makeWaitRecord({ 'ตำบล': 'ป่าแดด' }),
      makeWaitRecord({ 'ตำบล': 'ตูม' }),
      makeWaitRecord({ 'ตำบล': 'ป่าแดด' }),
    ]
    const result = getUniqueWaitTambons(records)
    expect(result).toHaveLength(2)
    expect(result).toContain('ป่าแดด')
    expect(result).toContain('ตูม')
  })
  it('filters empty/null', () => {
    const records = [
      makeWaitRecord({ 'ตำบล': 'ป่าแดด' }),
      makeWaitRecord({ 'ตำบล': '' }),
    ]
    expect(getUniqueWaitTambons(records)).toHaveLength(1)
  })
})

// ─── computeDimChartData ───
describe('computeDimChartData', () => {
  it('returns 9 data points', () => {
    expect(computeDimChartData(mockSummary)).toHaveLength(9)
  })
  it('computes percent correctly', () => {
    const data = computeDimChartData(mockSummary)
    expect(data[0].percent).toBe(20) // 30/150 = 20.0
    expect(data[1].percent).toBe(33.3) // 50/150 = 33.33... → 33.3
    expect(data[2].percent).toBe(0) // 0/150
  })
  it('handles missing dimCounts', () => {
    const data = computeDimChartData({ ...mockSummary, dimCounts: {} })
    expect(data[0].total).toBe(0)
    expect(data[0].risk).toBe(0)
    expect(data[0].percent).toBe(0)
  })
})

// ─── computeTambonChartData ───
describe('computeTambonChartData', () => {
  it('returns tambon data from summary', () => {
    const data = computeTambonChartData(mockSummary)
    expect(data).toHaveLength(2)
    expect(data[0].name).toBe('ป่าแดด')
    expect(data[0].normal).toBe(60)
    expect(data[0].risk).toBe(30)
  })
})

// ─── computeResultChartData ───
describe('computeResultChartData', () => {
  it('returns normal and risk data', () => {
    const data = computeResultChartData(mockSummary)
    expect(data).toHaveLength(2)
    expect(data[0]).toEqual({ name: 'ปกติ', value: 100, color: '#10b981' })
    expect(data[1]).toEqual({ name: 'เสี่ยง', value: 50, color: '#ef4444' })
  })
})

// ─── toCsvWait ───
describe('toCsvWait', () => {
  it('includes BOM', () => {
    expect(toCsvWait([makeWaitRecord()]).startsWith('﻿')).toBe(true)
  })
  it('generates header row', () => {
    const csv = toCsvWait([makeWaitRecord()])
    expect(csv).toContain('ชื่อ-นามสกุล')
  })
  it('handles empty', () => {
    expect(toCsvWait([])).toBe('﻿')
  })
})

// ─── toCsvScreened ───
describe('toCsvScreened', () => {
  it('includes BOM', () => {
    const csv = toCsvScreened([{ prefix: 'นาย', name: 'ทดสอบ', birth: '2492', tambon: 'ป่าแดด', screener: 'อสม.A' }])
    expect(csv.startsWith('﻿')).toBe(true)
  })
  it('has headers', () => {
    const csv = toCsvScreened([{ prefix: 'นาย', name: 'ทดสอบ', birth: '2492', tambon: 'ป่าแดด', screener: 'อสม.A' }])
    expect(csv).toContain('ผู้คัดกรอง')
  })
})
