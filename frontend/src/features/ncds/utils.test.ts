import { describe, it, expect } from 'vitest'
import {
  isStatusDone,
  isComplete,
  computeKpis,
  computeChartData,
  filterRecords,
  sortRecords,
  getUniqueTambons,
  computeUnitPerformance,
} from './utils'
import { NCDS_STATUSES, type NcdsRecord } from './types'
import type { NcdsFilters, NcdsSort } from './types'

// ─── Helpers ───

function makeRecord(overrides: Partial<NcdsRecord> = {}): NcdsRecord {
  return {
    unit_code: '10954',
    'คำนำหน้า': 'นาย',
    'ชื่อ-นามสกุล': 'สมชาย ทดสอบ',
    'ตำบล': 'ป่าแดด',
    ...overrides,
  }
}

function makeCompleteRecord(): NcdsRecord {
  const r = makeRecord()
  NCDS_STATUSES.forEach((s) => {
    r[s.key] = 'ดำเนินการสำเร็จ'
  })
  return r
}

function makeIncompleteRecord(): NcdsRecord {
  const r = makeRecord()
  NCDS_STATUSES.forEach((s, i) => {
    r[s.key] = i === 0 ? 'ดำเนินการสำเร็จ' : 'ยังไม่ได้ดำเนินการ'
  })
  return r
}

// ─── isStatusDone ───

describe('isStatusDone', () => {
  it('returns true for "ดำเนินการสำเร็จ"', () => {
    expect(isStatusDone('ดำเนินการสำเร็จ')).toBe(true)
  })
  it('returns true for "ดำเนินการสำเร็จ (3 คน)"', () => {
    expect(isStatusDone('ดำเนินการสำเร็จ (3 คน)')).toBe(true)
  })
  it('returns true for "ผ่าน"', () => {
    expect(isStatusDone('ผ่าน')).toBe(true)
  })
  it('returns true for "done"', () => {
    expect(isStatusDone('done')).toBe(true)
  })
  it('returns true for "true"', () => {
    expect(isStatusDone('true')).toBe(true)
  })
  it('returns false for "ยังไม่ได้ดำเนินการ"', () => {
    expect(isStatusDone('ยังไม่ได้ดำเนินการ')).toBe(false)
  })
  it('returns false for "ไม่ผ่าน"', () => {
    expect(isStatusDone('ไม่ผ่าน')).toBe(false)
  })
  it('returns false for null', () => {
    expect(isStatusDone(null)).toBe(false)
  })
  it('returns false for empty string', () => {
    expect(isStatusDone('')).toBe(false)
  })
  it('returns false for undefined', () => {
    expect(isStatusDone(undefined)).toBe(false)
  })
  it('trims whitespace before checking', () => {
    expect(isStatusDone('  ดำเนินการสำเร็จ  ')).toBe(true)
  })
})

// ─── isComplete ───

describe('isComplete', () => {
  it('returns true when all 6 statuses are "ผ่าน"', () => {
    expect(isComplete(makeCompleteRecord())).toBe(true)
  })
  it('returns false when any status is not "ผ่าน"', () => {
    expect(isComplete(makeIncompleteRecord())).toBe(false)
  })
  it('returns false when status fields are missing', () => {
    expect(isComplete(makeRecord())).toBe(false)
  })
  it('returns false for empty record', () => {
    expect(isComplete(makeRecord({ 'ชื่อ-นามสกุล': '' }))).toBe(false)
  })
})

// ─── computeKpis ───

describe('computeKpis', () => {
  it('returns 6 KPIs', () => {
    const kpis = computeKpis([])
    expect(kpis).toHaveLength(6)
  })
  it('counts "ผ่าน" correctly', () => {
    const records = [makeCompleteRecord(), makeIncompleteRecord()]
    const kpis = computeKpis(records)
    // First status: 1 complete (ผ่าน) + 1 incomplete (ผ่าน for first status)
    expect(kpis[0].done).toBe(2) // both have "ผ่าน" for first status
    expect(kpis[1].done).toBe(1) // only complete record has "ผ่าน"
  })
  it('computes percent correctly', () => {
    const records = [makeCompleteRecord(), makeIncompleteRecord()]
    const kpis = computeKpis(records)
    expect(kpis[0].percent).toBe(100) // 2/2
    expect(kpis[1].percent).toBe(50) // 1/2 = 50.0
  })
  it('handles empty records', () => {
    const kpis = computeKpis([])
    expect(kpis[0].total).toBe(0)
    expect(kpis[0].done).toBe(0)
    expect(kpis[0].percent).toBe(0)
  })
  it('computes pending as total - done', () => {
    const records = [makeCompleteRecord(), makeIncompleteRecord()]
    const kpis = computeKpis(records)
    expect(kpis[0].pending).toBe(0) // 2-2
    expect(kpis[1].pending).toBe(1) // 2-1
  })
})

// ─── computeChartData ───

describe('computeChartData', () => {
  it('returns 6 data points', () => {
    const data = computeChartData([])
    expect(data).toHaveLength(6)
  })
  it('includes color from NCDS_STATUSES', () => {
    const data = computeChartData([])
    expect(data[0].color).toBe(NCDS_STATUSES[0].color)
  })
})

// ─── filterRecords ───

describe('filterRecords', () => {
  const records = [
    makeCompleteRecord(),
    makeIncompleteRecord(),
    makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', 'ตำบล': 'ตูม' }),
  ]
  // Note: records[0] and [1] both have name "สมชาย ทดสอบ"

  const emptyFilters: NcdsFilters = { search: '', tambon: '', statusFilter: 'all' }

  it('returns all records with empty filters', () => {
    expect(filterRecords(records, emptyFilters)).toHaveLength(3)
  })
  it('filters by search term (matches name)', () => {
    expect(
      filterRecords(records, { ...emptyFilters, search: 'สมชาย' })
    ).toHaveLength(2) // records[0] and [1] both have "สมชาย"
  })
  it('search matches any field including tambon', () => {
    expect(
      filterRecords(records, { ...emptyFilters, search: 'ตูม' })
    ).toHaveLength(1) // only records[2] has tambon=ตูม
  })
  it('filters by tambon (exact match)', () => {
    expect(
      filterRecords(records, { ...emptyFilters, tambon: 'ตูม' })
    ).toHaveLength(1)
  })
  it('filters by statusFilter=complete', () => {
    expect(
      filterRecords(records, { ...emptyFilters, statusFilter: 'complete' })
    ).toHaveLength(1)
  })
  it('filters by statusFilter=pending', () => {
    expect(
      filterRecords(records, { ...emptyFilters, statusFilter: 'pending' })
    ).toHaveLength(2)
  })
  it('combines multiple filters with AND', () => {
    expect(
      filterRecords(records, { search: 'สมชาย', tambon: 'ป่าแดด', statusFilter: 'complete' })
    ).toHaveLength(1)
  })
  it('returns empty array when no matches', () => {
    expect(
      filterRecords(records, { ...emptyFilters, search: 'ไม่มีชื่อนี้' })
    ).toHaveLength(0)
  })
  it('handles empty records array', () => {
    expect(filterRecords([], emptyFilters)).toHaveLength(0)
  })
})

// ─── sortRecords ───

describe('sortRecords', () => {
  const records = [
    makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', 'ตำบล': 'ตูม' }),
    makeRecord({ 'ชื่อ-นามสกุล': 'สมชาย', 'ตำบล': 'ป่าแดด' }),
  ]

  it('sorts by name ascending', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' }
    const sorted = sortRecords(records, sort)
    expect(sorted[0]['ชื่อ-นามสกุล']).toBe('สมชาย')
  })
  it('sorts by name descending', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'desc' }
    const sorted = sortRecords(records, sort)
    expect(sorted[0]['ชื่อ-นามสกุล']).toBe('สมหญิง')
  })
  it('sorts by tambon', () => {
    const sort: NcdsSort = { column: 'ตำบล', direction: 'asc' }
    const sorted = sortRecords(records, sort)
    expect(sorted[0]['ตำบล']).toBe('ตูม')
  })
  it('does not mutate original array', () => {
    const original = [...records]
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' }
    sortRecords(records, sort)
    expect(records).toEqual(original)
  })
  it('handles empty records array', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' }
    expect(sortRecords([], sort)).toHaveLength(0)
  })
})

// ─── getUniqueTambons ───

describe('getUniqueTambons', () => {
  it('returns unique tambons', () => {
    const records = [
      makeRecord({ 'ตำบล': 'ป่าแดด' }),
      makeRecord({ 'ตำบล': 'ตูม' }),
      makeRecord({ 'ตำบล': 'ป่าแดด' }),
    ]
    const tambons = getUniqueTambons(records)
    expect(tambons).toHaveLength(2)
    expect(tambons).toContain('ป่าแดด')
    expect(tambons).toContain('ตูม')
  })
  it('filters out empty/null tambons', () => {
    const records = [
      makeRecord({ 'ตำบล': 'ป่าแดด' }),
      makeRecord({ 'ตำบล': '' }),
      makeRecord({ 'ตำบล': null as unknown as string }),
    ]
    expect(getUniqueTambons(records)).toHaveLength(1)
  })
  it('handles empty records', () => {
    expect(getUniqueTambons([])).toHaveLength(0)
  })
  it('returns sorted array', () => {
    const records = [
      makeRecord({ 'ตำบล': 'ตูม' }),
      makeRecord({ 'ตำบล': 'ป่าแดด' }),
    ]
    const tambons = getUniqueTambons(records)
    expect(tambons[0]).toBe('ตูม') // Thai locale sort
  })
})


describe('5-role NCDs unit performance', () => {
  function makeFiveRoleRecord(
    unit: string,
    completedRoleIndexes: number[] = []
  ): NcdsRecord {
    const r = makeRecord({ 'สังกัดหน่วยบริการ': unit })
    NCDS_STATUSES.forEach((s) => { r[s.key] = 'ยังไม่ได้ดำเนินการ' })

    // Indexes are relative to the 5 roles (NCDS_STATUSES[1]..[5]).
    completedRoleIndexes.forEach((roleIndex) => {
      r[NCDS_STATUSES[roleIndex + 1].key] = 'ดำเนินการสำเร็จ'
    })
    return r
  }

  it('aggregates each of the 5 roles independently without applying pass/fail criteria', () => {
    const records = [
      makeFiveRoleRecord('รพ.สต. A', [0, 1]),
      makeFiveRoleRecord('รพ.สต. A', [0]),
    ]

    const [data] = computeUnitPerformance(records)
    expect(data.total).toBe(2)
    expect(data.roles).toHaveLength(5)
    expect(data.roles[0]).toMatchObject({ done: 2, percent: 100 })
    expect(data.roles[1]).toMatchObject({ done: 1, percent: 50 })
    expect(data.roles[2]).toMatchObject({ done: 0, percent: 0 })
  })

  it('excludes self-screening from the 5-role unit calculation', () => {
    const record = makeFiveRoleRecord('รพ.สต. A', [])
    record[NCDS_STATUSES[0].key] = 'ดำเนินการสำเร็จ'

    const [data] = computeUnitPerformance([record])
    expect(data.roles.every((role) => role.percent === 0)).toBe(true)
    expect(data.averagePercent).toBe(0)
  })

  it('sorts units by the average of the 5 role percentages only for display order', () => {
    const records = [
      makeFiveRoleRecord('รพ.สต. B', [0, 1, 2, 3, 4]),
      makeFiveRoleRecord('รพ.สต. A', [0, 1]),
      makeFiveRoleRecord('รพ.สต. C', []),
      makeFiveRoleRecord('', [0, 1, 2, 3, 4]),
    ]

    const data = computeUnitPerformance(records)
    expect(data.map((d) => d.unit)).toEqual(['รพ.สต. C', 'รพ.สต. A', 'รพ.สต. B'])
    expect(data.map((d) => d.averagePercent)).toEqual([0, 40, 100])
  })
})
