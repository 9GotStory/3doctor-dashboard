import { describe, expect, it } from 'vitest';
import type { CarbSummaryResponse } from '@/types/api';
import { makeSummary } from './test-fixtures';
import { computeUnitPerformance } from './unit-performance';

const makeUnit = (
  unitCode: string,
  volunteers: number,
  stages: CarbSummaryResponse['units'][number]['stages'],
) => {
  const [unit] = makeSummary().units;
  if (!unit) throw new Error('Expected a unit');
  return { ...unit, unitCode, unitName: `หน่วย ${unitCode}`, volunteers, stages };
};

describe('computeUnitPerformance', () => {
  it('gives the share per item, lowest unit first, with a row for unknown units and none for empty ones', () => {
    const none = { notStarted: 0, selfOnly: 0, citizensOnly: 0, complete: 0 };
    const data = computeUnitPerformance([
      makeUnit('90001', 3, { ...none, selfOnly: 1, citizensOnly: 0, complete: 2 }),
      makeUnit('90002', 2, { ...none, notStarted: 2 }),
      makeUnit('90003', 0, none),
      makeUnit('', 5, { ...none, complete: 5 }),
    ]);
    expect(data.map((d) => [d.unit, d.averagePercent])).toEqual([
      ['หน่วย 90002', 0],
      ['หน่วย 90001', 83.4],
      ['หน่วย ', 100],
    ]);
    expect(data[1]?.statuses.map((s) => [s.done, s.percent])).toEqual([
      [3, 100],
      [2, 66.7],
    ]);
  });
});
