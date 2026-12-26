import { describe, expect, it } from 'vitest';
import { formatBin } from '@/features/report/head-count-bins';
import { buildCitizensBins, explainNoCounts, hasColumns } from './citizens';
import { makeCitizens } from './test-fixtures';

describe('buildCitizensBins (#89)', () => {
  it('has columns for 1 to 25 and 26 or more, and none for nobody', () => {
    const bins = buildCitizensBins(makeCitizens({ 0: 9, 1: 2, 26: 1 }), makeCitizens({ 1: 4 }));
    expect(bins).toHaveLength(26);
    expect(bins[0]).toEqual({ citizens: 1, volunteers: 2, previous: 4 });
    expect(bins.at(-1)).toEqual({ citizens: 26, volunteers: 1, previous: 0 });
    expect(formatBin(25)).toBe('25 คน');
    expect(formatBin(26)).toBe('26 คนขึ้นไป');
  });

  it('keeps a missing year apart from a year with zeros', () => {
    const previous = (last: Parameters<typeof buildCitizensBins>[1]) =>
      buildCitizensBins(makeCitizens({ 1: 1 }), last)[0]?.previous;
    expect(previous(null)).toBeNull();
    expect(previous(makeCitizens({ 0: 2 }))).toBe(0);
    // Done, but no status states a head count
    expect(previous(makeCitizens({ 0: 2 }, 3))).toBeNull();
  });
});

describe('a year without columns (#162)', () => {
  it('draws a chart when either year has figures', () => {
    const none = makeCitizens({ 0: 2 });
    expect(hasColumns(buildCitizensBins(none, null))).toBe(false);
    expect(hasColumns(buildCitizensBins(none, makeCitizens({ 10: 1 })))).toBe(true);
  });

  it('tells nobody screened from a missing head count', () => {
    expect(explainNoCounts(makeCitizens({ 0: 2, 3: 1 }), true)).toBeNull();
    expect(explainNoCounts(makeCitizens({ 0: 2 }), true)).toBe('ยังไม่มี อสม. ที่คัดกรองประชาชน');
    expect(explainNoCounts(makeCitizens({ 0: 2 }), false)).toBe('ไม่มี อสม. ที่คัดกรองประชาชน');
    expect(explainNoCounts(makeCitizens({ 0: 2 }, 1), true)).toContain('ไม่ได้ระบุ');
  });
});
