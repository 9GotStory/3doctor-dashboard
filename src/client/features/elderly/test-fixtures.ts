import type {
  DashboardUnitOption,
  ElderlyPeopleResponse,
  ElderlyResultsResponse,
  ElderlySummaryResponse,
  ElderlyVolunteersResponse,
  ElderlyWaitListResponse,
} from '@/types/api';
import type { Person } from './people';
import type { ElderlyTotal } from './progress';
import type { ResultsTotal, ResultsUnit } from './results';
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

type YearOnYear = NonNullable<ElderlyTotal['yearOnYear']>;

/** Of the people at risk last year 40% wait, of the others 30%. */
export const makeYearOnYear = (overrides: Partial<YearOnYear> = {}): YearOnYear => ({
  risk: { risk: 90, normal: 30, waiting: 80, notListed: 0 },
  normal: { risk: 30, normal: 90, waiting: 60, notListed: 20 },
  noResult: { risk: 10, normal: 30, waiting: 20 },
  ...overrides,
});

/** ติดบ้าน is behind, the sexes are equal. */
export const makeRegistry = (): NonNullable<ElderlyTotal['registry']> => ({
  dependency: {
    social: { screened: 49, waiting: 21 },
    homebound: { screened: 3, waiting: 7 },
    bedridden: { screened: 3, waiting: 2 },
    unspecified: { screened: 3, waiting: 7 },
  },
  sex: {
    female: { screened: 30, waiting: 20 },
    male: { screened: 27, waiting: 18 },
    unspecified: none,
  },
  unmatched: { screened: 3, waiting: 2 },
  aged60: 0,
  notListed: 0,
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

/** `risk[i]` people of `people` are at risk in the dimension `i`. */
const makeDimensions = (people: number, risk: readonly number[]) =>
  Array.from({ length: 9 }, (_, i) => ({ risk: risk[i] ?? 0, normal: people - (risk[i] ?? 0) }));

type Detail = ResultsTotal['details'][number];

/** Of the people at risk 12 in 40 are women, 8 in 40 men; more with age, and one small band. */
export const makeDetail = (overrides: Partial<Detail> = {}): Detail => ({
  lastYear: { risk: 10, normal: 90 },
  sinceLastYear: { still: 6, resolved: 4, new: 9 },
  sex: { female: { risk: 12, normal: 28 }, male: { risk: 8, normal: 32 } },
  ageBands: [
    { risk: 2, normal: 18 },
    { risk: 4, normal: 16 },
    { risk: 5, normal: 15 },
    { risk: 5, normal: 10 },
    { risk: 3, normal: 2 },
    { risk: 1, normal: 0 },
    { risk: 0, normal: 0 },
  ],
  together: [5, 0, 10, 20, 0, 1, 0, 0, 4],
  ...overrides,
});

const makeScreeners = (): ResultsTotal['screeners'] => ({
  all: 12,
  compared: 10,
  uniform: { normal: { volunteers: 3, people: 21 }, risk: { volunteers: 1, people: 6 } },
});

/** Synthetic: 100 people screened, 50 at risk; การมองเห็น (dimension 4) is found most often. */
export const makeResultsTotal = (overrides: Partial<ResultsTotal> = {}): ResultsTotal => ({
  screened: 100,
  dimensions: makeDimensions(100, [5, 0, 15, 20, 0, 2, 0, 0, 12]),
  riskCounts: { none: 50, one: 30, two: 12, threeOrMore: 8 },
  screeners: makeScreeners(),
  details: Array.from({ length: 9 }, () => makeDetail()),
  riskShares: [3, 0, 1, 1, 2, 1, 1, 0, 0, 0, 0, 1],
  ...overrides,
});

export const makeResultsUnit = (overrides: Partial<ResultsUnit> = {}): ResultsUnit => ({
  unitCode: '90001',
  unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
  screened: 60,
  dimensions: makeDimensions(60, [3, 0, 9, 15, 0, 1, 0, 0, 6]),
  riskCounts: { none: 30, one: 18, two: 7, threeOrMore: 5 },
  screeners: makeScreeners(),
  ...overrides,
});

export const makeResults = (
  overrides: Partial<ElderlyResultsResponse> = {},
): ElderlyResultsResponse => ({
  budgetYear: '2570',
  updatedAt: '24/12/2569 08:04',
  total: makeResultsTotal(),
  units: [
    makeResultsUnit(),
    makeResultsUnit({
      unitCode: '90002',
      unitName: 'รพ.สต.ตัวอย่างสอง',
      screened: 50,
      dimensions: makeDimensions(50, [2, 0, 6, 5, 0, 1, 0, 0, 6]),
      riskCounts: { none: 40, one: 5, two: 3, threeOrMore: 2 },
      screeners: {
        all: 6,
        compared: 4,
        uniform: { normal: { volunteers: 0, people: 0 }, risk: { volunteers: 0, people: 0 } },
      },
    }),
    makeResultsUnit({
      unitCode: '90003',
      unitName: 'รพ.สต.ตัวอย่างสาม',
      screened: 6,
      dimensions: makeDimensions(6, [3]),
      riskCounts: { none: 3, one: 3, two: 0, threeOrMore: 0 },
    }),
  ],
  registryStatus: 'ok',
  ...overrides,
});

export const makeOption = (overrides: Partial<DashboardUnitOption> = {}): DashboardUnitOption => ({
  code: '90001',
  name: 'รพ.สต.ตัวอย่างหนึ่ง',
  tambon: 'บ้านกลาง',
  coveredTambons: ['บ้านกลาง'],
  villageCount: 2,
  ...overrides,
});

/** Aged 84, at risk last year, still waiting. */
export const makePerson = (overrides: Partial<Person> = {}): Person => ({
  prefix: 'นาย',
  name: 'สมมติ ตัวอย่าง',
  age: 84,
  unitCode: '90001',
  unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
  tambon: 'บ้านกลาง',
  houseNumber: null,
  villageNo: 1,
  villageName: 'บ้านตัวอย่าง',
  volunteer: 'นางทดลอง ตัวอย่าง',
  group: 'waiting',
  lastYearRisks: 4,
  dependency: 'homebound',
  results: null,
  ...overrides,
});

export const makePeople = (
  overrides: Partial<ElderlyPeopleResponse> = {},
): ElderlyPeopleResponse => ({
  budgetYear: '2570',
  updatedAt: '',
  records: [makePerson()],
  total: 9,
  page: 1,
  pages: 1,
  volunteer: null,
  hasLastYear: true,
  registryStatus: 'ok',
  ...overrides,
});

type Volunteer = ElderlyVolunteersResponse['volunteers'][number];
type SheetWithoutVolunteer = ElderlyVolunteersResponse['withoutVolunteer'][number];

/** Has not screened any of three people. */
export const makeVolunteer = (overrides: Partial<Volunteer> = {}): Volunteer => ({
  screenerHash: 'a'.repeat(32),
  name: 'นายสมมติ ตัวอย่าง',
  unitCode: '90001',
  unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
  village: { tambon: 'บ้านกลาง', villageNo: 1, villageName: 'บ้านตัวอย่าง' },
  screened: 0,
  waiting: 3,
  priority: 1,
  state: 'notStarted',
  ...overrides,
});

export const makeSheetWithoutVolunteer = (
  overrides: Partial<SheetWithoutVolunteer> = {},
): SheetWithoutVolunteer => ({
  screenerHash: 'c'.repeat(32),
  name: '',
  unitCode: '90001',
  unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
  waiting: 2,
  priority: 0,
  ...overrides,
});

export const makeVolunteers = (
  overrides: Partial<ElderlyVolunteersResponse> = {},
): ElderlyVolunteersResponse => ({
  budgetYear: '2570',
  updatedAt: '',
  volunteers: [makeVolunteer()],
  withoutVolunteer: [],
  registryStatus: 'ok',
  ...overrides,
});

export const makeWait = (
  overrides: Partial<ElderlyWaitListResponse> = {},
): ElderlyWaitListResponse => ({
  budgetYear: '2570',
  updatedAt: '',
  lastStatus: 'ok',
  records: [{ คำนำหน้า: 'นาย', 'ชื่อ-นามสกุล': 'สมมติ ตัวอย่าง', บ้านเลขที่: '1' }],
  total: 1,
  page: 1,
  pages: 1,
  villages: [],
  ...overrides,
});
