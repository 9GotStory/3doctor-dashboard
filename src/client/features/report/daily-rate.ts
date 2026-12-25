import { formatCount } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';

/** Work per day so far, and per remaining day to reach `goal` by the end of the year. */
export interface DailyRate {
  done: number;
  goal: number;
  soFar: number;
  /** 0 = already reached. */
  needed: number;
}

/** `null` when there is nothing to reach, or no day left to reach it in. */
export function computeDailyRate(
  done: number,
  goal: number,
  { isRunning, elapsedDays, totalDays }: FiscalYearProgress,
): DailyRate | null {
  const remainingDays = totalDays - elapsedDays;
  if (!isRunning || remainingDays <= 0 || goal <= 0) return null;
  return {
    done,
    goal,
    soFar: elapsedDays > 0 ? done / elapsedDays : 0,
    needed: Math.max(goal - done, 0) / remainingDays,
  };
}

/**
 * Words the two rates of a pair in one period: per day, or per week when both are below one a day,
 * as in most single service units.
 */
export function formatRates({ soFar, needed }: DailyRate): {
  soFar: string;
  /** Without the period, for `สัปดาห์ละประมาณ 1.4 คน`. */
  needed: string;
  period: 'วันละ' | 'สัปดาห์ละ';
} {
  const isDaily = Math.max(soFar, needed) >= 1;
  const figure = (rate: number) => {
    const value = isDaily ? rate : rate * 7;
    if (value > 0 && value < 0.1) return 'ไม่ถึง 0.1 คน';
    if (value === 0) return '0 คน';
    return `${value >= 9.95 ? formatCount(Math.round(value)) : value.toFixed(1)} คน`;
  };
  return { soFar: figure(soFar), needed: figure(needed), period: isDaily ? 'วันละ' : 'สัปดาห์ละ' };
}
