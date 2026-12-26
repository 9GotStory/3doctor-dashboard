import { describe, expect, it } from 'vitest';
import { buildBacklogBins } from './backlog';

describe('the histogram of people waiting per อสม.', () => {
  const backlog = [
    { waiting: 1, volunteers: 4 },
    { waiting: 5, volunteers: 10 },
    { waiting: 9, volunteers: 4 },
    { waiting: 15, volunteers: 1 },
    { waiting: 24, volunteers: 1 },
  ];

  it('keeps every number of people as a column and gathers the last ones', () => {
    const bins = buildBacklogBins(backlog);
    expect(bins).toHaveLength(15);
    expect(bins[1]).toEqual({ waiting: 2, volunteers: 0 });
    expect(bins.at(-1)).toEqual({ waiting: 15, volunteers: 2 });
    expect(bins.reduce((sum, b) => sum + b.volunteers, 0)).toBe(20);
  });
});
