import {
  getNcdsStage,
  NCDS_STAGES,
  readNcdsItems,
  type NcdsLastYearResponse,
  type NcdsStage,
} from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import type { NcdsRecord } from './types';

/** Known before the charts load, so their placeholders take the same room. */
export const stageChartHeight = (wide: boolean) => NCDS_STAGES.length * (wide ? 40 : 54);
export const itemPaceChartHeight = (rows: number) => rows * 40 + 56;

type StageText = Readonly<Record<NcdsStage, { name: string; short: string }>>;

/** Names of ขั้นของงาน, as listed in GLOSSARY.md. */
const STAGE_TEXT: StageText = {
  notStarted: { name: 'ยังไม่ได้เริ่มงานรายการใดเลย', short: 'ยังไม่ได้เริ่ม' },
  selfPending: {
    name: 'คัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง',
    short: 'ยังไม่ได้คัดกรองตนเอง',
  },
  citizensPending: {
    name: 'คัดกรองตนเองแล้ว แต่ยังไม่ได้คัดกรองประชาชน',
    short: 'ยังไม่ได้คัดกรองประชาชน',
  },
  advicePending: {
    name: 'คัดกรองทั้งตนเองและประชาชนแล้ว แต่ยังไม่ได้ให้คำแนะนำ',
    short: 'ยังไม่ได้ให้คำแนะนำ',
  },
  partial: {
    name: 'ทำ 3 รายการแรกแล้ว แต่ยังทำไม่ครบทั้ง 6 รายการ',
    short: 'ยังทำไม่ครบ 6 รายการ',
  },
  complete: { name: 'ทำครบทั้ง 6 รายการแล้ว', short: 'ทำครบ 6 รายการแล้ว' },
};

/** In a year that has ended nothing is "not yet" done: `ยังไม่ได้เริ่ม` becomes `ไม่ได้เริ่ม`. */
const ENDED_STAGE_TEXT = Object.fromEntries(
  NCDS_STAGES.map((stage) => {
    const { name, short } = STAGE_TEXT[stage];
    return [stage, { name: name.replace('ยัง', ''), short: short.replace('ยัง', '') }];
  }),
) as StageText;

export const getStageText = (isRunning: boolean): StageText =>
  isRunning ? STAGE_TEXT : ENDED_STAGE_TEXT;

export interface NcdsProgress {
  total: number;
  unitCount: number;
  stages: Record<NcdsStage, number>;
  /** Volunteers who did each item, in the order of `NCDS_ITEM_LABELS`. */
  itemsDone: number[];
}

/** One bar in the stacked bars of the stages: a service unit, a village or a sex. */
export interface StageGroup extends Pick<NcdsProgress, 'total' | 'stages'> {
  code: string;
  name: string;
}

export function summarizeProgress(records: readonly NcdsRecord[]): NcdsProgress {
  const stages = Object.fromEntries(NCDS_STAGES.map((stage) => [stage, 0])) as Record<
    NcdsStage,
    number
  >;
  const itemsDone = NCDS_ITEM_LABELS.map(() => 0);
  const units = new Set<string>();
  for (const record of records) {
    const items = readNcdsItems(record);
    stages[getNcdsStage(items)] += 1;
    items.forEach((done, i) => {
      if (done) itemsDone[i] = (itemsDone[i] ?? 0) + 1;
    });
    // Blank for a volunteer whose unit is unknown; the worker never sends the district office here
    if (record.unit_code) units.add(record.unit_code);
  }
  return { total: records.length, unitCount: units.size, stages, itemsDone };
}

/** The headline, in parts that may each start a new line. */
export function buildHeadline({ total, stages }: NcdsProgress, isRunning: boolean): string[] {
  const all = total === 1 ? 'อสม. 1 คน' : `อสม. ทั้ง ${formatCount(total)} คน`;
  const of = (count: number) => `อสม. ${formatCount(count)} คน จาก ${formatCount(total)} คน `;
  const { notStarted, selfPending, complete } = stages;

  if (total === 0) return ['ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก'];
  if (complete === total) return [`${all}ทำครบทั้ง 6 รายการแล้ว`];
  if (notStarted === total) {
    return [`${all}${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มงานรายการใดเลย`];
  }

  if (!isRunning) {
    const idle = `${formatCount(notStarted)} คน`;
    return complete > 0
      ? [
          `${of(complete)}ทำครบทั้ง 6 รายการ `,
          ...(notStarted > 0 ? [`และอีก ${idle}ไม่ได้เริ่มงานรายการใดเลย`] : []),
        ]
      : [
          'ไม่มี อสม. คนใดทำครบทั้ง 6 รายการ ',
          ...(notStarted > 0 ? [`โดยมี อสม. ${idle}ที่ไม่ได้เริ่มงานรายการใดเลย`] : []),
        ];
  }

  if (notStarted > 0) {
    return [
      `${of(notStarted)}ยังไม่ได้เริ่มงานรายการใดเลย `,
      ...(selfPending > 0
        ? [`และอีก ${formatCount(selfPending)} คน${STAGE_TEXT.selfPending.name}`]
        : []),
    ];
  }
  if (selfPending === total) return [`${all}${STAGE_TEXT.selfPending.name}`];
  if (selfPending > 0) {
    return [`${all}เริ่มงานแล้ว `, `แต่ ${formatCount(selfPending)} คนยังไม่ได้คัดกรองตนเอง`];
  }
  return [
    `${all}เริ่มงานแล้ว `,
    complete > 0
      ? `และ ${formatCount(complete)} คนทำครบทั้ง 6 รายการแล้ว`
      : 'แต่ยังไม่มีผู้ใดทำครบทั้ง 6 รายการ',
  ];
}

type LastYear = NonNullable<NcdsLastYearResponse['lastYear']>;

/** What became of those who did all six items by the end of the fiscal year before `budgetYear`. */
export function describeLastYear(last: LastYear, budgetYear: string, isRunning: boolean): string {
  const lead = `เมื่อสิ้นปีงบประมาณ ${last.budgetYear} `;
  if (last.complete === 0) return `${lead}ไม่มี อสม. คนใดทำครบทั้ง 6 รายการ`;

  const year = isRunning ? 'ปีนี้' : `ปีงบประมาณ ${budgetYear} `;
  const done = `${lead}อสม. ${formatCount(last.complete)} คน จาก ${formatCount(last.total)} คน ทำครบทั้ง 6 รายการ`;
  if (last.completeStillListed === 0) return `${done} แต่ไม่มีผู้ใดอยู่ในบัญชีของ${year}`.trimEnd();

  const listed = `${done} ในจำนวนนี้${isRunning ? 'ยัง' : ''}อยู่ในบัญชีของ${year.trimEnd()} ${formatCount(last.completeStillListed)} คน`;
  if (last.completeNotStarted === 0) return `${listed} และทุกคนเริ่มงานแล้ว`;
  const idle = `และมี ${formatCount(last.completeNotStarted)} คนที่`;
  return isRunning ? `${listed} ${idle}ปีนี้ยังไม่ได้เริ่มงาน` : `${listed} ${idle}ไม่ได้เริ่มงานในปีนั้น`;
}

export interface ItemPace {
  name: string;
  done: number;
  percent: number;
  /** `null` = the year before has no data. */
  previousPercent: number | null;
}

export function buildItemPace(progress: NcdsProgress, last: LastYear | null): ItemPace[] {
  return NCDS_ITEM_LABELS.map((name, i) => {
    const done = progress.itemsDone[i] ?? 0;
    return {
      name,
      done,
      percent: progress.total > 0 ? (done / progress.total) * 100 : 0,
      previousPercent: last ? ((last.itemsDone[i] ?? 0) / last.total) * 100 : null,
    };
  });
}

/** An item behind the "today" line that fewer than one volunteer in ten has done gets named. */
const LOW_SHARE = 10;

export function describeItemPace(
  items: readonly ItemPace[],
  { elapsedPercent, isRunning }: FiscalYearProgress,
): string {
  const nounsOf = (list: readonly ItemPace[]) => joinThaiList(list.map((i) => `การ${i.name}`));

  if (!isRunning) {
    const percents = items.map((i) => i.percent);
    const [most, least] = [Math.max(...percents), Math.min(...percents)];
    if (most === least) return `อสม. ทำทุกรายการได้เท่ากัน คือ ร้อยละ ${most.toFixed(1)}`;
    const at = (percent: number) => nounsOf(items.filter((i) => i.percent === percent));
    return `งานที่ อสม. ทำได้มากที่สุดคือ${at(most)} ร้อยละ ${most.toFixed(1)} และน้อยที่สุดคือ${at(least)} ร้อยละ ${least.toFixed(1)}`;
  }

  const ahead = items.filter((i) => i.percent >= elapsedPercent);
  const low = items.filter((i) => i.percent < elapsedPercent && i.percent < LOW_SHARE);
  if (ahead.length === items.length) return 'งานทั้ง 6 รายการคืบหน้าเร็วกว่าเวลาที่ผ่านไป';

  const tail = `มี อสม. ทำแล้วไม่ถึงร้อยละ ${LOW_SHARE}`;
  if (ahead.length === 0) {
    const none = 'ยังไม่มีงานรายการใดคืบหน้าเร็วกว่าเวลาที่ผ่านไป';
    if (low.length === 0) return none;
    return low.length === items.length
      ? `${none} และทุกรายการ${tail}`
      : `${none} โดย${nounsOf(low)} ${tail}`;
  }
  const lead = `งาน ${ahead.length} รายการ จาก 6 รายการ คืบหน้าเร็วกว่าเวลาที่ผ่านไป ${ahead.length === 1 ? 'คือ ' : 'ได้แก่ '}${nounsOf(ahead)}`;
  return low.length > 0 ? `${lead} ส่วน${nounsOf(low)} ${tail}` : lead;
}
