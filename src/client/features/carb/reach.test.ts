import { describe, expect, it } from 'vitest';
import type { CarbStage } from '@shared/index';
import { summarizeReach } from './reach';
import type { CarbTotal } from './progress';
import { makeTotal } from './test-fixtures';

type Care = NonNullable<CarbTotal['care']>;
type StageCare = Care['stages'][CarbStage];

const NOBODY: StageCare = {
  volunteers: 0,
  people: 0,
  diabetes: 0,
  volunteersWithDiabetes: 0,
  citizensCounted: 0,
  peopleStated: 0,
  citizensReached: 0,
};
const makeCare = (stages: Partial<Record<CarbStage, Partial<StageCare>>>): Care => ({
  population: 1200,
  stages: {
    notStarted: { ...NOBODY, ...stages.notStarted },
    selfOnly: { ...NOBODY, ...stages.selfOnly },
    citizensOnly: { ...NOBODY, ...stages.citizensOnly },
    complete: { ...NOBODY, ...stages.complete },
  },
  coverage: [0, 0, 0, 0, 0],
});

/** 15 of 100 have started; `waiting` people are with the others. */
const withPeople = (waiting: number, started: number, reached: number) =>
  makeTotal({
    care: makeCare({
      notStarted: { volunteers: 80, people: waiting },
      complete: {
        volunteers: 15,
        people: started,
        peopleStated: started,
        citizensReached: reached,
      },
    }),
  });

describe('summarizeReach (#95)', () => {
  it('splits the people in care by whether their อสม. has started', () => {
    expect(summarizeReach(withPeople(900, 300, 100))).toEqual({
      matched: 95,
      waiting: 900,
      started: 300,
      startedStated: 300,
      reached: 100,
    });
  });

  it('gives nothing when the registry does not know one of the two sides', () => {
    expect(summarizeReach(makeTotal({ care: null }))).toBeNull();
    const onlyWaiting = makeCare({ notStarted: { volunteers: 80, people: 900 } });
    expect(summarizeReach(makeTotal({ care: onlyWaiting }))).toBeNull();
  });
});
