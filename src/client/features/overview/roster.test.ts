import { describe, expect, it } from 'vitest';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { describeMostWaiting, matchesFilter, sortUnits, unitsHoldingMostWaiting } from './roster';
import { makeUnitRow } from './test-fixtures';

const ELAPSED = 23;
const codes = (rows: DashboardOverviewUnitRow[]) => rows.map((r) => r.unitCode);

const A = makeUnitRow('A', {
  elderlyCoveragePercent: 10,
  elderlyWait: 60,
  elderlyScreened: 7,
  ncdsTotal: 10,
  ncdsAvgPercent: 5,
  ncdsDone: [3, 0, 0, 0, 0, 0],
  ncdsNotStarted: 7,
  carbTotal: 10,
  carbAvgPercent: 5,
  carbDone: [1, 0],
  carbNotStarted: 9,
});
const B = makeUnitRow('B', {
  elderlyCoveragePercent: 50,
  elderlyWait: 30,
  elderlyScreened: 30,
  ncdsTotal: 10,
  ncdsAvgPercent: 5,
  ncdsDone: [1, 1, 0, 0, 1, 0],
  ncdsNotStarted: 8,
  carbTotal: 10,
  carbAvgPercent: 20,
  carbDone: [3, 1],
  carbNotStarted: 7,
});
const C = makeUnitRow('C', { elderlyCoveragePercent: 5, elderlyWait: 10, elderlyScreened: 1 });
const EMPTY = makeUnitRow('D', {});
const ROWS = [EMPTY, B, C, A];

describe('roster filters', () => {
  const match = (filter: Parameters<typeof matchesFilter>[1]) =>
    codes(ROWS.filter((r) => matchesFilter(r, filter, { elapsedPercent: ELAPSED, rows: ROWS })));

  it('"slow" needs all three jobs to have data and to be behind', () => {
    expect(match('slow')).toEqual(['A']);
  });

  it('"wait" keeps the units that together hold two thirds of the backlog', () => {
    expect(match('wait')).toEqual(['B', 'A']);
    expect(describeMostWaiting(ROWS)).toContain('90 คน จาก 100 คน');
    expect(describeMostWaiting([A])).toContain('60 คน จาก 60 คน');
    expect(unitsHoldingMostWaiting([])).toEqual(new Set());
    expect(unitsHoldingMostWaiting([EMPTY])).toEqual(new Set());
  });

  it('"visit" and "carb" need volunteers with no result, not missing data', () => {
    expect(match('visit')).toEqual(['A']);
    expect(match('carb')).toEqual(['A']);
  });

  it('"all" keeps every unit', () => {
    expect(match('all')).toHaveLength(4);
  });
});

describe('sortUnits', () => {
  it.each([
    ['progress', ['C', 'A', 'B', 'D']],
    ['wait', ['A', 'B', 'C', 'D']],
    ['ncds', ['B', 'A', 'C', 'D']],
    ['carb', ['A', 'B', 'C', 'D']],
    ['name', ['A', 'B', 'C', 'D']],
  ] as const)('sorts by %s with units without data last', (key, expected) => {
    expect(codes(sortUnits(ROWS, key))).toEqual(expected);
  });
});
