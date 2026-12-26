import { WHOLE_YEAR } from '@shared/index';
import type { DashboardTrendsResponse, JobWork } from '@/types/api';
import { BUDDHIST_ERA_OFFSET, formatCount, padStart, THAI_SHORT_MONTHS } from './format';

/** The words and rows of the ผลงานตามช่วงเวลา card (ADR-0024). */

export type WorkJob = keyof DashboardTrendsResponse['jobs'];

interface JobWords {
  name: string;
  /** After the period, as in `7 วันที่ผ่านมา …`. */
  added: (count: string) => string;
  total: (count: string) => string;
  none: string;
  /** What is counted, as a noun. */
  people: string;
  axis: string;
  /** The people left, while the year runs and after it has ended. */
  left: string;
  leftOut: string;
}

const volunteersOf = (job: string): Omit<JobWords, 'name'> => ({
  added: (n) => `มี อสม. เริ่ม${job}เพิ่ม ${n} คน`,
  total: (n) => `มี อสม. เริ่ม${job}แล้ว ${n} คน`,
  none: `ไม่มี อสม. เริ่ม${job}เพิ่ม`,
  people: `อสม. ที่เริ่ม${job}`,
  axis: 'จำนวน อสม. ที่เริ่มงานเพิ่ม',
  left: 'ยังไม่เริ่ม',
  leftOut: 'ไม่ได้เริ่ม',
});

export const JOB_WORDS: Record<WorkJob, JobWords> = {
  elderly: {
    name: 'คัดกรองผู้สูงอายุ',
    added: (n) => `คัดกรองผู้สูงอายุเพิ่ม ${n} คน`,
    total: (n) => `คัดกรองผู้สูงอายุแล้ว ${n} คน`,
    none: 'ไม่มีผู้สูงอายุที่คัดกรองเพิ่ม',
    people: 'ผู้สูงอายุที่ได้รับการคัดกรอง',
    axis: 'จำนวนผู้สูงอายุที่คัดกรองเพิ่ม',
    left: 'รอ',
    leftOut: 'ไม่ได้คัดกรอง',
  },
  ncds: { name: '5 บทบาท NCDs', ...volunteersOf('งาน 5\u00a0บทบาท NCDs ') },
  carb: { name: 'นับคาร์บ', ...volunteersOf('งานนับคาร์บ') },
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);

/** `YYYY-MM-DD`, already a day in Bangkok, as `24 ธ.ค.` */
export function formatDay(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${date} ${THAI_SHORT_MONTHS[(month ?? 1) - 1]}`;
}

/** `24 ธ.ค. 2569` */
export const formatFullDay = (day: string) =>
  `${formatDay(day)} ${Number(day.slice(0, 4)) + BUDDHIST_ERA_OFFSET}`;

export interface WorkColumn {
  /** The day, or the last day of the week. */
  day: string;
  /** The same day, or the first day of the week inside the period. */
  start: string;
  label: string;
  isWeek: boolean;
  /** `null` = no sync in this column. */
  added: number | null;
  /** The figure counts from the sync of this day. */
  countsFrom: string | null;
  /** Before daily figures were kept. */
  isUnrecorded: boolean;
}

/** One column per day, or per week for a long period, over the whole period. */
export function buildColumns(
  { days, from, to }: Pick<DashboardTrendsResponse, 'days' | 'from' | 'to'>,
  work: Pick<JobWork, 'since' | 'days'>,
): WorkColumn[] {
  const width = days > 30 ? 7 : 1;
  const columns: WorkColumn[] = [];
  for (let day = to; day >= from; day = addDays(day, -width)) {
    const weekStart = addDays(day, 1 - width);
    const start = weekStart > from ? weekStart : from;
    const isInside = ({ date }: { date: string }) => date >= start && date <= day;
    const recorded = work.days.filter(isInside);
    const firstIndex = work.days.findIndex(isInside);
    columns.push({
      day,
      start,
      label: formatDay(day),
      isWeek: width > 1,
      added: recorded.length > 0 ? sumAdded(recorded) : null,
      countsFrom: firstIndex < 0 ? null : (work.days[firstIndex - 1]?.date ?? work.since),
      isUnrecorded: day <= work.since,
    });
  }
  return columns.reverse();
}

const sumAdded = (days: JobWork['days']) => days.reduce((sum, { added }) => sum + added, 0);

/** The finding, and the dates behind it. */
export function describeWork(
  { budgetYear, days, from }: Pick<DashboardTrendsResponse, 'budgetYear' | 'days' | 'from'>,
  work: JobWork,
  job: WorkJob,
  isRunning: boolean,
): { headline: string; dates: string } {
  const words = JOB_WORDS[job];
  const added = sumAdded(work.days);
  const since = formatFullDay(work.since);
  const until = formatFullDay(work.until);

  if (days === WHOLE_YEAR) {
    const before = work.total - added;
    return {
      headline: `ตั้งแต่ต้นปีงบประมาณ ${words.total(formatCount(work.total))}`,
      dates:
        work.days.length === 0
          ? `ข้อมูลวันที่ ${until} ซึ่งเป็นวันเดียวที่มีข้อมูลรายวัน จึงไม่มีกราฟ`
          : before > 0
            ? `ข้อมูลวันที่ ${until} กราฟไม่รวม ${formatCount(before)} คนที่นับได้ถึงวันที่ ${since} เพราะช่วงนั้นไม่มีข้อมูลรายวัน`
            : `ข้อมูลวันที่ ${until}`,
    };
  }

  const period = isRunning ? `${days} วันที่ผ่านมา` : `${days} วันสุดท้ายของปีงบประมาณ`;
  const finding =
    added > 0
      ? words.added(formatCount(added))
      : added === 0
        ? words.none
        : `จำนวน${padStart(words.people)}ลดลง ${formatCount(-added)} คน`;
  const isFromYearStart = work.since === `${Number(budgetYear) - BUDDHIST_ERA_OFFSET - 1}-10-01`;
  const isCutShort = work.since >= from && !isFromYearStart;
  return {
    headline: `${period} ${finding}`,
    dates: `นับตั้งแต่วันที่ ${since} ถึงวันที่ ${until}${isCutShort ? ' ก่อนหน้านั้นไม่มีข้อมูลรายวัน' : ''}`,
  };
}

/** Why no work can be shown for the period, or `null` when it can. */
export function describeMissingWork(
  { days, from }: Pick<DashboardTrendsResponse, 'days' | 'from'>,
  work: JobWork | null,
  isRunning: boolean,
): string | null {
  if (!work) {
    return isRunning
      ? 'ยังไม่มีข้อมูลรายวันของงานนี้ ระบบบันทึกวันละครั้งหลังซิงก์ข้อมูล'
      : 'ไม่มีข้อมูลรายวันของงานนี้ในปีงบประมาณที่เลือก';
  }
  if (work.days.length > 0 || days === WHOLE_YEAR) return null;
  const date = formatFullDay(work.until);
  return work.since >= from
    ? `มีข้อมูลเพียงวันเดียว คือวันที่ ${date}${isRunning ? ' ผลงานที่เพิ่มจะแสดงหลังการซิงก์ครั้งถัดไป' : ''}`
    : `ไม่มีการซิงก์ข้อมูลในช่วงนี้ ข้อมูลล่าสุดเป็นของวันที่ ${date}`;
}

export interface UnitWorkRow {
  code: string;
  name: string;
  /** Length of the bar, from 0 to 100. */
  percent: number;
  text: string;
}

/** Most work first, then the most left to do. */
export function buildUnitWork(
  days: DashboardTrendsResponse['days'],
  { units }: Pick<JobWork, 'units'>,
  job: WorkJob,
  isRunning: boolean,
): { title: string; rows: UnitWorkRow[] } {
  const words = JOB_WORDS[job];
  const isWholeYear = days === WHOLE_YEAR;
  const count = (unit: JobWork['units'][number]) => (isWholeYear ? unit.total : unit.added);
  const sorted = units.toSorted((a, b) => count(b) - count(a) || b.remaining - a.remaining);
  const most = Math.max(1, ...units.map(count));

  const describe = (unit: JobWork['units'][number]) => {
    const done = count(unit);
    if (done > 0) return `${isWholeYear ? '' : '+'}${formatCount(done)} คน`;
    if (done < 0) return `ลดลง ${formatCount(-done)} คน`;
    return unit.remaining > 0
      ? `${isRunning ? words.left : words.leftOut} ${formatCount(unit.remaining)} คน`
      : 'ครบแล้ว';
  };

  const withoutWork = units.filter((unit) => count(unit) <= 0 && unit.remaining > 0).length;
  const share = `${withoutWork} จาก ${units.length} แห่ง`;
  return {
    title:
      withoutWork > 0
        ? `หน่วยบริการที่ไม่มีผลงาน${isWholeYear ? '' : 'เพิ่ม'} ${share}`
        : isWholeYear
          ? `จำนวน${padStart(words.people)}ของแต่ละหน่วยบริการ`
          : 'ผลงานที่เพิ่มของแต่ละหน่วยบริการ',
    rows: sorted.map((unit) => ({
      code: unit.unitCode,
      name: unit.unitName,
      percent: (Math.max(0, count(unit)) / most) * 100,
      text: describe(unit),
    })),
  };
}

/** One column in words, for its tooltip and for screen readers. */
export function describeColumn({
  day,
  start,
  isWeek,
  added,
  countsFrom,
  isUnrecorded,
}: WorkColumn) {
  return {
    date: isWeek ? `${formatDay(start)} ถึง ${formatFullDay(day)}` : formatFullDay(day),
    result:
      added !== null
        ? `${added < 0 ? 'ลดลง' : 'เพิ่ม'} ${formatCount(Math.abs(added))} คน`
        : isUnrecorded
          ? 'ไม่มีข้อมูลรายวัน'
          : 'ไม่มีการซิงก์ข้อมูล',
    source: countsFrom && `นับจากการซิงก์วันที่ ${formatDay(countsFrom)}`,
  };
}
