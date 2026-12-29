import { isStatusDone, readStatusHeadCount } from './ncds-stage';

/**
 * The two นับคาร์บ items in the order of the source columns: for oneself, then for citizens.
 * `volunteer_item_first_done` stores these positions for good: never reorder them.
 */
export const CARB_STATUS_COLUMNS = ['สถานะนับคาร์บตนเอง', 'สถานะนับคาร์บประชาชน'] as const;

/** ขั้นของงานนับคาร์บ (GLOSSARY.md), from not started to both items done. */
export const CARB_STAGES = ['notStarted', 'selfOnly', 'citizensOnly', 'complete'] as const;
export type CarbStage = (typeof CARB_STAGES)[number];

export function getCarbStage(selfStatus: unknown, citizensStatus: unknown): CarbStage {
  if (isStatusDone(citizensStatus)) return isStatusDone(selfStatus) ? 'complete' : 'citizensOnly';
  return isStatusDone(selfStatus) ? 'selfOnly' : 'notStarted';
}

/**
 * Citizens for whom one อสม. has counted carbs: 0 when the item is not done, `null` when it is done
 * but the status states no head count.
 */
export function readCitizensCounted(citizensStatus: unknown): number | null {
  return isStatusDone(citizensStatus) ? readStatusHeadCount(citizensStatus) : 0;
}

/** Lower edges, in percent, of the bands for "share of the people in care who were counted". */
export const CARB_COVERAGE_BANDS = [0, 25, 50, 75, 100] as const;

/** The band of `CARB_COVERAGE_BANDS` that holds this share. `people` must be above 0. */
export function getCarbCoverageBand(counted: number, people: number): number {
  return CARB_COVERAGE_BANDS.findLastIndex((from) => (counted / people) * 100 >= from);
}
