import { describe, expect, it } from 'vitest';
import { getCarbCoverageBand, getCarbStage, readCitizensCounted } from './carb-stage';

const DONE = 'ดำเนินการสำเร็จ';
const PENDING = 'ยังไม่ได้ดำเนินการ';

describe('getCarbStage', () => {
  it.each([
    [PENDING, PENDING, 'notStarted'],
    [undefined, '', 'notStarted'],
    [DONE, PENDING, 'selfOnly'],
    [PENDING, `${DONE} (3 คน)`, 'citizensOnly'],
    [DONE, `${DONE} (3 คน)`, 'complete'],
  ])('puts %s + %s in %s', (self, citizens, stage) => {
    expect(getCarbStage(self, citizens)).toBe(stage);
  });
});

describe('readCitizensCounted', () => {
  it('reads the head count, and tells "not done" from "done without a count"', () => {
    expect(readCitizensCounted(`${DONE} (1,005 คน)`)).toBe(1005);
    expect(readCitizensCounted(DONE)).toBeNull();
    expect(readCitizensCounted(PENDING)).toBe(0);
    expect(readCitizensCounted(undefined)).toBe(0);
  });
});

describe('getCarbCoverageBand', () => {
  it.each([
    [1, 100, 0],
    [1, 4, 1],
    [49, 100, 1],
    [1, 2, 2],
    [99, 100, 3],
    [10, 10, 4],
    [30, 10, 4],
  ])('puts %i of %i in band %i', (counted, people, band) => {
    expect(getCarbCoverageBand(counted, people)).toBe(band);
  });
});
