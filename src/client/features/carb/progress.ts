import type { CarbStage } from '@shared/index';
import type { CarbSummaryResponse } from '@/types/api';
import { formatCount } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { buildItemPace as buildReportItemPace, type ItemPace } from '@/features/report/item-pace';
import { describeLastYearEnd } from '@/features/report/last-year';
import type { StageRow } from '@/features/report/stage-rows';

export type CarbTotal = NonNullable<CarbSummaryResponse['total']>;
type CarbLastYear = NonNullable<CarbTotal['lastYear']>;

/** In the order of `CARB_STATUS_COLUMNS`. */
const CARB_ITEMS = [
  { name: 'นับคาร์บของตนเอง', short: 'ของตนเอง' },
  { name: 'นับคาร์บให้ประชาชน', short: 'ให้ประชาชน' },
] as const;

type StageName = Pick<StageRow, 'name' | 'short'>;

const LISTED_BEFORE = {
  running: {
    name: 'อยู่ในบัญชีตั้งแต่ปีก่อน และปีนี้ยังไม่ได้เริ่มนับคาร์บ',
    short: 'ยังไม่ได้เริ่ม (มีชื่อตั้งแต่ปีก่อน)',
  },
  ended: {
    name: 'อยู่ในบัญชีตั้งแต่ปีก่อนหน้า แต่ไม่ได้เริ่มนับคาร์บ',
    short: 'ไม่ได้เริ่ม (มีชื่อตั้งแต่ปีก่อนหน้า)',
  },
} as const;
const NEW_THIS_YEAR = {
  running: {
    name: 'เพิ่งมีชื่อในบัญชีปีนี้ และยังไม่ได้เริ่มนับคาร์บ',
    short: 'ยังไม่ได้เริ่ม (เพิ่งมีชื่อปีนี้)',
  },
  ended: {
    name: 'เพิ่งมีชื่อในบัญชีปีนั้น และไม่ได้เริ่มนับคาร์บ',
    short: 'ไม่ได้เริ่ม (เพิ่งมีชื่อปีนั้น)',
  },
} as const;

/** Names of ขั้นของงานนับคาร์บ, as listed in GLOSSARY.md. */
const STAGE_TEXT = {
  notStarted: { name: 'ยังไม่ได้เริ่มนับคาร์บ', short: 'ยังไม่ได้เริ่ม' },
  selfOnly: {
    name: 'นับคาร์บของตนเองแล้ว แต่ยังไม่ได้นับให้ประชาชน',
    short: 'ยังไม่ได้นับให้ประชาชน',
  },
  citizensOnly: {
    name: 'นับคาร์บให้ประชาชนแล้ว แต่ยังไม่ได้นับของตนเอง',
    short: 'ยังไม่ได้นับคาร์บของตนเอง',
  },
  complete: { name: 'ทำครบทั้ง 2 รายการแล้ว', short: 'ทำครบ 2 รายการแล้ว' },
} as const satisfies Record<CarbStage, StageName>;

/** In a year that has ended nothing is "not yet" done. */
export function getStageText(stage: CarbStage, isRunning: boolean): StageName {
  const { name, short } = STAGE_TEXT[stage];
  return isRunning
    ? { name, short }
    : { name: name.replace('ยัง', ''), short: short.replace('ยัง', '') };
}

/**
 * The bars of the header. Those who have not started are split into old and new names when the
 * fiscal year before is known, because the two need a different follow-up.
 */
export function buildStageRows(
  { stages, yearOnYear, lastYear }: Pick<CarbTotal, 'stages' | 'yearOnYear' | 'lastYear'>,
  isRunning: boolean,
): StageRow[] {
  const when = isRunning ? 'running' : 'ended';
  // Without a list of last year for this area, "new" would only mean "not found"
  const idle =
    yearOnYear && lastYear
      ? [
          {
            key: 'listedBefore',
            ...LISTED_BEFORE[when],
            count: stages.notStarted - yearOnYear.newNotStarted,
          },
          { key: 'new', ...NEW_THIS_YEAR[when], count: yearOnYear.newNotStarted },
        ]
      : [{ key: 'notStarted', ...getStageText('notStarted', isRunning), count: stages.notStarted }];
  return [
    ...idle,
    ...(['selfOnly', 'citizensOnly', 'complete'] as const).map((stage) => ({
      key: stage,
      ...getStageText(stage, isRunning),
      count: stages[stage],
    })),
  ];
}

/** The headline, in parts that may each start a new line. */
export function buildHeadline(
  total: CarbTotal | null,
  budgetYear: string,
  isRunning: boolean,
): string[] {
  if (!total) return ['ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก'];
  const { volunteers, stages, citizensCounted, lastYear } = total;
  const isMissing = isCountUnstated(total);
  const all = volunteers === 1 ? 'อสม. 1 คน' : `อสม. ทั้ง ${formatCount(volunteers)} คน`;
  const of = (count: number) => `อสม. ${formatCount(count)} คน จาก ${formatCount(volunteers)} คน `;
  const yet = isRunning ? 'ยัง' : '';

  function work(): string {
    if (stages.complete === volunteers) return `${all}ทำครบทั้ง 2 รายการแล้ว `;
    if (stages.notStarted === volunteers) return `${all}${yet}ไม่ได้เริ่มนับคาร์บ `;
    if (!isRunning) {
      return stages.complete > 0
        ? `${of(stages.complete)}ทำครบทั้ง 2 รายการ `
        : 'ไม่มี อสม. คนใดทำครบทั้ง 2 รายการ ';
    }
    return stages.notStarted > 0
      ? `${of(stages.notStarted)}ยังไม่ได้เริ่มนับคาร์บ `
      : `${all}เริ่มนับคาร์บแล้ว `;
  }

  function citizens(): string {
    if (citizensCounted > 0) {
      return `ประชาชนได้รับการนับคาร์บ${isRunning ? 'แล้ว' : ''} ${formatCount(citizensCounted)} คน `;
    }
    return isMissing ? 'ไม่มีตัวเลขประชาชนที่ได้รับการนับคาร์บ ' : `${yet}ไม่มีประชาชนได้รับการนับคาร์บ `;
  }

  const before =
    lastYear && lastYear.citizensCounted > 0
      ? [
          `ขณะที่ตลอดปีงบประมาณ ${Number(budgetYear) - 1} นับได้ ${formatCount(lastYear.citizensCounted)} คน`,
        ]
      : [];
  return [work(), citizens(), ...before];
}

export const describeLastYear = (
  last: CarbLastYear,
  budgetYear: string,
  isRunning: boolean,
): string =>
  describeLastYearEnd(
    { ...last, budgetYear: String(Number(budgetYear) - 1), total: last.volunteers },
    budgetYear,
    isRunning,
    { itemCount: CARB_ITEMS.length, start: 'เริ่มนับคาร์บ' },
  );

/** Citizens were counted, but no status says how many: the sum is missing, not 0. */
export const isCountUnstated = ({
  citizensCounted,
  unstated,
}: Pick<CarbTotal, 'citizensCounted' | 'unstated'>): boolean =>
  citizensCounted === 0 && unstated > 0;

/** อสม. who count for citizens. */
export const countStarted = ({ stages }: Pick<CarbTotal, 'stages'>): number =>
  stages.citizensOnly + stages.complete;

/** อสม. who did each item, in the order of `CARB_STATUS_COLUMNS`. */
export const countDone = (work: Pick<CarbTotal, 'stages'>): number[] => [
  work.stages.selfOnly + work.stages.complete,
  countStarted(work),
];

export function buildItemPace(total: CarbTotal): ItemPace[] {
  const { volunteers, lastYear } = total;
  return buildReportItemPace(
    CARB_ITEMS,
    { total: volunteers, itemsDone: countDone(total) },
    lastYear && { total: lastYear.volunteers, itemsDone: lastYear.itemsDone },
  );
}

export function describeItemPace(items: readonly ItemPace[], year: FiscalYearProgress): string {
  const { isRunning, elapsedPercent } = year;
  if (!isRunning) {
    return `อสม. ${items.map((i) => `ร้อยละ ${i.percent.toFixed(1)} ${i.name}`).join(' และ')}`;
  }
  const shares = items.map((i) => `${i.name}แล้วร้อยละ ${i.percent.toFixed(1)}`).join(' และ');

  const ahead = items.filter((i) => i.percent >= elapsedPercent);
  const behind = items.filter((i) => i.percent < elapsedPercent);
  const verdict =
    behind.length === 0
      ? `งานทั้ง ${items.length} รายการคืบหน้าเร็วกว่าเวลาที่ผ่านไป`
      : ahead.length === 0
        ? `งานทั้ง ${items.length} รายการยังคืบหน้าช้ากว่าเวลาที่ผ่านไป`
        : `การ${ahead[0]?.name}คืบหน้าเร็วกว่าเวลาที่ผ่านไป แต่การ${behind[0]?.name}ยังช้ากว่า`;
  return `${verdict} มี อสม. ${shares} ขณะที่ปีงบประมาณผ่านไปแล้วร้อยละ ${elapsedPercent.toFixed(1)}`;
}

/** Work per day so far, and per remaining day to end the year level with the year before. */
export interface DailyRate {
  done: number;
  /** Result of the whole year before. */
  goal: number;
  soFar: number;
  /** 0 = already level with the year before. */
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

export interface CarbRates {
  citizens: DailyRate | null;
  /** อสม. who count for citizens. */
  volunteers: DailyRate | null;
}

export function computeCarbRates(total: CarbTotal, year: FiscalYearProgress): CarbRates {
  const { lastYear, volunteers } = total;
  const startedLastYear = lastYear?.itemsDone[1] ?? 0;
  return {
    citizens: isCountUnstated(total)
      ? null
      : computeDailyRate(total.citizensCounted, lastYear?.citizensCounted ?? 0, year),
    // A list shorter than last year's result can never reach it
    volunteers:
      startedLastYear > volunteers
        ? null
        : computeDailyRate(countStarted(total), startedLastYear, year),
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

export function describeCitizensRate(rate: DailyRate, previousYear: string): string {
  if (rate.needed === 0) {
    return `ประชาชนได้รับการนับคาร์บไม่น้อยกว่าผลงานตลอดปีงบประมาณ ${previousYear} แล้ว`;
  }
  const { soFar, needed, period } = formatRates(rate);
  const goal = `หากต้องการให้ผลงานสิ้นปีเท่ากับปีงบประมาณ ${previousYear} ต้องนับคาร์บให้ประชาชน`;
  if (rate.soFar === 0) return `${goal}${period}ประมาณ ${needed}`;
  if (soFar === needed) return `${goal}${period}ประมาณ ${needed} ซึ่งใกล้เคียงกับที่ผ่านมา`;
  const before = `จากที่ผ่านมาเฉลี่ย${period} ${soFar}`;
  return rate.needed < rate.soFar
    ? `${goal}${period}ประมาณ ${needed} ซึ่งน้อยกว่าที่ผ่านมาที่นับได้เฉลี่ย${period} ${soFar}`
    : `${goal}เพิ่มเป็น${period}ประมาณ ${needed} ${before}`;
}

/** What the status "ดำเนินการสำเร็จ" does not say about citizens counted. */
export function describeCitizensStatus(total: CarbTotal, isRunning: boolean): string {
  const single = total.citizens.bins[1] ?? 0;
  const year = isRunning ? 'ปีนี้' : 'ปีนั้น';
  return [
    'ระบบ 3 หมอบันทึกสถานะ “ดำเนินการสำเร็จ” ตั้งแต่ อสม. นับคาร์บให้ประชาชนได้ 1 คน',
    ...(single > 0 ? [`${year}มี อสม. ${formatCount(single)} คนที่มีสถานะสำเร็จโดยนับได้เพียง 1 คน`] : []),
    'หน้านี้จึงแสดงจำนวนประชาชนที่ได้รับการนับคาร์บควบคู่กับสัดส่วน อสม.',
    ...(total.unstated > 0
      ? [
          `ส่วน อสม. ${formatCount(total.unstated)} คนมีสถานะสำเร็จโดยไม่ได้ระบุจำนวนประชาชน จึงไม่มีตัวเลขของกลุ่มนี้ในยอดรวม`,
        ]
      : []),
  ].join(' ');
}
