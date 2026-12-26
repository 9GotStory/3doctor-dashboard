import { describe, expect, it } from 'vitest';
import { getRiskShareBin, RISK_SHARE_BINS } from '@shared/index';
import { buildShareBins, buildUniformGroups } from './record-spread';
import { makeResults } from './test-fixtures';

describe('how the results spread over the อสม. (#106)', () => {
  it('names every bin like the Worker fills it', () => {
    const bins = buildShareBins(Array.from({ length: RISK_SHARE_BINS }, (_, i) => i));
    const nameOf = (atRisk: number, people: number) =>
      bins[getRiskShareBin(atRisk, people)]?.longName;
    expect(nameOf(0, 8)).toBe('ทุกคนมีผลปกติ');
    expect(nameOf(1, 10)).toBe('พบความเสี่ยงไม่เกิน 10%');
    expect(nameOf(2, 10)).toBe('พบความเสี่ยงมากกว่า 10% ถึง 20%');
    expect(nameOf(19, 20)).toBe('พบความเสี่ยงมากกว่า 90% แต่ไม่ถึง 100%');
    expect(nameOf(8, 8)).toBe('ทุกคนพบความเสี่ยง');
    expect(bins.map((bin) => bin.name).slice(0, 4)).toEqual(['0', '1–10', '11–20', '21–30']);
    expect(bins.filter((bin) => bin.isUniform).map((bin) => bin.name)).toEqual(['0', '100']);
  });

  it('shows only the units that have some, beside their อสม. who can be compared', () => {
    const { groups, others } = buildUniformGroups(makeResults().units);
    expect(groups.map((g) => [g.code, g.total, g.stages, g.note])).toEqual([
      ['90003', 4, { risk: 1, normal: 3 }, 'จาก 10 คน'],
      ['90001', 4, { risk: 1, normal: 3 }, 'จาก 10 คน'],
    ]);
    expect(others).toBe(1);
  });
});
