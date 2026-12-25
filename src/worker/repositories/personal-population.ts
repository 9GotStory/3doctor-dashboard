import {
  PLACEHOLDER_HOUSE_NUMBERS,
  ELDERLY_AGE_BANDS,
  getElderlyAgeBand,
  type PersonalPopulationResponse,
} from '@shared/index';
import { isAged, loadRegistry, UnitTable } from './personal-people';

/** First age of the last, open band. */
const LAST_BAND = 90;
/** Ages shown one by one, to see at which age people start to have a dependency group. */
const SINGLE_YEARS = { from: 60, to: 74 };

/** Figures of the ประชากรในทะเบียน tab: `GET /api/personal/population` (ADR-0021). */
export async function queryPersonalPopulation(
  db: D1Database,
  nowMs: number,
): Promise<PersonalPopulationResponse> {
  const { ageYear, units, people } = await loadRegistry(db, nowMs);

  const ageBands = Array.from({ length: LAST_BAND / 5 + 1 }, (_, i) => ({
    from: i * 5,
    male: 0,
    female: 0,
    unstated: 0,
  }));
  const unitTable = new UnitTable(units, () => ({
    people: 0,
    under15: 0,
    aged15To59: 0,
    aged60: 0,
    unknownAge: 0,
  }));
  const dependencyByAge = Array.from(
    { length: SINGLE_YEARS.to - SINGLE_YEARS.from + 1 },
    (_, i) => ({ age: SINGLE_YEARS.from + i, withGroup: 0, withoutGroup: 0 }),
  );
  const dependencyByBand = ELDERLY_AGE_BANDS.map((from) => ({
    from: Number(from),
    social: 0,
    homebound: 0,
    bedridden: 0,
    none: 0,
  }));
  const under60WithGroup = { people: 0, dependents: 0 };
  const withoutHousehold = { blankHouseNumber: 0, placeholderHouseNumber: 0, noVillage: 0 };
  let unknownAge = 0;

  for (const person of people) {
    const { age, group } = person;
    const unit = unitTable.of(person.unit);
    unit.people += 1;
    if (age === null) {
      unknownAge += 1;
      unit.unknownAge += 1;
    } else {
      const sex = person.sex === 'ชาย' ? 'male' : person.sex === 'หญิง' ? 'female' : 'unstated';
      ageBands[Math.floor(Math.min(age, LAST_BAND) / 5)]![sex] += 1;
      unit[age < 15 ? 'under15' : age < 60 ? 'aged15To59' : 'aged60'] += 1;

      const year = dependencyByAge[age - SINGLE_YEARS.from];
      if (year) year[group ? 'withGroup' : 'withoutGroup'] += 1;
      const band = dependencyByBand.find((b) => b.from === getElderlyAgeBand(age));
      if (band) band[group ?? 'none'] += 1;
    }
    if (group && isAged(person, 0, 59)) {
      under60WithGroup.people += 1;
      if (person.dependent) under60WithGroup.dependents += 1;
    }
    if (!person.household) {
      if (person.houseNumber === '') withoutHousehold.blankHouseNumber += 1;
      else if (PLACEHOLDER_HOUSE_NUMBERS.some((n) => n === person.houseNumber)) {
        withoutHousehold.placeholderHouseNumber += 1;
      } else withoutHousehold.noVillage += 1;
    }
  }

  return {
    ageYear,
    people: people.length,
    unknownAge,
    ageBands,
    units: unitTable.list((u) => u.people),
    dependencyByAge,
    dependencyByBand,
    under60WithGroup,
    withoutHousehold,
  };
}
