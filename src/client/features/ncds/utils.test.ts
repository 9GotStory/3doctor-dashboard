import { describe, it, expect } from 'vitest';
import { filterRecords, sortRecords, getUniqueTambons, computeUnitPerformance } from './utils';
import { NCDS_STATUSES, type NcdsRecord } from './types';
import type { NcdsFilters, NcdsSort } from './types';

// ─── Helpers ───

function makeRecord(overrides: Partial<NcdsRecord> = {}): NcdsRecord {
  return {
    unit_code: '10954',
    คำนำหน้า: 'นาย',
    'ชื่อ-นามสกุล': 'สมชาย ทดสอบ',
    ตำบล: 'ป่าแดด',
    ...overrides,
  };
}

function makeCompleteRecord(): NcdsRecord {
  const r = makeRecord();
  NCDS_STATUSES.forEach((s) => {
    r[s.key] = 'ดำเนินการสำเร็จ';
  });
  return r;
}

function makeIncompleteRecord(): NcdsRecord {
  const r = makeRecord();
  NCDS_STATUSES.forEach((s, i) => {
    r[s.key] = i === 0 ? 'ดำเนินการสำเร็จ' : 'ยังไม่ได้ดำเนินการ';
  });
  return r;
}

// ─── filterRecords ───

describe('filterRecords', () => {
  const records = [
    makeCompleteRecord(),
    makeIncompleteRecord(),
    makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', ตำบล: 'ตูม' }),
  ];
  // Note: records[0] and [1] both have name "สมชาย ทดสอบ"

  const emptyFilters: NcdsFilters = { search: '', tambon: '', stage: null };

  it('returns all records with empty filters', () => {
    expect(filterRecords(records, emptyFilters)).toHaveLength(3);
  });
  it('filters by search term (matches name)', () => {
    expect(filterRecords(records, { ...emptyFilters, search: 'สมชาย' })).toHaveLength(2); // records[0] and [1] both have "สมชาย"
  });
  it('search matches any field including tambon', () => {
    expect(filterRecords(records, { ...emptyFilters, search: 'ตูม' })).toHaveLength(1); // only records[2] has tambon=ตูม
  });
  it('filters by tambon (exact match)', () => {
    expect(filterRecords(records, { ...emptyFilters, tambon: 'ตูม' })).toHaveLength(1);
  });
  it('filters by a stage', () => {
    expect(filterRecords(records, { ...emptyFilters, stage: 'complete' })).toHaveLength(1);
  });
  it('tells the stages apart', () => {
    const names = (stage: NcdsFilters['stage']) =>
      filterRecords(records, { ...emptyFilters, stage }).map((r) => r['ชื่อ-นามสกุล']);
    expect(names('notStarted')).toEqual(['สมหญิง']);
    expect(names('citizensPending')).toEqual(['สมชาย ทดสอบ']);
    expect(names('partial')).toEqual([]);
  });
  it('combines multiple filters with AND', () => {
    expect(
      filterRecords(records, { search: 'สมชาย', tambon: 'ป่าแดด', stage: 'complete' }),
    ).toHaveLength(1);
  });
  it('returns empty array when no matches', () => {
    expect(filterRecords(records, { ...emptyFilters, search: 'ไม่มีชื่อนี้' })).toHaveLength(0);
  });
  it('handles empty records array', () => {
    expect(filterRecords([], emptyFilters)).toHaveLength(0);
  });
});

// ─── sortRecords ───

describe('sortRecords', () => {
  const records = [
    makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', ตำบล: 'ตูม' }),
    makeRecord({ 'ชื่อ-นามสกุล': 'สมชาย', ตำบล: 'ป่าแดด' }),
  ];

  it('sorts by name ascending', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' };
    const sorted = sortRecords(records, sort);
    expect(sorted[0]!['ชื่อ-นามสกุล']).toBe('สมชาย');
  });
  it('sorts by name descending', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'desc' };
    const sorted = sortRecords(records, sort);
    expect(sorted[0]!['ชื่อ-นามสกุล']).toBe('สมหญิง');
  });
  it('sorts by tambon', () => {
    const sort: NcdsSort = { column: 'ตำบล', direction: 'asc' };
    const sorted = sortRecords(records, sort);
    expect(sorted[0]!['ตำบล']).toBe('ตูม');
  });
  it('does not mutate original array', () => {
    const original = [...records];
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' };
    sortRecords(records, sort);
    expect(records).toEqual(original);
  });
  it('handles empty records array', () => {
    const sort: NcdsSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' };
    expect(sortRecords([], sort)).toHaveLength(0);
  });
});

// ─── getUniqueTambons ───

describe('getUniqueTambons', () => {
  it('returns unique tambons', () => {
    const records = [
      makeRecord({ ตำบล: 'ป่าแดด' }),
      makeRecord({ ตำบล: 'ตูม' }),
      makeRecord({ ตำบล: 'ป่าแดด' }),
    ];
    const tambons = getUniqueTambons(records);
    expect(tambons).toHaveLength(2);
    expect(tambons).toContain('ป่าแดด');
    expect(tambons).toContain('ตูม');
  });
  it('filters out empty/null tambons', () => {
    const records = [
      makeRecord({ ตำบล: 'ป่าแดด' }),
      makeRecord({ ตำบล: '' }),
      makeRecord({ ตำบล: null as unknown as string }),
    ];
    expect(getUniqueTambons(records)).toHaveLength(1);
  });
  it('handles empty records', () => {
    expect(getUniqueTambons([])).toHaveLength(0);
  });
  it('returns sorted array', () => {
    const records = [makeRecord({ ตำบล: 'ตูม' }), makeRecord({ ตำบล: 'ป่าแดด' })];
    const tambons = getUniqueTambons(records);
    expect(tambons[0]).toBe('ตูม'); // Thai locale sort
  });
});

describe('NCDs unit performance', () => {
  function makeUnitRecord(unit: string, completedStatusIndexes: number[] = []): NcdsRecord {
    const r = makeRecord({ สังกัดหน่วยบริการ: unit });
    NCDS_STATUSES.forEach((s) => {
      r[s.key] = 'ยังไม่ได้ดำเนินการ';
    });

    completedStatusIndexes.forEach((statusIndex) => {
      r[NCDS_STATUSES[statusIndex]!.key] = 'ดำเนินการสำเร็จ';
    });
    return r;
  }

  it('aggregates self-screening and all 5 roles independently', () => {
    const records = [makeUnitRecord('รพ.สต. A', [0, 1, 2]), makeUnitRecord('รพ.สต. A', [0, 1])];

    const [data] = computeUnitPerformance(records);
    expect(data!.total).toBe(2);
    expect(data!.statuses).toHaveLength(6);
    expect(data!.statuses[0]).toMatchObject({ short: 'คัดกรองตนเอง', done: 2, percent: 100 });
    expect(data!.statuses[1]).toMatchObject({ done: 2, percent: 100 });
    expect(data!.statuses[2]).toMatchObject({ done: 1, percent: 50 });
  });

  it('includes self-screening in the display-order average', () => {
    const record = makeUnitRecord('รพ.สต. A', [0]);
    const [data] = computeUnitPerformance([record]);

    expect(data!.statuses[0]!.percent).toBe(100);
    expect(data!.averagePercent).toBe(16.7);
  });

  it('sorts units by the average of all 6 displayed statuses only for display order', () => {
    const records = [
      makeUnitRecord('รพ.สต. B', [0, 1, 2, 3, 4, 5]),
      makeUnitRecord('รพ.สต. A', [0, 1, 2]),
      makeUnitRecord('รพ.สต. C', []),
      makeUnitRecord('', [0, 1, 2, 3, 4, 5]),
    ];

    const data = computeUnitPerformance(records);
    expect(data.map((d) => d.unit)).toEqual(['รพ.สต. C', 'รพ.สต. A', 'รพ.สต. B']);
    expect(data.map((d) => d.averagePercent)).toEqual([0, 50, 100]);
  });
});
