import {
  getNcdsStage,
  NCDS_STAGES,
  readNcdsItems,
  type NcdsLastYearResponse,
  type NcdsStage,
} from '@shared/index';
import { formatCount } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { buildItemPace as buildReportItemPace, type ItemPace } from '@/features/report/item-pace';
import { describeLastYearEnd } from '@/features/report/last-year';
import type { StageRow } from '@/features/report/stage-rows';
import type { NcdsRecord } from './types';

type StageText = Readonly<Record<NcdsStage, string>>;

/** Names of ขั้นของงาน, as listed in GLOSSARY.md: the first thing that is still to be done. */
const STAGE_TEXT: StageText = {
  notStarted: 'ยังไม่เริ่มงาน',
  selfPending: 'ยังไม่คัดกรองตนเอง',
  citizensPending: 'ยังไม่คัดกรองประชาชน',
  advicePending: 'ยังไม่ให้คำแนะนำ',
  partial: 'ยังทำไม่ครบ 6 รายการ',
  complete: 'ทำครบ 6 รายการ',
};

/** In a year that has ended nothing is "not yet" done: `ยังไม่เริ่ม` becomes `ไม่ได้เริ่ม`. */
const ENDED_STAGE_TEXT = Object.fromEntries(
  NCDS_STAGES.map((stage) => [stage, STAGE_TEXT[stage].replace('ยังไม่', 'ไม่ได้').replace('ยัง', '')]),
) as StageText;

export const getStageText = (isRunning: boolean): StageText =>
  isRunning ? STAGE_TEXT : ENDED_STAGE_TEXT;

export interface NcdsProgress {
  total: number;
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
  for (const record of records) {
    const items = readNcdsItems(record);
    stages[getNcdsStage(items)] += 1;
    items.forEach((done, i) => {
      if (done) itemsDone[i] = (itemsDone[i] ?? 0) + 1;
    });
  }
  return { total: records.length, stages, itemsDone };
}

/** How far the อสม. have got, in one sentence. */
export function buildHeadline({ total, stages }: NcdsProgress, isRunning: boolean): string {
  if (total === 0) return 'ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก';
  const { notStarted, selfPending, complete } = stages;
  const text = getStageText(isRunning);
  const all = total === 1 ? 'อสม. 1 คน' : `อสม. ทั้ง ${formatCount(total)} คน`;
  const say = (count: number, what: string) =>
    count === total
      ? `${all}${what}`
      : `อสม. ${formatCount(count)} จาก ${formatCount(total)} คน ${what}`;

  if (complete === total) return say(complete, 'ทำครบทั้ง 6 รายการแล้ว');
  if (notStarted === total) return say(notStarted, text.notStarted);
  if (!isRunning) {
    return complete > 0 ? say(complete, 'ทำครบทั้ง 6 รายการ') : 'ไม่มี อสม. ที่ทำครบทั้ง 6 รายการ';
  }
  if (notStarted > 0) return say(notStarted, text.notStarted);
  if (selfPending > 0) return say(selfPending, text.selfPending);
  return complete > 0 ? say(complete, 'ทำครบทั้ง 6 รายการแล้ว') : `${all}เริ่มงานแล้ว`;
}

export type NcdsLastYear = NonNullable<NcdsLastYearResponse['lastYear']>;

/** What became of those who did all six items by the end of the fiscal year before `budgetYear`. */
export const describeLastYear = (last: NcdsLastYear, budgetYear: string, isRunning: boolean) =>
  describeLastYearEnd(last, budgetYear, isRunning, { itemCount: 6, start: 'เริ่มงาน' });

export const buildItemPace = (progress: NcdsProgress, last: NcdsLastYear | null): ItemPace[] =>
  buildReportItemPace(
    NCDS_ITEM_LABELS.map((name) => ({ name })),
    progress,
    last,
  );

export function buildStageRows({ stages }: NcdsProgress, isRunning: boolean): StageRow[] {
  const text = getStageText(isRunning);
  return NCDS_STAGES.map((stage) => ({
    key: stage,
    name: text[stage],
    short: text[stage],
    count: stages[stage],
  }));
}
