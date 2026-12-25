import { ELDERLY_GROUPS, type ElderlyGroup } from '@shared/index';
import type { ElderlySummaryResponse } from '@/types/api';
import { describeShare, formatCount, THAI_SHORT_MONTHS } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { computeDailyRate, formatRates, type DailyRate } from '@/features/report/daily-rate';
import type { ElderlyGroupChoice } from '@/lib/dashboard-view';

export type ElderlyTotal = NonNullable<ElderlySummaryResponse['total']>;

export interface Coverage {
  screened: number;
  waiting: number;
}

export const countPeople = ({ screened, waiting }: Coverage) => screened + waiting;

/** Share screened of everyone on the two lists. Only for lists with people. */
export const getCoverage = (work: Coverage) => (work.screened / countPeople(work)) * 100;

const GROUP_NAMES: Record<ElderlyGroupChoice, string> = {
  all: 'ทุกกลุ่ม',
  waiting: 'ยังรอคัดกรอง',
  screened: 'คัดกรองแล้วทุกกลุ่ม',
  normal: 'คัดกรองแล้ว ผลปกติทุกด้าน',
  oneOrTwo: 'พบความเสี่ยง 1 ถึง 2 ด้าน',
  threeOrMore: 'พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป',
};

/** In a year that has ended nobody is still waiting. */
export const getGroupName = (group: ElderlyGroupChoice, isRunning: boolean) =>
  group === 'waiting' && !isRunning ? 'ไม่ได้รับการคัดกรอง' : GROUP_NAMES[group];

/** The people of the waiting group, inside a sentence. */
export const nameWaitingPeople = (isRunning: boolean) =>
  isRunning ? 'ผู้รอคัดกรอง' : 'ผู้ที่ไม่ได้รับการคัดกรอง';

export interface GroupRow {
  group: ElderlyGroup;
  name: string;
  count: number;
}

export const buildGroupRows = (
  { waiting, groups }: Pick<ElderlyTotal, 'waiting' | 'groups'>,
  isRunning: boolean,
): GroupRow[] =>
  ELDERLY_GROUPS.map((group) => ({
    group,
    name: getGroupName(group, isRunning),
    count: group === 'waiting' ? waiting : groups[group],
  }));

/** The headline, in parts that may each start a new line. */
export function buildHeadline(
  total: Coverage | null,
  { isRunning, elapsedPercent }: FiscalYearProgress,
): string[] {
  const people = total ? countPeople(total) : 0;
  if (!total || people === 0) {
    return [`${isRunning ? 'ยังไม่มี' : 'ไม่พบ'}รายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก`];
  }
  const elapsed = `ขณะที่ปีงบประมาณผ่านไปแล้ว${describeShare(elapsedPercent)}`;
  const time = isRunning ? [elapsed] : [];
  if (total.waiting === 0) {
    return [`ผู้สูงอายุในบัญชี ${formatCount(people)} คน ได้รับการคัดกรองครบทุกคนแล้ว `, ...time];
  }
  if (total.screened === 0) {
    return [
      `${isRunning ? 'ยัง' : ''}ไม่มีผู้สูงอายุได้รับการคัดกรอง จากทั้งหมด ${formatCount(people)} คน `,
      ...time,
    ];
  }
  return [
    `ผู้สูงอายุ ${formatCount(total.screened)} คน จาก ${formatCount(people)} คน ได้รับการคัดกรอง${isRunning ? 'แล้ว' : ''} `,
    `คิดเป็น${describeShare(getCoverage(total))} `,
    ...time,
  ];
}

/** The rate so far, and the rate that would reach everyone by the end of the fiscal year. */
export const computeScreeningRate = (work: Coverage, year: FiscalYearProgress): DailyRate | null =>
  computeDailyRate(work.screened, countPeople(work), year);

/** Days until everyone is screened at the average rate so far. */
export const getDaysToFinish = ({ done, goal, soFar }: DailyRate): number | null =>
  soFar > 0 ? Math.ceil((goal - done) / soFar) : null;

function describeRate(rate: DailyRate, isAhead: boolean): string {
  const { soFar, needed, period } = formatRates(rate);
  const goal = 'หากต้องการให้ครบทุกคนภายในวันสิ้นปีงบประมาณ ต้องคัดกรอง';
  if (rate.soFar === 0) return `${goal}${period}ประมาณ ${needed}`;
  const past = `ที่ผ่านมาคัดกรองได้เฉลี่ย${period} ${soFar}`;
  if (isAhead) {
    return `${past} หากคัดกรองในอัตรานี้ต่อไป จะครบทุกคนในอีกประมาณ ${formatCount(getDaysToFinish(rate) ?? 0)} วัน`;
  }
  return `${past} ${goal}${needed === soFar ? '' : 'เพิ่มเป็น'}${period}ประมาณ ${needed}`;
}

/** Whether the screening keeps up with the fiscal year, and how fast it must go on. */
export function describePace(
  work: Coverage,
  year: FiscalYearProgress,
  budgetYear: string,
  /** Share screened of each service unit on view. */
  unitShares: readonly number[],
): string {
  const { isRunning, elapsedPercent } = year;
  const share = getCoverage(work);
  if (!isRunning) {
    return work.waiting === 0
      ? `เมื่อสิ้นปีงบประมาณ ${budgetYear} ผู้สูงอายุในบัญชีได้รับการคัดกรองครบทุกคน`
      : `เมื่อสิ้นปีงบประมาณ ${budgetYear} ผู้สูงอายุได้รับการคัดกรอง${describeShare(share)} และมี ${formatCount(work.waiting)} คนที่ไม่ได้รับการคัดกรอง`;
  }
  const elapsed = `ขณะที่ปีงบประมาณผ่านไปแล้ว${describeShare(elapsedPercent)}`;
  if (work.waiting === 0) return `ผู้สูงอายุในบัญชีได้รับการคัดกรองครบทุกคนแล้ว ${elapsed}`;

  const rate = computeScreeningRate(work, year);
  const isAhead = share >= elapsedPercent;
  const rateText = rate ? ` ${describeRate(rate, isAhead)}` : '';
  if (work.screened === 0) return `ยังไม่มีผู้ใดได้รับการคัดกรอง ${elapsed}${rateText}`;

  const behind = unitShares.filter((s) => s < elapsedPercent).length;
  const exception =
    isAhead && unitShares.length > 1 && behind > 0
      ? ` อย่างไรก็ตาม หน่วยบริการ ${formatCount(behind)} แห่งยังคัดกรองได้ต่ำกว่า${describeShare(elapsedPercent)}`
      : '';
  return `การคัดกรอง${isAhead ? 'คืบหน้าเร็วกว่า' : 'ยังคืบหน้าช้ากว่า'}เวลาที่ผ่านไป ผู้สูงอายุได้รับการคัดกรองแล้ว${describeShare(share)} ${elapsed}${rateText}${exception}`;
}

/** One place on the axis of the fiscal year. Keys that are absent belong to other lines. */
export interface CoveragePoint {
  /** Percent of the fiscal year. */
  x: number;
  /** Of a day with a snapshot. */
  dateLabel?: string;
  measured?: number;
  /** The average rate so far, drawn on until everyone is screened or the year ends. */
  average?: number;
  /** The same number of people every day until the last one. */
  even?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** `date` is a day in Bangkok, `YYYY-MM-DD`. `null` outside the fiscal year. */
function locateDay(date: string, budgetYear: string, totalDays: number) {
  const day = Date.parse(date);
  const start = Date.UTC(Number(budgetYear) - 544, 9, 1);
  const count = Math.round((day - start) / DAY_MS) + 1;
  if (!(count >= 1 && count <= totalDays)) return null;
  const at = new Date(day);
  return {
    x: (count / totalDays) * 100,
    dateLabel: `${at.getUTCDate()} ${THAI_SHORT_MONTHS[at.getUTCMonth()] ?? ''} ${at.getUTCFullYear() + 543}`,
  };
}

/** The lines of the coverage chart, from left to right. */
export function buildCoverageLine(
  total: Pick<ElderlyTotal, 'screened' | 'waiting' | 'trend'>,
  year: FiscalYearProgress,
  budgetYear: string,
): CoveragePoint[] {
  const points = new Map<number, CoveragePoint>();
  const put = (point: CoveragePoint) => points.set(point.x, { ...points.get(point.x), ...point });

  put({ x: 0, even: 0 });
  put({ x: 100, even: 100 });
  for (const { date, ...work } of total.trend ?? []) {
    const day = locateDay(date, budgetYear, year.totalDays);
    if (day && countPeople(work) > 0) put({ ...day, measured: getCoverage(work) });
  }
  const share = getCoverage(total);
  const { isRunning, elapsedPercent } = year;
  if (isRunning && elapsedPercent > 0 && share > 0) {
    put({ x: 0, average: 0 });
    put({ x: elapsedPercent, average: share });
    const end = Math.min(100, (elapsedPercent / share) * 100);
    if (end > elapsedPercent)
      put({ x: end, average: Math.min(100, (share / elapsedPercent) * end) });
  }
  return [...points.values()].toSorted((a, b) => a.x - b.x);
}
