import { describe, expect, it } from 'vitest';
import type { JobWork } from '@/types/api';
import {
  buildColumns,
  buildUnitWork,
  describeColumn,
  describeMissingWork,
  describeWork,
} from './work-by-period';

const week = { budgetYear: '2570', days: 7, from: '2026-12-20', to: '2026-12-26' } as const;
const year = { budgetYear: '2570', days: 365, from: '2026-10-01', to: '2026-12-26' } as const;
const unit = (unitCode: string, total: number, added: number, remaining: number) => ({
  unitCode,
  unitName: `หน่วย ${unitCode}`,
  total,
  added,
  remaining,
});

/** Kept since 23 December, with no sync on the 25th. */
const work: JobWork = {
  total: 1300,
  since: '2026-12-23',
  until: '2026-12-26',
  days: [
    { date: '2026-12-24', added: 30 },
    { date: '2026-12-26', added: 270 },
  ],
  units: [unit('A', 500, 0, 40), unit('B', 700, 300, 5), unit('C', 90, 0, 0), unit('D', 10, 0, 90)],
};

describe('buildColumns', () => {
  it('covers every day of a short period, and tells no sync from no work', () => {
    const columns = buildColumns(week, work);
    expect(columns.map((c) => c.day)).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
    expect(columns.map((c) => c.added)).toEqual([null, null, null, null, 30, null, 270]);
    expect(columns.map((c) => c.isUnrecorded)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(columns.at(-1)).toMatchObject({ label: '26 ธ.ค.', countsFrom: '2026-12-24' });
  });

  it('marks nothing as unrecorded when the first day counts from before the period', () => {
    const columns = buildColumns({ ...week, from: '2026-12-24' }, work);
    expect(columns.every((c) => !c.isUnrecorded)).toBe(true);
    expect(columns[0]?.countsFrom).toBe('2026-12-23');
  });

  it('adds up weeks that end today for a long period', () => {
    const columns = buildColumns(year, work);
    expect(columns).toHaveLength(13);
    expect(columns[0]?.day).toBe('2026-10-03');
    expect(columns.at(-1)).toMatchObject({ day: '2026-12-26', added: 300, isUnrecorded: false });
    expect(columns.at(-2)).toMatchObject({ day: '2026-12-19', added: null, isUnrecorded: true });
  });
});

describe('describeWork', () => {
  it('gives the work added and since when it is counted', () => {
    expect(describeWork(week, work, 'elderly', true)).toEqual({
      headline: '7 วันที่ผ่านมา คัดกรองผู้สูงอายุเพิ่ม 300 คน',
      dates: 'นับตั้งแต่วันที่ 23 ธ.ค. 2569 ถึงวันที่ 26 ธ.ค. 2569 ก่อนหน้านั้นไม่มีข้อมูลรายวัน',
    });
    expect(describeWork({ ...week, from: '2026-12-24' }, work, 'ncds', true)).toEqual({
      headline: '7 วันที่ผ่านมา มี อสม. เริ่มงาน 5\u00a0บทบาท NCDs เพิ่ม 300 คน',
      dates: 'นับตั้งแต่วันที่ 23 ธ.ค. 2569 ถึงวันที่ 26 ธ.ค. 2569',
    });
  });

  it('gives the work so far for the whole year, and what the columns leave out', () => {
    expect(describeWork(year, work, 'elderly', true)).toEqual({
      headline: 'ตั้งแต่ต้นปีงบประมาณ คัดกรองผู้สูงอายุแล้ว 1,300 คน',
      dates:
        'ข้อมูลวันที่ 26 ธ.ค. 2569 กราฟไม่รวม 1,000 คนที่นับได้ถึงวันที่ 23 ธ.ค. 2569 เพราะช่วงนั้นไม่มีข้อมูลรายวัน',
    });
    // Kept from the first day of the year: the columns leave nothing out
    expect(describeWork(year, { ...work, total: 300 }, 'carb', true).dates).toBe(
      'ข้อมูลวันที่ 26 ธ.ค. 2569',
    );
    expect(describeWork(year, { ...work, days: [] }, 'carb', true).dates).toBe(
      'ข้อมูลวันที่ 26 ธ.ค. 2569 ซึ่งเป็นวันเดียวที่มีข้อมูลรายวัน จึงไม่มีกราฟ',
    );
  });

  it('tells the start of the year from missing days, also after new year', () => {
    const note = 'ก่อนหน้านั้นไม่มีข้อมูลรายวัน';
    const inFebruary = { ...work, since: '2027-02-03', until: '2027-02-05' };
    expect(
      describeWork({ ...week, from: '2027-01-30' }, inFebruary, 'elderly', true).dates,
    ).toContain(note);
    const inOctober = { ...work, since: '2026-10-01', until: '2026-10-03' };
    expect(
      describeWork({ ...week, from: '2026-10-01' }, inOctober, 'elderly', true).dates,
    ).not.toContain(note);
  });

  it.each([
    [0, true, '7 วันที่ผ่านมา ไม่มีผู้สูงอายุที่คัดกรองเพิ่ม'],
    [-3, true, '7 วันที่ผ่านมา จำนวนผู้สูงอายุที่ได้รับการคัดกรองลดลง 3 คน'],
    [5, false, '7 วันสุดท้ายของปีงบประมาณ คัดกรองผู้สูงอายุเพิ่ม 5 คน'],
  ])('words %i added (year running: %s)', (added, isRunning, headline) => {
    const days = [{ date: '2026-12-26', added }];
    expect(describeWork(week, { ...work, days }, 'elderly', isRunning).headline).toBe(headline);
  });
});

describe('describeMissingWork', () => {
  const oneDay = { ...work, since: '2026-12-26', days: [] };

  it('says why there is nothing to compare', () => {
    expect(describeMissingWork(week, null, true)).toContain('ยังไม่มีข้อมูลรายวันของงานนี้');
    expect(describeMissingWork(week, null, false)).toContain('ไม่มีข้อมูลรายวัน');
    expect(describeMissingWork(week, oneDay, true)).toBe(
      'มีข้อมูลเพียงวันเดียว คือวันที่ 26 ธ.ค. 2569 ผลงานที่เพิ่มจะแสดงหลังการซิงก์ครั้งถัดไป',
    );
    const old = { ...oneDay, since: '2026-12-10', until: '2026-12-10' };
    expect(describeMissingWork(week, old, true)).toBe(
      'ไม่มีการซิงก์ข้อมูลในช่วงนี้ ข้อมูลล่าสุดเป็นของวันที่ 10 ธ.ค. 2569',
    );
  });

  it('is silent when there is work to show', () => {
    expect(describeMissingWork(week, work, true)).toBeNull();
    // One day is enough for the work so far
    expect(describeMissingWork(year, oneDay, true)).toBeNull();
  });
});

describe('buildUnitWork', () => {
  it('puts the most work first, then the most left, and does not blame a finished unit', () => {
    const { title, rows } = buildUnitWork(7, work, 'elderly', true);
    expect(title).toBe('หน่วยบริการที่ไม่มีผลงานเพิ่ม 2 จาก 4 แห่ง');
    expect(rows.map((r) => [r.code, r.text, r.percent])).toEqual([
      ['B', '+300 คน', 100],
      ['D', 'รอ 90 คน', 0],
      ['A', 'รอ 40 คน', 0],
      ['C', 'ครบแล้ว', 0],
    ]);
    expect(buildUnitWork(7, work, 'ncds', true).rows[1]?.text).toBe('ยังไม่เริ่ม 90 คน');
    expect(buildUnitWork(7, work, 'ncds', false).rows[1]?.text).toBe('ไม่ได้เริ่ม 90 คน');
  });

  it('gives the work so far for the whole year', () => {
    const { title, rows } = buildUnitWork(365, work, 'carb', true);
    expect(title).toBe('จำนวน อสม. ที่เริ่มงานนับคาร์บของแต่ละหน่วยบริการ');
    expect(rows.map((r) => [r.code, r.text])).toEqual([
      ['B', '700 คน'],
      ['A', '500 คน'],
      ['C', '90 คน'],
      ['D', '10 คน'],
    ]);
  });

  it('names the units without any work in the whole year', () => {
    const units = [unit('A', 12, 0, 3), unit('B', 0, 0, 90)];
    const { title, rows } = buildUnitWork(365, { units }, 'elderly', true);
    expect(title).toBe('หน่วยบริการที่ไม่มีผลงาน 1 จาก 2 แห่ง');
    expect(rows.map((r) => r.text)).toEqual(['12 คน', 'รอ 90 คน']);
  });
});

describe('describeColumn', () => {
  it('keeps a week inside the fiscal year', () => {
    expect(describeColumn(buildColumns(year, work)[0]!)).toEqual({
      date: '1 ต.ค. ถึง 3 ต.ค. 2569',
      result: 'ไม่มีข้อมูลรายวัน',
      source: null,
    });
  });

  it('gives the figure, a decrease, or a day without a sync', () => {
    const days = [{ date: '2026-12-26', added: -5 }];
    const columns = buildColumns(week, { ...work, days });
    expect(describeColumn(columns.at(-1)!)).toEqual({
      date: '26 ธ.ค. 2569',
      result: 'ลดลง 5 คน',
      source: 'นับจากการซิงก์วันที่ 23 ธ.ค.',
    });
    expect(describeColumn(columns.at(-2)!).result).toBe('ไม่มีการซิงก์ข้อมูล');
  });
});
