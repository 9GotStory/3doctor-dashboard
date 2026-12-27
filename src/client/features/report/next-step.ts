import type { NextSteps } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { CARB_ITEM_LABELS, NCDS_ITEM_LABELS } from '@/features/overview/roster';

/**
 * Thai words for items not done and for ขั้นต่อไป (ADR-0028), for every report tab and file. The PO
 * approved them on 2026-12-27 (#203).
 */
export const NEXT_STEP = 'ขั้นต่อไป';

/** In place of 0: the name may only be spelled differently on that report. */
export const NOT_ON_REPORT = 'ไม่มีชื่อในรายงาน';

/** The two reports of items, with the names of the items in the order of the source. */
export const ITEM_JOBS = {
  ncds: { items: NCDS_ITEM_LABELS, complete: 'ทำครบ 6 รายการ' },
  carb: { items: CARB_ITEM_LABELS, complete: 'นับครบทั้ง 2 รายการ' },
} as const;
export type ItemJob = keyof typeof ITEM_JOBS;

const nameItems = (job: ItemJob, positions: readonly number[]) =>
  joinThaiList(ITEM_JOBS[job].items.filter((_, item) => positions.includes(item)));

export function describeMissing(
  job: ItemJob,
  missing: readonly number[],
  isYearEnded: boolean,
): string {
  const { items, complete } = ITEM_JOBS[job];
  if (missing.length === 0) return complete;
  const notDone = isYearEnded ? 'ไม่ได้ทำ' : 'ยังไม่ได้ทำ';
  return missing.length === items.length
    ? `${notDone}ทั้ง ${items.length} รายการ`
    : `${notDone} ${nameItems(job, missing)}`;
}

/** `null` in a running year: the ขั้นต่อไป says how many wait. */
export function describeNotScreened(waiting: number, isYearEnded: boolean): string | null {
  if (waiting === 0) return 'คัดกรองครบแล้ว';
  return isYearEnded ? `ไม่ได้คัดกรอง ${formatCount(waiting)} คน` : null;
}

/** What comes after `NEXT_STEP`; `null` without a next step in the job. */
export function describeNextStep(job: keyof NextSteps, steps: NextSteps): string | null {
  if (job === 'elderly') {
    return steps.elderly && `คัดกรองอีก ${formatCount(steps.elderly.people)} คน`;
  }
  const step = steps[job];
  return step && nameItems(job, step.items);
}
