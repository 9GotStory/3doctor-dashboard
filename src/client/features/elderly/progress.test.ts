import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import { buildCoverageLine, buildGroupRows, buildHeadline, describePace } from './progress';
import { makeTotal } from './test-fixtures';

// 85 of 365 days: 23.3% of the fiscal year
const NOW = new Date('2026-12-24T05:00:00Z');
const running = getFiscalYearProgress('2570', NOW);
const past = getFiscalYearProgress('2569', NOW);

const work = (screened: number, waiting: number) => ({ screened, waiting });

describe('buildHeadline (#104)', () => {
  it.each([
    [
      work(7358, 5263),
      'ผู้สูงอายุ 7,358 คน จาก 12,621 คน ได้รับการคัดกรองแล้ว คิดเป็นร้อยละ 58.3 ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3',
    ],
    [work(0, 40), 'ยังไม่มีผู้สูงอายุได้รับการคัดกรอง จากทั้งหมด 40 คน ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3'],
    [work(40, 0), 'ผู้สูงอายุในบัญชี 40 คน ได้รับการคัดกรองครบทุกคนแล้ว ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3'],
    [null, 'ยังไม่มีรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก'],
    [work(0, 0), 'ยังไม่มีรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก'],
  ])('sums up %j', (total, expected) => {
    expect(buildHeadline(total, running).join('')).toBe(expected);
  });

  it('never rounds up to everyone, and finds nobody "yet" in a year that has ended', () => {
    expect(buildHeadline(work(12620, 1), running).join('')).toContain('มากกว่าร้อยละ 99.9 ');
    expect(buildHeadline(null, past)).toEqual(['ไม่พบรายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก']);
  });

  it('compares a year that has ended with no elapsed time', () => {
    expect(buildHeadline(work(94, 6), past).join('')).toBe(
      'ผู้สูงอายุ 94 คน จาก 100 คน ได้รับการคัดกรอง คิดเป็นร้อยละ 94.0 ',
    );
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

describe('describePace (#104)', () => {
  const pace = (screened: number, waiting: number, shares: number[] = []) =>
    describePace(work(screened, waiting), running, '2570', shares);

  it('ahead of time: says when everyone is screened, and which units are not ahead', () => {
    expect(pace(7358, 5263, [5, 20, 60, 97])).toBe(
      'การคัดกรองคืบหน้าเร็วกว่าเวลาที่ผ่านไป ผู้สูงอายุได้รับการคัดกรองแล้วร้อยละ 58.3 ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3 ' +
        'ที่ผ่านมาคัดกรองได้เฉลี่ยวันละ 87 คน หากคัดกรองในอัตรานี้ต่อไป จะครบทุกคนในอีกประมาณ 61 วัน ' +
        'อย่างไรก็ตาม หน่วยบริการ 2 แห่งยังคัดกรองได้ต่ำกว่าร้อยละ 23.3',
    );
    // A single unit is the whole area already
    expect(pace(60, 40, [60])).not.toContain('อย่างไรก็ตาม');
  });

  it('behind time: says how fast the work must go', () => {
    expect(pace(92, 839)).toBe(
      'การคัดกรองยังคืบหน้าช้ากว่าเวลาที่ผ่านไป ผู้สูงอายุได้รับการคัดกรองแล้วร้อยละ 9.9 ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3 ' +
        'ที่ผ่านมาคัดกรองได้เฉลี่ยวันละ 1.1 คน หากต้องการให้ครบทุกคนภายในวันสิ้นปีงบประมาณ ต้องคัดกรองเพิ่มเป็นวันละประมาณ 3.0 คน',
    );
  });

  it('words nobody screened, everybody screened and the last day without an odd rate', () => {
    expect(pace(0, 840)).toBe(
      'ยังไม่มีผู้ใดได้รับการคัดกรอง ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3 หากต้องการให้ครบทุกคนภายในวันสิ้นปีงบประมาณ ต้องคัดกรองวันละประมาณ 3.0 คน',
    );
    expect(pace(40, 0)).toBe('ผู้สูงอายุในบัญชีได้รับการคัดกรองครบทุกคนแล้ว ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ 23.3');
    const lastDay = getFiscalYearProgress('2570', new Date('2027-09-30T05:00:00Z'));
    expect(describePace(work(90, 10), lastDay, '2570', [])).not.toMatch(/วันละ|อีกประมาณ/);
  });

  it('gives a past year its result, with nothing left to do', () => {
    expect(describePace(work(94, 6), past, '2569', [94])).toBe(
      'เมื่อสิ้นปีงบประมาณ 2569 ผู้สูงอายุได้รับการคัดกรองร้อยละ 94.0 และมี 6 คนที่ไม่ได้รับการคัดกรอง',
    );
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
