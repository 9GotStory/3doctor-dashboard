import { describe, expect, it } from 'vitest';
import {
  buildDashboardBudgetYears,
  buildModulePayload,
  buildSyncBudgetYears,
  getCurrentBudgetYear,
  LEGACY_BUDGET_YEAR,
  MAX_BUDGET_YEAR,
  MIN_BUDGET_YEAR,
  MODULE_CONFIG,
  MODULE_GROUPS,
  MODULE_KEYS,
  normalizeBudgetYear,
  resolveModuleKeys,
} from './budget-year';

describe('getCurrentBudgetYear', () => {
  it('rolls over on Oct 1 00:00:00 ICT (UTC+7)', () => {
    // 2026-09-30 23:59:59 ICT -> still FY 2569
    expect(getCurrentBudgetYear(new Date('2026-09-30T16:59:59.000Z'))).toBe('2569');
    // 2026-10-01 00:00:00 ICT -> rolls to FY 2570
    expect(getCurrentBudgetYear(new Date('2026-09-30T17:00:00.000Z'))).toBe('2570');
    // 2026-12-31 23:59:59 ICT -> FY 2570
    expect(getCurrentBudgetYear(new Date('2026-12-31T16:59:59.000Z'))).toBe('2570');
    // 2027-01-01 00:00:00 ICT -> FY 2570
    expect(getCurrentBudgetYear(new Date('2026-12-31T17:00:00.000Z'))).toBe('2570');
  });

  it('accepts ISO strings and epoch timestamps and throws on invalid dates', () => {
    expect(getCurrentBudgetYear('2026-09-30T17:00:00.000Z')).toBe('2570');
    expect(getCurrentBudgetYear(Date.UTC(2026, 8, 30, 16, 59, 59))).toBe('2569');
    expect(() => getCurrentBudgetYear(new Date('not-a-date'))).toThrow(/Invalid date/);
  });
});

describe('normalizeBudgetYear', () => {
  it('accepts valid 4-digit BE years in [2565, 2650]', () => {
    expect(MIN_BUDGET_YEAR).toBe(2565);
    expect(MAX_BUDGET_YEAR).toBe(2650);
    expect(LEGACY_BUDGET_YEAR).toBe('2569');

    expect(normalizeBudgetYear('2565')).toBe('2565');
    expect(normalizeBudgetYear(2569)).toBe('2569');
    expect(normalizeBudgetYear(' 2570 ')).toBe('2570');
    expect(normalizeBudgetYear('2650')).toBe('2650');
  });

  it('fails closed (null) on out-of-range, CE, malformed, and injection inputs', () => {
    const invalidInputs: unknown[] = [
      '2564',
      '2651',
      '2026',
      'USERS',
      '../META',
      '2570; DROP TABLE sync_meta;--',
      '2570_EXTRA',
      '2570\n',
      2569.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '',
      '   ',
      null,
      undefined,
      {},
      ['2570'],
    ];

    for (const input of invalidInputs) {
      expect(normalizeBudgetYear(input), `input=${JSON.stringify(input)}`).toBeNull();
    }
  });
});

describe('MODULE_CONFIG, MODULE_GROUPS, and buildModulePayload', () => {
  it('exposes frozen MODULE_CONFIG with expected year param names and headerRows', () => {
    expect(Object.isFrozen(MODULE_CONFIG)).toBe(true);
    expect(Object.isFrozen(MODULE_CONFIG.NCDS)).toBe(true);
    expect(Object.isFrozen(MODULE_GROUPS)).toBe(true);
    expect(MODULE_KEYS).toEqual(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK']);

    expect(MODULE_CONFIG.NCDS.budgetYearParam).toBe('report_budget');
    expect(MODULE_CONFIG.NCDS.headerRows).toBe(1);
    expect(MODULE_CONFIG.CARB.budgetYearParam).toBe('report_budget');
    expect(MODULE_CONFIG.CARB.headerRows).toBe(1);
    expect(MODULE_CONFIG.ELDERLY_WAIT.budgetYearParam).toBe('bgYear');
    expect(MODULE_CONFIG.ELDERLY_WAIT.headerRows).toBe(1);
    expect(MODULE_CONFIG.ELDERLY_OK.budgetYearParam).toBe('bgYear');
    expect(MODULE_CONFIG.ELDERLY_OK.headerRows).toBe(2);

    expect(resolveModuleKeys('ELDERLY')).toEqual(['ELDERLY_WAIT', 'ELDERLY_OK']);
    expect(resolveModuleKeys('ALL')).toEqual(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK']);
    expect(resolveModuleKeys('INVALID')).toBeNull();
  });

  it('builds dynamic payloads with report_budget for NCDS/CARB and bgYear for ELDERLY', () => {
    const ncds2570 = buildModulePayload(MODULE_CONFIG.NCDS, '2570');
    expect(ncds2570).toContain('report_budget=2570');
    expect(ncds2570).not.toContain('report_budget=2569');

    const carb2570 = buildModulePayload('CARB', 2570);
    expect(carb2570).toContain('report_budget=2570');
    // Idempotent replacement when param already exists
    const carb2571 = buildModulePayload(
      { key: 'CARB', payload: carb2570, budgetYearParam: 'report_budget' },
      '2571',
    );
    expect(carb2571.match(/report_budget=/g)).toHaveLength(1);
    expect(carb2571).toContain('report_budget=2571');

    const ew2570 = buildModulePayload(MODULE_CONFIG.ELDERLY_WAIT, '2570');
    expect(ew2570).toContain('bgYear=2570');
    expect(ew2570).not.toContain('bgYear=2569');

    const eo2568 = buildModulePayload('ELDERLY_OK', '2568');
    expect(eo2568).toContain('bgYear=2568');
  });

  it('throws fail-closed on invalid budgetYear in buildModulePayload', () => {
    expect(() => buildModulePayload(MODULE_CONFIG.NCDS, 'USERS')).toThrow(/Invalid budgetYear/);
    expect(() => buildModulePayload('ELDERLY_OK', '2026')).toThrow(/Invalid budgetYear/);
  });
});

describe('buildDashboardBudgetYears and buildSyncBudgetYears', () => {
  it('returns descending deduplicated years including currentBudgetYear', () => {
    expect(buildDashboardBudgetYears(['2568', '2569', 'invalid'], '2570')).toEqual([
      '2570',
      '2569',
      '2568',
    ]);
    expect(buildSyncBudgetYears(['2569'], '2570')).toEqual(['2570', '2569', '2568']);
    expect(buildSyncBudgetYears([], '2566')).toEqual(['2566', '2565']);
  });
});
