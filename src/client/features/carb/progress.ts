import type { CarbStage } from '@shared/index';
import type { CarbSummaryResponse } from '@/types/api';
import { formatCount } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { computeDailyRate, type DailyRate } from '@/features/report/daily-rate';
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

const LISTED_BEFORE = { name: 'อสม. เดิมที่ยังไม่เริ่ม', short: 'อสม. เดิมที่ยังไม่เริ่ม' } as const;
const NEW_THIS_YEAR = { name: 'อสม. ใหม่ที่ยังไม่เริ่ม', short: 'อสม. ใหม่ที่ยังไม่เริ่ม' } as const;

/** Names of ขั้นของงานนับคาร์บ, as listed in GLOSSARY.md. */
const STAGE_TEXT = {
  notStarted: { name: 'ยังไม่เริ่มนับคาร์บ', short: 'ยังไม่เริ่ม' },
  selfOnly: { name: 'นับเฉพาะของตนเอง', short: 'นับเฉพาะของตนเอง' },
  citizensOnly: { name: 'นับให้ประชาชนเท่านั้น', short: 'นับให้ประชาชนเท่านั้น' },
  complete: { name: 'นับครบทั้ง 2 รายการ', short: 'นับครบ' },
} as const satisfies Record<CarbStage, StageName>;

/** In a year that has ended nothing is "not yet" done. */
const inYear = ({ name, short }: StageName, isRunning: boolean): StageName => {
  const word = (text: string) => (isRunning ? text : text.replace('ยังไม่', 'ไม่ได้'));
  return { name: word(name), short: word(short) };
};

export const getStageText = (stage: CarbStage, isRunning: boolean): StageName =>
  inYear(STAGE_TEXT[stage], isRunning);

/**
 * The bars of the header. Those who have not started are split into old and new names when the
 * fiscal year before is known, because the two need a different follow-up.
 */
export function buildStageRows(
  { stages, yearOnYear, lastYear }: Pick<CarbTotal, 'stages' | 'yearOnYear' | 'lastYear'>,
  isRunning: boolean,
): StageRow[] {
  // Without a list of last year for this area, "new" would only mean "not found"
  const idle =
    yearOnYear && lastYear
      ? [
          {
            key: 'listedBefore',
            ...inYear(LISTED_BEFORE, isRunning),
            count: stages.notStarted - yearOnYear.newNotStarted,
          },
          { key: 'new', ...inYear(NEW_THIS_YEAR, isRunning), count: yearOnYear.newNotStarted },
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

/** How far the อสม. have got, in one sentence. */
export function buildHeadline(total: CarbTotal | null, isRunning: boolean): string {
  if (!total) return 'ยังไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก';
  const { volunteers, stages } = total;
  const all = volunteers === 1 ? 'อสม. 1 คน' : `อสม. ทั้ง ${formatCount(volunteers)} คน`;
  const of = (count: number) => `อสม. ${formatCount(count)} จาก ${formatCount(volunteers)} คน `;
  const idle = isRunning ? 'ยังไม่เริ่มนับคาร์บ' : 'ไม่ได้นับคาร์บ';

  if (stages.complete === volunteers) return `${all}นับคาร์บครบทั้ง 2 รายการแล้ว`;
  if (stages.notStarted === volunteers) return `${all}${idle}`;
  if (!isRunning) {
    return stages.complete > 0
      ? `${of(stages.complete)}นับคาร์บครบทั้ง 2 รายการ`
      : 'ไม่มี อสม. ที่นับคาร์บครบทั้ง 2 รายการ';
  }
  return stages.notStarted > 0 ? `${of(stages.notStarted)}${idle}` : `${all}เริ่มนับคาร์บแล้ว`;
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
const countDone = (work: Pick<CarbTotal, 'stages'>): number[] => [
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

/** What the status "ดำเนินการสำเร็จ" does not say about citizens counted. */
export function describeCitizensStatus(total: CarbTotal, isRunning: boolean): string[] {
  const single = total.citizens.bins[1] ?? 0;
  const onlyOne =
    single > 0
      ? ` ${isRunning ? 'ปีนี้' : 'ปีนั้น'}มี อสม. ${formatCount(single)} คนที่นับให้ประชาชนเพียง 1 คน`
      : '';
  return [
    `ระบบ 3 หมอบันทึกว่า “ดำเนินการสำเร็จ” ตั้งแต่ อสม. นับคาร์บให้ประชาชนได้ 1 คน${onlyOne}`,
    ...(total.unstated > 0
      ? [
          `อสม. ${formatCount(total.unstated)} คนนับคาร์บให้ประชาชนโดยไม่ได้ระบุจำนวน ยอดประชาชนและกราฟจึงไม่รวมผลงานของกลุ่มนี้`,
        ]
      : []),
  ];
}
