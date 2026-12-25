import {
  ELDERLY_AGE_BANDS,
  ELDERLY_DIMENSIONS,
  getElderlyAge,
  getElderlyAgeBand,
  getRiskShareBin,
  getUniformResult,
  MIN_COMPARED_PEOPLE,
  RISK_SHARE_BINS,
  type ElderlyResultsResponse,
} from '@shared/index';
import {
  loadElderlyPeople,
  type ElderlyFilter,
  type ElderlyPeople,
  type ListedPerson,
  type MatchedPerson,
} from './elderly-people';
import { collectVolunteers, type Volunteer } from './elderly-volunteers';

type Total = NonNullable<ElderlyResultsResponse['total']>;
type Detail = Total['details'][number];
type Area = Omit<Total, 'details' | 'riskShares'>;

/** People with either result in a dimension. Without a known result, a person is in neither. */
function countResults(people: readonly ListedPerson[], dimension: number) {
  const counts = { risk: 0, normal: 0 };
  for (const { results } of people) {
    const result = results[dimension];
    if (result) counts[result] += 1;
  }
  return counts;
}

function summarizeArea(screened: readonly MatchedPerson[], volunteers: readonly Volunteer[]): Area {
  const riskCounts = { none: 0, one: 0, two: 0, threeOrMore: 0 };
  for (const { riskDimensions } of screened) {
    riskCounts[(['none', 'one', 'two'] as const)[riskDimensions] ?? 'threeOrMore'] += 1;
  }
  const uniform = {
    normal: { volunteers: 0, people: 0 },
    risk: { volunteers: 0, people: 0 },
  };
  for (const volunteer of volunteers) {
    const result = getUniformResult(volunteer.atRisk, volunteer.screened);
    if (result === null) continue;
    uniform[result].volunteers += 1;
    uniform[result].people += volunteer.screened;
  }
  return {
    screened: screened.length,
    dimensions: ELDERLY_DIMENSIONS.map((_, i) => countResults(screened, i)),
    riskCounts,
    screeners: {
      all: volunteers.length,
      compared: volunteers.filter((v) => v.screened >= MIN_COMPARED_PEOPLE).length,
      uniform,
    },
  };
}

/** How a risk in this dimension changed for the people screened in both years. */
function compareWithLastYear(screened: readonly MatchedPerson[], dimension: number) {
  const changes = { still: 0, resolved: 0, new: 0 };
  for (const { lastYear, results } of screened) {
    const before = lastYear?.results[dimension];
    const now = results[dimension];
    if (before === 'risk' && now === 'risk') changes.still += 1;
    if (before === 'risk' && now === 'normal') changes.resolved += 1;
    if (before === 'normal' && now === 'risk') changes.new += 1;
  }
  return changes;
}

function describeDimensions(
  people: ElderlyPeople,
  screened: readonly MatchedPerson[],
  budgetYear: string,
): Detail[] {
  const ofSex = (sex: 'female' | 'male') => screened.filter((p) => p.registry?.sex === sex);
  const women = ofSex('female');
  const men = ofSex('male');
  const byAge = ELDERLY_AGE_BANDS.map((band) =>
    screened.filter(
      ({ birthYear }) =>
        birthYear !== null && getElderlyAgeBand(getElderlyAge(budgetYear, birthYear)) === band,
    ),
  );
  return ELDERLY_DIMENSIONS.map((_, i) => {
    const atRiskHere = screened.filter((p) => p.results[i] === 'risk');
    return {
      lastYear: people.lastYear && countResults(people.lastYear, i),
      sinceLastYear: people.lastYear && compareWithLastYear(screened, i),
      sex: people.registryElders && { female: countResults(women, i), male: countResults(men, i) },
      ageBands: byAge.map((band) => countResults(band, i)),
      together: ELDERLY_DIMENSIONS.map((__, other) => countResults(atRiskHere, other).risk),
    };
  });
}

function countRiskShares(volunteers: readonly Volunteer[]): number[] {
  const bins = Array.from({ length: RISK_SHARE_BINS }, () => 0);
  for (const { atRisk, screened } of volunteers) {
    if (screened < MIN_COMPARED_PEOPLE) continue;
    const bin = getRiskShareBin(atRisk, screened);
    bins[bin] = (bins[bin] ?? 0) + 1;
  }
  return bins;
}

/**
 * Figures of the ผลการคัดกรอง part of the คัดกรองผู้สูงอายุ tab (#103, ADR-0020). Only counts: no
 * name, birth year or registry row is returned.
 */
export async function queryElderlyResults(
  db: D1Database,
  budgetYear: string,
  scope: readonly string[],
  filter: ElderlyFilter,
): Promise<ElderlyResultsResponse> {
  const people = await loadElderlyPeople(db, budgetYear, scope, filter);
  if (!people) {
    return { budgetYear, updatedAt: '-', total: null, units: [], registryStatus: null };
  }

  const screened = people.now.filter((p) => p.isScreened);
  const volunteers = collectVolunteers(people.now, budgetYear).filter((v) => v.screened > 0);
  const unitCodes = [...new Set(screened.map((p) => p.unitCode))]
    // People without a unit come last, as in the other unit lists
    .sort((a, b) => Number(a === '') - Number(b === '') || a.localeCompare(b));
  return {
    budgetYear,
    updatedAt: people.updatedAt,
    total: {
      ...summarizeArea(screened, volunteers),
      details: describeDimensions(people, screened, budgetYear),
      riskShares: countRiskShares(volunteers),
    },
    units: unitCodes.map((unitCode) => ({
      unitCode,
      unitName: people.unitNameOf(unitCode),
      ...summarizeArea(
        screened.filter((p) => p.unitCode === unitCode),
        volunteers.filter((v) => v.unitCode === unitCode),
      ),
    })),
    registryStatus: people.registryStatus,
  };
}
