import type { DashboardTrendsResponse, JobWork } from '@/types/api';
import { BUDDHIST_ERA_OFFSET, formatCount, THAI_SHORT_MONTHS } from './format';

/** The words and rows of the ผลงานตามช่วงเวลา card (ADR-0024). */

export type WorkJob = keyof DashboardTrendsResponse['jobs'];

export const WHOLE_YEAR = 365;

interface JobWords {
  name: string;
  /** After the period, as in `7 วันที่ผ่านมา …`. */
  added: (count: string) => string;
  total: (count: string) => string;
  none: string;
  /** What is counted, as a noun. */
  people: string;
  verb: string;
  axis: string;
  left: (count: string) => string;
}

const volunteersOf = (job: string): Omit<JobWords, 'name'> => ({
  added: (n) => `มี อสม. เริ่ม${job}เพิ่ม ${n} คน`,
  total: (n) => `มี อสม. เริ่ม${job}แล้ว ${n} คน`,
  none: `ไม่มี อสม. เริ่ม${job}เพิ่ม`,
  people: ` อสม. ที่เริ่ม${job}แล้ว`,
  verb: 'เริ่มงาน',
  axis: 'จำนวน อสม. ที่เริ่มงานเพิ่ม',
  left: (n) => `ยังไม่เริ่ม ${n} คน`,
});

export const JOB_WORDS: Record<WorkJob, JobWords> = {
  elderly: {
    name: 'คัดกรองผู้สูงอายุ',
    added: (n) => `คัดกรองผู้สูงอายุเพิ่ม ${n} คน`,
    total: (n) => `คัดกรองผู้สูงอายุแล้ว ${n} คน`,
    none: 'ไม่มีผู้สูงอายุที่คัดกรองเพิ่ม',
    people: 'ผู้สูงอายุที่คัดกรองแล้ว',
    verb: 'คัดกรอง',
    axis: 'จำนวนผู้สูงอายุที่คัดกรองเพิ่ม',
    left: (n) => `รอ ${n} คน`,
  },
  ncds: { name: '5 บทบาท NCDs', ...volunteersOf('งาน 5 บทบาท NCDs ') },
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
    const start = addDays(day, 1 - width);
    const isInside = ({ date }: { date: string }) => date >= start && date <= day;
    const recorded = work.days.filter(isInside);
    const firstIndex = work.days.findIndex(isInside);
    columns.push({
      day,
      label: formatDay(day),
      isWeek: width > 1,
      added: recorded.length > 0 ? recorded.reduce((sum, { added }) => sum + added, 0) : null,
      countsFrom: firstIndex < 0 ? null : (work.days[firstIndex - 1]?.date ?? work.since),
      isUnrecorded: day <= work.since,
    });
  }
  return columns.reverse();
}

const sumAdded = ({ days }: Pick<JobWork, 'days'>) =>
  days.reduce((sum, { added }) => sum + added, 0);

/** The finding, and the dates behind it. */
export function describeWork(
  { days, from, to }: Pick<DashboardTrendsResponse, 'days' | 'from' | 'to'>,
  work: JobWork,
  job: WorkJob,
  isRunning: boolean,
): { headline: string; dates: string } {
  const words = JOB_WORDS[job];
  const added = sumAdded(work);
  const since = formatFullDay(work.since);
  const isCutShort = work.since >= from && work.since > `${from.slice(0, 4)}-10-01`;

  if (days === WHOLE_YEAR) {
    const before = work.total - added;
    return {
      headline: `ตั้งแต่ต้นปีงบประมาณ ${words.total(formatCount(work.total))}`,
      dates:
        isCutShort && before > 0
          ? `ในจำนวนนี้ ${formatCount(before)} คน${words.verb}ภายในวันที่ ${since} ซึ่งยังไม่มีข้อมูลรายวัน จึงไม่อยู่ในกราฟ`
          : `ข้อมูลวันที่ ${formatFullDay(work.until)}`,
    };
  }

  const period = isRunning ? `${days} วันที่ผ่านมา` : `${days} วันสุดท้ายของปีงบประมาณ`;
  const finding =
    added > 0
      ? words.added(formatCount(added))
      : added === 0
        ? words.none
        : `จำนวน${words.people}ลดลง ${formatCount(-added)} คน`;
  return {
    headline: `${period} ${finding}`,
    dates: isCutShort
      ? `นับตั้งแต่วันที่ ${since} เพราะก่อนหน้านั้นยังไม่มีข้อมูลรายวัน`
      : `นับตั้งแต่วันที่ ${since} ถึงวันที่ ${formatFullDay(work.until < to ? work.until : to)}`,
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
): { title: string; rows: UnitWorkRow[] } {
  const words = JOB_WORDS[job];
  const isWholeYear = days === WHOLE_YEAR;
  const count = (unit: JobWork['units'][number]) => (isWholeYear ? unit.total : unit.added);
  const sorted = units.toSorted((a, b) => count(b) - count(a) || b.remaining - a.remaining);
  const most = Math.max(1, ...units.map(count));

  const describe = (unit: JobWork['units'][number]) => {
    if (isWholeYear) return `${formatCount(unit.total)} คน`;
    if (unit.added > 0) return `+${formatCount(unit.added)} คน`;
    if (unit.added < 0) return `ลดลง ${formatCount(-unit.added)} คน`;
    return unit.remaining > 0 ? words.left(formatCount(unit.remaining)) : 'ครบแล้ว';
  };

  const still = units.filter(({ added, remaining }) => added <= 0 && remaining > 0).length;
  return {
    title: isWholeYear
      ? `จำนวน${words.people}ของแต่ละหน่วยบริการ`
      : still === 0
        ? 'ผลงานที่เพิ่มของแต่ละหน่วยบริการ'
        : `หน่วยบริการที่ไม่มีผลงานเพิ่ม ${still} จาก ${units.length} แห่ง`,
    rows: sorted.map((unit) => ({
      code: unit.unitCode,
      name: unit.unitName,
      percent: (Math.max(0, count(unit)) / most) * 100,
      text: describe(unit),
    })),
  };
}
