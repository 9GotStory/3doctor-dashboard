import { BUDDHIST_ERA_OFFSET, joinThaiList, padLatinEnd, THAI_SHORT_MONTHS } from './format';

/**
 * Pace against the fiscal year (ADR-0016): how much of the year has elapsed, and which jobs keep
 * up with it. A pacing aid that assumes evenly spread work, never a target.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;
const FISCAL_YEAR_MONTHS = [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

export interface FiscalYearProgress {
  elapsedDays: number;
  totalDays: number;
  elapsedPercent: number;
  /** `false` for a past year, which has no "today" and gets no pace verdict. */
  isRunning: boolean;
  todayLabel: string;
  /** Where each month starts, as a percentage of the year. */
  months: Array<{ label: string; percent: number }>;
}

export function getFiscalYearProgress(
  budgetYear: string,
  now: Date = new Date(),
): FiscalYearProgress {
  const endYear = Number(budgetYear) - BUDDHIST_ERA_OFFSET;
  const start = Date.UTC(endYear - 1, 9, 1);
  const totalDays = (Date.UTC(endYear, 9, 1) - start) / DAY_MS;
  const today = new Date(now.getTime() + ICT_OFFSET_MS);
  const daysSinceStart = Math.floor((today.getTime() - start) / DAY_MS) + 1;
  const elapsedDays = Math.min(Math.max(daysSinceStart, 0), totalDays);

  return {
    elapsedDays,
    totalDays,
    elapsedPercent: (elapsedDays / totalDays) * 100,
    isRunning: daysSinceStart <= totalDays,
    todayLabel: `${today.getUTCDate()} ${THAI_SHORT_MONTHS[today.getUTCMonth()] ?? ''}`,
    months: FISCAL_YEAR_MONTHS.map((month) => {
      const monthStart = Date.UTC(month >= 9 ? endYear - 1 : endYear, month, 1);
      return {
        label: THAI_SHORT_MONTHS[month],
        percent: ((monthStart - start) / DAY_MS / totalDays) * 100,
      };
    }),
  };
}

export interface JobPercents {
  elderly: number | null;
  ncds: number | null;
  carb: number | null;
}

const JOBS: ReadonlyArray<readonly [keyof JobPercents, string]> = [
  ['elderly', 'งานคัดกรองผู้สูงอายุ'],
  ['ncds', 'งาน 5 บทบาท NCDs'],
  ['carb', 'งานนับคาร์บ'],
];

/** The headline, in parts that may each start a new line. */
export function buildVerdict(percents: JobPercents, progress: FiscalYearProgress): string[] {
  const jobs = JOBS.flatMap(([key, name]) => {
    const percent = percents[key];
    return percent === null ? [] : [{ name, percent }];
  });
  if (jobs.length === 0) return ['ยังไม่มีข้อมูลของปีงบประมาณนี้'];

  if (!progress.isRunning) {
    return jobs.map(({ name, percent }, i) => {
      const and = i > 0 && i === jobs.length - 1 ? 'และ' : '';
      return `${and}${padLatinEnd(name)}${i === 0 ? 'ทำได้' : ''}ร้อยละ ${percent} `;
    });
  }

  const namesWhere = (test: (percent: number) => boolean) =>
    jobs.filter((j) => test(j.percent)).map((j) => j.name);
  const ahead = namesWhere((p) => p >= progress.elapsedPercent);
  const behind = namesWhere((p) => p < progress.elapsedPercent);
  const subject = (names: string[]) =>
    names.length === JOBS.length ? `ทั้ง ${JOBS.length} งาน` : padLatinEnd(joinThaiList(names));

  if (behind.length === 0) return [`${subject(ahead)}เร็วกว่าเวลาที่ผ่านไป`];
  if (ahead.length === 0) return [`${subject(behind)}ช้ากว่าเวลาที่ผ่านไป`];
  // What lags is the finding; the others need no names when there are two of them
  const others = ahead.length > 1 ? `อีก ${ahead.length} งาน` : subject(ahead);
  return [`${subject(behind)}ช้ากว่าเวลาที่ผ่านไป `, `ส่วน${others}เร็วกว่า`];
}
