import { ELDERLY_GROUPS, type ElderlyGroup } from '@shared/index';
import type { ElderlySummaryResponse } from '@/types/api';
import { formatCount, THAI_SHORT_MONTHS } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { computeDailyRate, type DailyRate } from '@/features/report/daily-rate';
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

/** The headline: one finding, short enough for one line. */
export function buildHeadline(total: Coverage | null, isRunning: boolean): string {
  const people = total ? countPeople(total) : 0;
  if (!total || people === 0) {
    return `${isRunning ? 'ยังไม่มี' : 'ไม่พบ'}รายชื่อผู้สูงอายุในพื้นที่และปีงบประมาณที่เลือก`;
  }
  if (total.waiting === 0) return `ผู้สูงอายุ ${formatCount(people)} คนได้รับการคัดกรองครบทุกคนแล้ว`;
  if (total.screened === 0) {
    return `ผู้สูงอายุ${people > 1 ? 'ทั้ง' : ''} ${formatCount(people)} คน${isRunning ? 'ยัง' : ''}ไม่ได้รับการคัดกรอง`;
  }
  return `ผู้สูงอายุ ${formatCount(total.screened)} จาก ${formatCount(people)} คน ได้รับการคัดกรอง${isRunning ? 'แล้ว' : ''}`;
}

/** The rate so far, and the rate that would reach everyone by the end of the fiscal year. */
export const computeScreeningRate = (work: Coverage, year: FiscalYearProgress): DailyRate | null =>
  computeDailyRate(work.screened, countPeople(work), year);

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
