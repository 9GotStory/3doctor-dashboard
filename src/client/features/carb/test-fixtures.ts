import { TOP_CITIZENS_BIN } from '@shared/index';
import type { CarbSummaryResponse } from '@/types/api';
import type { CarbTotal } from './progress';

/** `{ 1: 2, 10: 3 }` = two อสม. counted for one citizen each and three for 10 each. */
export const makeHeadCounts = (
  counts: Record<number, number>,
  middleHalf: CarbTotal['citizens']['middleHalf'] = null,
) => ({
  bins: Array.from({ length: TOP_CITIZENS_BIN + 1 }, (_, n) => counts[n] ?? 0),
  middleHalf,
});

const perStage = <T>(value: T) => ({
  notStarted: value,
  selfOnly: value,
  citizensOnly: value,
  complete: value,
});

/** Synthetic: 100 อสม., 80 not started (20 of them new), 90 citizens counted, 1,000 last year. */
export function makeTotal(overrides: Partial<CarbTotal> = {}): CarbTotal {
  return {
    volunteers: 100,
    stages: { notStarted: 80, selfOnly: 5, citizensOnly: 5, complete: 10 },
    citizensCounted: 90,
    unstated: 0,
    yearOnYear: {
      newNotStarted: 20,
      returning: perStage({
        volunteers: 0,
        citizensCounted: 0,
        citizensCountedLastYear: 0,
        shortfall: 0,
      }),
      ownPace: { reached: 0, half: 0, under: 0, citizensCounted: 0, citizensCountedLastYear: 0 },
    },
    lastYear: {
      volunteers: 80,
      itemsDone: [76, 72],
      citizensCounted: 1000,
      complete: 70,
      completeStillListed: 60,
      completeNotStarted: 45,
    },
    care: {
      population: 1200,
      stages: perStage({
        volunteers: 0,
        people: 0,
        diabetes: 0,
        volunteersWithDiabetes: 0,
        citizensCounted: 0,
        peopleStated: 0,
        citizensReached: 0,
      }),
      coverage: [0, 0, 0, 0, 0],
    },
    citizens: makeHeadCounts({ 0: 85, 1: 3, 7: 12 }, { from: 7, to: 7 }),
    citizensLastYear: null,
    ...overrides,
  };
}

export function makeSummary(overrides: Partial<CarbSummaryResponse> = {}): CarbSummaryResponse {
  const total = overrides.total === undefined ? makeTotal() : overrides.total;
  const area = total ?? makeTotal();
  const unit = (unitCode: string, unitName: string) => ({
    ...area,
    unitCode,
    unitName,
    villages: [],
    withoutVillage: {
      volunteers: area.volunteers,
      stages: area.stages,
      citizensCounted: area.citizensCounted,
      unstated: area.unstated,
    },
  });
  return {
    budgetYear: '2570',
    updatedAt: '24/12/2569 08:04',
    units: [unit('90001', 'รพ.สต.ตัวอย่างหนึ่ง'), unit('', 'ยังไม่ระบุหน่วยบริการ')],
    careStatus: 'ok',
    registryUpdatedAt: '24/12/2569 03:20:11',
    ...overrides,
    total,
  };
}
