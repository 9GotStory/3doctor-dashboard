import type { CarbStage } from '@shared/index';
import { countStarted, type CarbTotal } from './progress';

/** Stages of those who count for citizens, and of those who do not yet. */
const STARTED = ['citizensOnly', 'complete'] as const satisfies CarbStage[];
const WAITING = ['notStarted', 'selfOnly'] as const satisfies CarbStage[];

type Care = NonNullable<CarbTotal['care']>;
type CareField = keyof Care['stages']['complete'];

const sumStages = (care: Care, stages: readonly CarbStage[], field: CareField) =>
  stages.reduce((sum, stage) => sum + care.stages[stage][field], 0);

/**
 * People in care, by whether their อสม. counts for citizens. All figures cover only the อสม. found
 * in the registry.
 */
export interface CareReach {
  matched: number;
  waiting: number;
  started: number;
  /** Of `started`, with อสม. whose status says how many they counted for; the rest is unknown. */
  startedStated: number;
  /** Of `startedStated`. */
  reached: number;
}

/** `null` when either side has อสม. but the registry knows none of them: half a picture misleads. */
export function summarizeReach(total: CarbTotal): CareReach | null {
  const { care } = total;
  if (!care) return null;
  const started = sumStages(care, STARTED, 'volunteers');
  const waiting = sumStages(care, WAITING, 'volunteers');
  const allStarted = countStarted(total);
  if ((allStarted > 0 && started === 0) || (total.volunteers > allStarted && waiting === 0)) {
    return null;
  }
  return {
    matched: started + waiting,
    waiting: sumStages(care, WAITING, 'people'),
    started: sumStages(care, STARTED, 'people'),
    startedStated: sumStages(care, STARTED, 'peopleStated'),
    reached: sumStages(care, STARTED, 'citizensReached'),
  };
}
