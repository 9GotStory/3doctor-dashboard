import { describe, expect, it } from 'vitest';
import { formatBin } from '@/features/report/head-count-bins';
import { buildCitizensBins, describeCitizens, findTypicalRange } from './citizens';
import { makeCitizens } from './test-fixtures';

const RUNNING = { budgetYear: '2570', isRunning: true };
const ENDED = { budgetYear: '2569', isRunning: false };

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

describe('findTypicalRange (#89)', () => {
  it.each([
    ['the narrowest run with more than half', { 1: 2, 10: 3, 11: 4, 12: 3, 20: 2 }, [10, 12]],
    ['a single count', { 0: 1, 10: 5, 11: 1 }, [10, 10]],
    ['not exactly half', { 0: 2, 10: 2 }, null],
    ['the fuller of two runs of one width', { 5: 3, 6: 3, 7: 4, 20: 1 }, [6, 7]],
  ])('finds %s', (_, counts, expected) => {
    expect(findTypicalRange(makeCitizens(counts))).toEqual(expected);
  });

  it('counts those without a head count among all อสม.', () => {
    expect(findTypicalRange(makeCitizens({ 10: 3 }, 3))).toBeNull();
  });
});

describe('describeCitizens (#89)', () => {
  const typical = makeCitizens({ 0: 1, 10: 3, 11: 3, 12: 3 });

  it('compares with the typical range of the year before', () => {
    expect(describeCitizens(makeCitizens({ 0: 4, 1: 2, 9: 3 }), typical, RUNNING)).toBe(
      'ในปีงบประมาณ 2569 อสม. ส่วนใหญ่คัดกรองประชาชนได้คนละ 10 ถึง 11 คน ส่วนปีนี้มี อสม. 4 คนที่ยังไม่ได้คัดกรองประชาชน และมี 2 คนที่คัดกรองได้เพียงคนละ 1 คน',
    );
  });

  it.each([
    [{ 3: 2 }, 'ปีนี้ อสม. ทุกคนคัดกรองประชาชนแล้ว'],
    [{ 1: 1, 3: 2 }, 'ปีนี้ อสม. ทุกคนคัดกรองประชาชนแล้ว โดยมี 1 คนที่คัดกรองได้เพียง 1 คน'],
    [{ 1: 3 }, 'ปีนี้ อสม. ทุกคนคัดกรองประชาชนแล้ว แต่ได้เพียงคนละ 1 คน'],
    [{ 0: 2 }, 'ปีนี้ยังไม่มี อสม. คนใดคัดกรองประชาชน'],
    [{ 0: 2, 3: 1 }, 'ปีนี้มี อสม. 2 คนที่ยังไม่ได้คัดกรองประชาชน'],
  ])('words %j without a zero count or a missing year', (counts, expected) => {
    expect(describeCitizens(makeCitizens(counts), null, RUNNING)).toBe(expected);
  });

  it.each([
    [{ 26: 3 }, 'อสม. ส่วนใหญ่คัดกรองประชาชนได้คนละตั้งแต่ 26 คนขึ้นไป'],
    [{ 10: 3 }, 'อสม. ส่วนใหญ่คัดกรองประชาชนได้คนละ 10 คน'],
    [{ 10: 1 }, 'อสม. 1 คนคัดกรองประชาชนได้ 10 คน'],
    [{ 0: 3, 5: 1 }, 'อสม. 1 คน จาก 4 คน คัดกรองประชาชนแล้ว'],
    [{ 0: 3 }, 'ไม่มี อสม. คนใดคัดกรองประชาชน'],
  ])('words the year before for %j', (counts, expected) => {
    expect(describeCitizens(makeCitizens({ 3: 1 }), makeCitizens(counts), RUNNING)).toBe(
      `ในปีงบประมาณ 2569 ${expected} ส่วนปีนี้ อสม. ทุกคนคัดกรองประชาชนแล้ว`,
    );
  });

  it('does not say "yet" about a year that has ended', () => {
    expect(describeCitizens(makeCitizens({ 0: 1, 3: 1 }), null, ENDED)).toBe(
      'ปีงบประมาณ 2569 มี อสม. 1 คนที่ไม่ได้คัดกรองประชาชน',
    );
    expect(describeCitizens(makeCitizens({ 0: 1 }), null, ENDED)).toBe(
      'ปีงบประมาณ 2569 ไม่มี อสม. คนใดคัดกรองประชาชน',
    );
  });
});
