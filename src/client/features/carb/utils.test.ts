import { describe, it, expect } from 'vitest';
import {
  isStatusDone,
  isComplete,
  computeKpis,
  filterRecords,
  sortRecords,
  getUniqueTambons,
  computeUnitPerformance,
} from './utils';
import { CARB_STATUSES, type CarbRecord, type CarbFilters, type CarbSort } from './types';

function makeRecord(overrides: Partial<CarbRecord> = {}): CarbRecord {
  return {
    unit_code: '10954',
    คำนำหน้า: 'นาย',
    'ชื่อ-นามสกุล': 'สมชาย ทดสอบ',
    ตำบล: 'ป่าแดด',
    ...overrides,
  };
}

function makeCompleteRecord(): CarbRecord {
  const r = makeRecord();
  CARB_STATUSES.forEach((s) => {
    r[s.key] = 'ดำเนินการสำเร็จ';
  });
  return r;
}

function makeIncompleteRecord(): CarbRecord {
  const r = makeRecord();
  CARB_STATUSES.forEach((s, i) => {
    r[s.key] = i === 0 ? 'ดำเนินการสำเร็จ' : 'ยังไม่ได้ดำเนินการ';
  });
  return r;
}

describe('isStatusDone', () => {
  it('returns true for "ดำเนินการสำเร็จ"', () => expect(isStatusDone('ดำเนินการสำเร็จ')).toBe(true));
  it('returns true for "ดำเนินการสำเร็จ (3 คน)"', () =>
    expect(isStatusDone('ดำเนินการสำเร็จ (3 คน)')).toBe(true));
  it('returns false for "ยังไม่ได้ดำเนินการ"', () =>
    expect(isStatusDone('ยังไม่ได้ดำเนินการ')).toBe(false));
  it('returns false for null', () => expect(isStatusDone(null)).toBe(false));
  it('returns false for empty string', () => expect(isStatusDone('')).toBe(false));
});

describe('isComplete', () => {
  it('returns true when both statuses done', () =>
    expect(isComplete(makeCompleteRecord())).toBe(true));
  it('returns false when any not done', () =>
    expect(isComplete(makeIncompleteRecord())).toBe(false));
  it('returns false when missing statuses', () => expect(isComplete(makeRecord())).toBe(false));
});

describe('computeKpis', () => {
  it('returns 2 KPIs', () => expect(computeKpis([])).toHaveLength(2));
  it('counts correctly', () => {
    const records = [makeCompleteRecord(), makeIncompleteRecord()];
    const kpis = computeKpis(records);
    expect(kpis[0]!.done).toBe(2);
    expect(kpis[1]!.done).toBe(1);
    expect(kpis[0]!.percent).toBe(100);
    expect(kpis[1]!.percent).toBe(50); // 1/2 = 50.0
  });
});

describe('filterRecords', () => {
  const records = [
    makeCompleteRecord(),
    makeIncompleteRecord(),
    makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง', ตำบล: 'ตูม' }),
  ];
  const empty: CarbFilters = { search: '', tambon: '', statusFilter: 'all' };

  it('returns all with empty filters', () => expect(filterRecords(records, empty)).toHaveLength(3));
  it('filters by search', () =>
    expect(filterRecords(records, { ...empty, search: 'สมชาย' })).toHaveLength(2));
  it('filters by tambon', () =>
    expect(filterRecords(records, { ...empty, tambon: 'ตูม' })).toHaveLength(1));
  it('filters by complete', () =>
    expect(filterRecords(records, { ...empty, statusFilter: 'complete' })).toHaveLength(1));
  it('filters by pending', () =>
    expect(filterRecords(records, { ...empty, statusFilter: 'pending' })).toHaveLength(2));
});

describe('sortRecords', () => {
  const records = [makeRecord({ 'ชื่อ-นามสกุล': 'สมหญิง' }), makeRecord({ 'ชื่อ-นามสกุล': 'สมชาย' })];
  it('sorts ascending', () => {
    const sort: CarbSort = { column: 'ชื่อ-นามสกุล', direction: 'asc' };
    expect(sortRecords(records, sort)[0]!['ชื่อ-นามสกุล']).toBe('สมชาย');
  });
  it('does not mutate original', () => {
    const original = [...records];
    sortRecords(records, { column: 'ชื่อ-นามสกุล', direction: 'asc' });
    expect(records).toEqual(original);
  });
});

describe('getUniqueTambons', () => {
  it('returns unique sorted', () => {
    const records = [
      makeRecord({ ตำบล: 'ป่าแดด' }),
      makeRecord({ ตำบล: 'ตูม' }),
      makeRecord({ ตำบล: 'ป่าแดด' }),
    ];
    expect(getUniqueTambons(records)).toHaveLength(2);
  });
});

describe('carb unit performance', () => {
  it('aggregates both activities independently and sorts by their average ascending', () => {
    const aComplete = makeCompleteRecord();
    aComplete['สังกัดหน่วยบริการ'] = 'รพ.สต. A';

    const aPartial = makeIncompleteRecord();
    aPartial['สังกัดหน่วยบริการ'] = 'รพ.สต. A';

    const bPending = makeRecord({ สังกัดหน่วยบริการ: 'รพ.สต. B' });
    CARB_STATUSES.forEach((s) => {
      bPending[s.key] = 'ยังไม่ได้ดำเนินการ';
    });

    const blank = makeCompleteRecord();
    blank['สังกัดหน่วยบริการ'] = '';

    const data = computeUnitPerformance([aComplete, aPartial, bPending, blank]);

    expect(data.map((d) => d.unit)).toEqual(['รพ.สต. B', 'รพ.สต. A']);
    expect(data[0]!.averagePercent).toBe(0);
    expect(data[1]!.averagePercent).toBe(75);
    expect(data[1]!.statuses).toHaveLength(2);
    expect(data[1]!.statuses[0]).toMatchObject({ done: 2, percent: 100 });
    expect(data[1]!.statuses[1]).toMatchObject({ done: 1, percent: 50 });
    expect(data[1]!.total).toBe(2);
  });

  it('returns an empty array when no records have a service unit', () => {
    expect(computeUnitPerformance([makeRecord()])).toEqual([]);
  });
});
