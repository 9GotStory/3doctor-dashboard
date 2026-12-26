import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { buildCoverageLine, buildGroupRows, buildHeadline } from './progress';
import { makeTotal } from './test-fixtures';

// 85 of 365 days: 23.3% of the fiscal year
const NOW = new Date('2026-12-24T05:00:00Z');
const running = getFiscalYearProgress('2570', NOW);
const past = getFiscalYearProgress('2569', NOW);

const work = (screened: number, waiting: number) => ({ screened, waiting });

describe('buildHeadline (#104, #162)', () => {
  it.each([
    [work(7358, 5263), 'ผู้สูงอายุ 7,358 จาก 12,621 คน ได้รับการคัดกรองแล้ว'],
    [work(0, 40), 'ผู้สูงอายุทั้ง 40 คนยังไม่ได้รับการคัดกรอง'],
    [work(40, 0), 'ผู้สูงอายุ 40 คนได้รับการคัดกรองครบทุกคนแล้ว'],
    [null, 'ยังไม่มีรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก'],
    [work(0, 0), 'ยังไม่มีรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก'],
  ])('sums up %j', (total, expected) => {
    expect(buildHeadline(total, true)).toBe(expected);
  });

  it('says nothing "yet" of a year that has ended', () => {
    expect(buildHeadline(null, false)).toBe('ไม่พบรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก');
    expect(buildHeadline(work(0, 40), false)).toBe('ผู้สูงอายุทั้ง 40 คนไม่ได้รับการคัดกรอง');
    expect(buildHeadline(work(94, 6), false)).toBe('ผู้สูงอายุ 94 จาก 100 คน ได้รับการคัดกรอง');
  });
});

describe('buildGroupRows (#104)', () => {
  it('puts everybody with a known result in one of the four groups', () => {
    const rows = buildGroupRows(makeTotal(), true);
    expect(rows.map((r) => [r.name, r.count])).toEqual([
      ['ยังรอคัดกรอง', 40],
      ['คัดกรองแล้ว ผลปกติทุกด้าน', 32],
      ['พบความเสี่ยง 1 ถึง 2 ด้าน', 20],
      ['พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป', 8],
    ]);
    expect(buildGroupRows(makeTotal(), false)[0]?.name).toBe('ไม่ได้รับการคัดกรอง');
  });
});

describe('buildCoverageLine (#104)', () => {
  it('draws the average through today until everyone is screened', () => {
    const line = buildCoverageLine(makeTotal(), running, '2570');
    const measured = line.filter((p) => p.measured !== undefined);
    expect(measured).toEqual([
      expect.objectContaining({ measured: 60, average: 60, dateLabel: '24 ธ.ค. 2569' }),
    ]);
    // The snapshot of 24 December stands on the "today" line of that day
    expect(measured[0]?.x).toBe(running.elapsedPercent);
    const average = line.filter((p) => p.average !== undefined);
    expect(average.map((p) => Math.round(p.average ?? -1))).toEqual([0, 60, 100]);
    expect(average.at(-1)?.x).toBeCloseTo(38.8, 1);
    expect(line.map((p) => p.x)).toEqual(line.map((p) => p.x).toSorted((a, b) => a - b));
  });

  it('stops the average at the end of the year when it falls short', () => {
    const line = buildCoverageLine({ ...work(10, 90), trend: [] }, running, '2570');
    expect(line.at(-1)).toMatchObject({ x: 100, even: 100 });
    expect(line.at(-1)?.average).toBeCloseTo(42.9, 1);
  });

  it('leaves out days of another year, empty days, and any average without work', () => {
    const trend = [
      { date: '2026-09-30', ...work(1, 1) },
      { date: '2026-10-01', ...work(0, 0) },
      { date: '2027-10-01', ...work(1, 1) },
    ];
    const line = buildCoverageLine({ ...work(0, 100), trend }, running, '2570');
    expect(line).toEqual([
      { x: 0, even: 0 },
      { x: 100, even: 100 },
    ]);
    expect(buildCoverageLine({ ...work(94, 6), trend: null }, past, '2569')).toHaveLength(2);
  });
});
