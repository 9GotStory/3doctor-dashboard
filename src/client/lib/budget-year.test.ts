import { describe, it, expect } from 'vitest';
import {
  MIN_BUDGET_YEAR,
  MAX_BUDGET_YEAR,
  normalizeBudgetYear,
  getCurrentBudgetYear,
  buildDashboardBudgetYears,
  buildSyncBudgetYears,
} from './budget-year';

describe('normalizeBudgetYear', () => {
  it('accepts valid 4-digit Thai fiscal year strings and integers', () => {
    expect(normalizeBudgetYear('2569')).toBe('2569');
    expect(normalizeBudgetYear(' 2570 ')).toBe('2570');
    expect(normalizeBudgetYear(2570)).toBe('2570');
    expect(normalizeBudgetYear(MIN_BUDGET_YEAR)).toBe(String(MIN_BUDGET_YEAR));
    expect(normalizeBudgetYear(MAX_BUDGET_YEAR)).toBe(String(MAX_BUDGET_YEAR));
  });

  it('rejects out-of-range, malformed, or injection inputs (fail-closed)', () => {
    expect(normalizeBudgetYear(MIN_BUDGET_YEAR - 1)).toBeNull();
    expect(normalizeBudgetYear(MAX_BUDGET_YEAR + 1)).toBeNull();
    expect(normalizeBudgetYear('2026')).toBeNull();
    expect(normalizeBudgetYear('USERS')).toBeNull();
    expect(normalizeBudgetYear('2570;DROP')).toBeNull();
    expect(normalizeBudgetYear('2570.5')).toBeNull();
    expect(normalizeBudgetYear(2570.5)).toBeNull();
    expect(normalizeBudgetYear('')).toBeNull();
    expect(normalizeBudgetYear(null)).toBeNull();
    expect(normalizeBudgetYear(undefined)).toBeNull();
    expect(normalizeBudgetYear({})).toBeNull();
  });
});

describe('getCurrentBudgetYear', () => {
  it('returns 2569 on Sep 30, 2026 23:59:59 ICT (Asia/Bangkok)', () => {
    // 2026-09-30T23:59:59+07:00 === 2026-09-30T16:59:59Z
    expect(getCurrentBudgetYear(new Date('2026-09-30T16:59:59.000Z'))).toBe('2569');
  });

  it('rolls over to 2570 at Oct 1, 2026 00:00:00 ICT (Asia/Bangkok)', () => {
    // 2026-10-01T00:00:00+07:00 === 2026-09-30T17:00:00Z
    expect(getCurrentBudgetYear(new Date('2026-09-30T17:00:00.000Z'))).toBe('2570');
  });

  it('returns 2570 throughout Q1-Q4 of fiscal year 2570 (Oct 2026 - Sep 2027)', () => {
    expect(getCurrentBudgetYear('2026-12-15T12:00:00+07:00')).toBe('2570');
    expect(getCurrentBudgetYear('2027-01-01T00:00:00+07:00')).toBe('2570');
    expect(getCurrentBudgetYear('2027-09-30T23:59:59+07:00')).toBe('2570');
  });

  it('rolls over to 2571 on Oct 1, 2027 00:00:00 ICT', () => {
    expect(getCurrentBudgetYear('2027-10-01T00:00:00+07:00')).toBe('2571');
  });

  it('defaults to current clock and returns a valid 4-digit Buddhist Era fiscal year', () => {
    const year = getCurrentBudgetYear();
    expect(normalizeBudgetYear(year)).toBe(year);
  });

  it('throws on invalid date input', () => {
    expect(() => getCurrentBudgetYear('not-a-date')).toThrow(/Invalid date/);
  });
});

describe('buildDashboardBudgetYears', () => {
  it('returns deduplicated descending list combining availableYears and currentBudgetYear', () => {
    expect(buildDashboardBudgetYears(['2569', '2570', '2569'], '2570')).toEqual(['2570', '2569']);
  });

  it('retains all historical years with data without truncating old years', () => {
    expect(buildDashboardBudgetYears(['2566', '2568', '2569', '2567'], '2570')).toEqual([
      '2570',
      '2569',
      '2568',
      '2567',
      '2566',
    ]);
  });

  it('falls back gracefully to [currentBudgetYear] when availableYears is empty or undefined', () => {
    expect(buildDashboardBudgetYears([], '2570')).toEqual(['2570']);
    expect(buildDashboardBudgetYears(undefined, '2570')).toEqual(['2570']);
  });

  it('strips invalid/malformed entries from availableYears', () => {
    expect(buildDashboardBudgetYears(['2569', 'USERS', '', '9999', ' 2568 '], '2570')).toEqual([
      '2570',
      '2569',
      '2568',
    ]);
  });

  it('does not add un-synced backfill years on Dashboard', () => {
    expect(buildDashboardBudgetYears(['2569'], '2570')).toEqual(['2570', '2569']);
  });
});

describe('buildSyncBudgetYears', () => {
  it('includes currentBudgetYear, prior backfill years, and all availableYears sorted descending', () => {
    expect(buildSyncBudgetYears(['2570', '2569'], '2570')).toEqual(['2570', '2569', '2568']);
  });

  it('retains older historical years already present in availableYears', () => {
    expect(buildSyncBudgetYears(['2569', '2566'], '2570')).toEqual([
      '2570',
      '2569',
      '2568',
      '2566',
    ]);
  });

  it('falls back to current + backfill window when availableYears is empty or undefined', () => {
    expect(buildSyncBudgetYears([], '2570')).toEqual(['2570', '2569', '2568']);
    expect(buildSyncBudgetYears(undefined, '2570')).toEqual(['2570', '2569', '2568']);
  });

  it('clamps backfill years at MIN_BUDGET_YEAR without emitting out-of-range years', () => {
    expect(buildSyncBudgetYears([], String(MIN_BUDGET_YEAR))).toEqual([String(MIN_BUDGET_YEAR)]);
    expect(buildSyncBudgetYears([], String(MIN_BUDGET_YEAR + 1))).toEqual([
      String(MIN_BUDGET_YEAR + 1),
      String(MIN_BUDGET_YEAR),
    ]);
  });

  it('filters invalid entries and deduplicates cleanly', () => {
    expect(buildSyncBudgetYears(['2569', 'invalid', '2570', '2569'], '2570')).toEqual([
      '2570',
      '2569',
      '2568',
    ]);
  });
});
