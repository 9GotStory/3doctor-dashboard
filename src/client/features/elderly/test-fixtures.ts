import type { ElderlySummaryResponse } from '@/types/api';
import type { ElderlyTotal } from './progress';
import type { ElderlySummaryUnit } from './units';

type Village = ElderlySummaryUnit['villages'][number];

const none = { screened: 0, waiting: 0 };

export const makeVillage = (overrides: Partial<Village> = {}): Village => ({
  tambon: 'บ้านกลาง',
  villageNo: 1,
  villageName: 'บ้านตัวอย่าง',
  screened: 0,
  waiting: 0,
  priority: 0,
  aged80: 0,
  volunteers: 0,
  notListed: 0,
  ...overrides,
});

/** Synthetic: 100 people, 60 screened, 40 waiting; 10 อสม., 5 not started. */
function makeArea(): Omit<ElderlyTotal, 'trend' | 'quality'> {
  return {
    screened: 60,
    waiting: 40,
    groups: { normal: 32, oneOrTwo: 20, threeOrMore: 8 },
    finals: [
      { budgetYear: '2569', screened: 94, waiting: 6 },
      { budgetYear: '2568', screened: 87, waiting: 13 },
    ],
    volunteers: {
      finished: { volunteers: 3, screened: 45, waiting: 0 },
      partWay: { volunteers: 2, screened: 15, waiting: 10 },
      notStarted: { volunteers: 5, screened: 0, waiting: 30 },
    },
    backlog: [{ waiting: 5, volunteers: 2 }],
    withoutVolunteer: 0,
    yearOnYear: null,
    ageBands: Array.from({ length: 7 }, () => none),
    ageOutside: none,
    priority: {
      riskLastYear: { people: 12, threeOrMore: 2 },
      aged80: { people: 9, riskLastYear: 3 },
      homebound: null,
      inAnyGroup: 18,
    },
    registry: null,
  };
}

export function makeTotal(overrides: Partial<ElderlyTotal> = {}): ElderlyTotal {
  return {
    ...makeArea(),
    trend: [{ date: '2026-12-24', screened: 60, waiting: 40 }],
    quality: {
      repeatedScreened: 0,
      repeatedWaiting: 0,
      onBothLists: 0,
      withoutUnit: 0,
      riskWithoutDimension: 0,
      withoutDimensionResult: 0,
    },
    ...overrides,
  };
}

export function makeUnit(overrides: Partial<ElderlySummaryUnit> = {}): ElderlySummaryUnit {
  return {
    ...makeArea(),
    unitCode: '90001',
    unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
    villages: [
      makeVillage({ screened: 50, waiting: 10, volunteers: 3 }),
      makeVillage({
        villageNo: 2,
        villageName: 'บ้านสมมติ',
        screened: 10,
        waiting: 30,
        volunteers: 4,
      }),
    ],
    withoutVillage: { ...none, priority: 0, aged80: 0, volunteers: 0 },
    ...overrides,
  };
}

export function makeSummary(
  overrides: Partial<ElderlySummaryResponse> = {},
): ElderlySummaryResponse {
  return {
    budgetYear: '2570',
    updatedAt: '24/12/2569 08:04',
    total: makeTotal(),
    units: [makeUnit()],
    registryStatus: 'ok',
    registryUpdatedAt: '24/12/2569 03:20:11',
    ...overrides,
  };
}
