import type {
  PersonalPopulationResponse,
  PersonalSummaryResponse,
  PersonalVulnerableResponse,
} from '@/types/api';
import type { Counts, GroupRow } from './vulnerable';

type VillageRow = PersonalVulnerableResponse['villages'][number];

export const makeCounts = (overrides: Partial<Counts> = {}): Counts => ({
  people: 0,
  aged60: 0,
  aged80: 0,
  aged80Alone: 0,
  homebound: 0,
  bedridden: 0,
  aged60Dependents: 0,
  oskMembers: 0,
  missingDoctor1: 0,
  missingDoctor2: 0,
  missingDoctor3: 0,
  dependentsWithDoctor1: 0,
  dependentsWithoutThreeDoctors: 0,
  dependentsAlone: 0,
  dependentsWithOthers: 0,
  dependentsWithDisease: 0,
  dependentsWithPhone: 0,
  dependentsInHomesWithoutOsk: 0,
  homes: 0,
  homesWithOsk: 0,
  dependentHomes: 0,
  dependentHomesWithoutOsk: 0,
  dependentHomesWithoutAdult: 0,
  dependentHomesWithSeveral: 0,
  ...overrides,
});

export const makeGroup = (
  key: string,
  label: string,
  overrides: Partial<GroupRow> = {},
): GroupRow => ({
  ...makeCounts(),
  key,
  label,
  ...overrides,
});

export const makeVillageRow = (overrides: Partial<VillageRow> = {}): VillageRow => ({
  ...makeCounts(),
  tambon: 'บ้านกลาง',
  villageNo: 1,
  villageName: 'บ้านตัวอย่าง',
  unitKey: 'GA1',
  ...overrides,
});

/** Four units and 100 homebound or bedridden people, 40 of them without three doctors. */
export const makeVulnerable = (
  overrides: Partial<PersonalVulnerableResponse> = {},
): PersonalVulnerableResponse => ({
  ageYear: 2569,
  district: makeCounts({
    people: 5000,
    aged60: 1500,
    aged80: 200,
    aged80Alone: 30,
    homebound: 80,
    bedridden: 20,
    aged60Dependents: 98,
    oskMembers: 900,
    missingDoctor1: 7,
    missingDoctor2: 1200,
    missingDoctor3: 1300,
    dependentsWithDoctor1: 99,
    dependentsWithoutThreeDoctors: 40,
    dependentsAlone: 25,
    dependentsWithOthers: 70,
    dependentsWithDisease: 32,
    dependentsWithPhone: 6,
    dependentsInHomesWithoutOsk: 64,
    homes: 1900,
    homesWithOsk: 700,
    dependentHomes: 95,
    dependentHomesWithoutOsk: 61,
    dependentHomesWithoutAdult: 22,
    dependentHomesWithSeveral: 5,
  }),
  units: [
    makeGroup('GA1', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง', {
      people: 1500,
      aged60: 400,
      aged80: 60,
      aged80Alone: 12,
      homebound: 40,
      bedridden: 10,
      aged60Dependents: 48,
      dependentsWithoutThreeDoctors: 30,
      dependentsInHomesWithoutOsk: 34,
    }),
    makeGroup('GA2', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านสอง', {
      people: 1500,
      aged60: 500,
      aged80: 70,
      aged80Alone: 10,
      homebound: 20,
      bedridden: 5,
      aged60Dependents: 25,
      dependentsWithoutThreeDoctors: 6,
      dependentsInHomesWithoutOsk: 20,
    }),
    makeGroup('GA3', 'โรงพยาบาลสอง', {
      people: 1200,
      aged60: 400,
      aged80: 50,
      aged80Alone: 5,
      homebound: 15,
      bedridden: 3,
      aged60Dependents: 18,
      dependentsWithoutThreeDoctors: 3,
      dependentsInHomesWithoutOsk: 7,
    }),
    makeGroup('GA4', 'สถานบริการสาธารณสุขชุมชนบ้านสี่', {
      people: 780,
      aged60: 200,
      aged80: 20,
      aged80Alone: 3,
      homebound: 4,
      bedridden: 1,
      aged60Dependents: 5,
      dependentsWithoutThreeDoctors: 1,
      dependentsInHomesWithoutOsk: 3,
    }),
    makeGroup('__UNASSIGNED__', 'ยังระบุหน่วยบริการไม่ได้', {
      isUnassigned: true,
      people: 20,
      homebound: 1,
      bedridden: 1,
    }),
  ],
  tambons: [
    makeGroup('บ้านกลาง', 'บ้านกลาง', { people: 4000, homebound: 70, bedridden: 18 }),
    makeGroup('หัวเมือง', 'หัวเมือง', { people: 980, homebound: 9, bedridden: 2 }),
    makeGroup('', 'ไม่ระบุตำบล', { isUnassigned: true, people: 20, homebound: 1 }),
  ],
  villages: [
    ...Array.from({ length: 16 }, (_, i) =>
      makeVillageRow({ villageNo: i + 1, aged60: 25, homebound: i === 0 ? 5 : 1 }),
    ),
    makeVillageRow({ villageNo: 0, villageName: '', homebound: 20, bedridden: 10 }),
    makeVillageRow({
      tambon: 'หัวเมือง',
      villageNo: 1,
      villageName: 'บ้านอื่น',
      unitKey: 'GA2',
      aged60: 500,
      homebound: 20,
      bedridden: 5,
    }),
  ],
  unitsWithFewOsk: 2,
  aged60Living: { alone: 300, onlyAged60: 400, withOthers: 750, unknown: 50 },
  aged60HomesWithChildrenOnly: 35,
  ...overrides,
});

type UnitAges = PersonalPopulationResponse['units'][number];

export const makeUnitAges = (overrides: Partial<UnitAges> = {}): UnitAges => ({
  key: 'GA1',
  label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
  people: 0,
  under15: 0,
  aged15To59: 0,
  aged60: 0,
  unknownAge: 0,
  ...overrides,
});

/** 1,000 people of known age, 400 of them aged 60 and over and 60 of those without a group. */
export const makePopulation = (
  overrides: Partial<PersonalPopulationResponse> = {},
): PersonalPopulationResponse => ({
  ageYear: 2569,
  people: 1004,
  unknownAge: 4,
  ageBands: Array.from({ length: 19 }, (_, i) => {
    const people: Record<number, [number, number]> = {
      0: [2, 3],
      5: [30, 25],
      40: [170, 170],
      55: [95, 104],
      60: [100, 120],
      70: [60, 80],
      80: [10, 20],
      90: [4, 6],
    };
    const [male, female] = people[i * 5] ?? [0, 0];
    return { from: i * 5, male, female, unstated: i === 8 ? 1 : 0 };
  }),
  units: [
    makeUnitAges({ people: 300, under15: 30, aged15To59: 210, aged60: 60 }),
    makeUnitAges({
      key: 'GA2',
      label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านสอง',
      people: 502,
      aged15To59: 200,
      aged60: 300,
      unknownAge: 2,
    }),
    makeUnitAges({
      key: 'GA3',
      label: 'โรงพยาบาลสอง',
      people: 196,
      under15: 30,
      aged15To59: 126,
      aged60: 40,
    }),
    makeUnitAges({
      key: 'GA4',
      label: 'สถานบริการสาธารณสุขชุมชนบ้านสี่',
      people: 4,
      aged15To59: 4,
    }),
    makeUnitAges({
      key: '__UNASSIGNED__',
      label: 'ยังระบุหน่วยบริการไม่ได้',
      isUnassigned: true,
      people: 2,
      unknownAge: 2,
    }),
  ],
  dependencyByAge: Array.from({ length: 15 }, (_, i) => ({
    age: 60 + i,
    withGroup: i < 5 ? 34 : i < 10 ? 0 : 27,
    withoutGroup: i < 5 ? 10 : i === 10 ? 5 : 0,
  })),
  dependencyByBand: [
    { from: 60, social: 160, homebound: 8, bedridden: 2, none: 50 },
    { from: 65, social: 0, homebound: 0, bedridden: 0, none: 0 },
    { from: 70, social: 120, homebound: 12, bedridden: 3, none: 5 },
    { from: 75, social: 0, homebound: 0, bedridden: 0, none: 0 },
    { from: 80, social: 20, homebound: 5, bedridden: 1, none: 4 },
    { from: 85, social: 0, homebound: 0, bedridden: 0, none: 0 },
    { from: 90, social: 4, homebound: 3, bedridden: 2, none: 1 },
  ],
  under60WithGroup: { people: 12, dependents: 3 },
  withoutHousehold: { blankHouseNumber: 6, placeholderHouseNumber: 3, noVillage: 1 },
  ...overrides,
});

export const makeRegistrySummary = (
  overrides: Partial<PersonalSummaryResponse> = {},
): PersonalSummaryResponse => ({
  syncMeta: {
    recordsTotal: 5000,
    activeCount: 5000,
    inactiveCount: 0,
    detailSyncedCount: 5000,
    detailPendingCount: 0,
    hospcodeCount: 4,
    lastListSyncAt: '23/12/2569 20:10:00',
    lastDetailSyncAt: '24/12/2569 17:36:00',
    lastStatus: '✅ ดึงรายละเอียดแล้ว 5000/5000 ราย',
    lastColo: 'BKK',
  },
  hospcodes: [{ hospcode: 'GA1', unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง', count: 1500 }],
  unassignedHospcodeCount: 20,
  tambons: [{ value: 'บ้านกลาง', count: 4000 }],
  statuses: [],
  elderlyGroups: [],
  oskStatuses: [],
  headline: {
    villages: 85,
    withThreeDoctors: 2850,
    dependents: 100,
    dependentsWithoutThreeDoctors: 40,
  },
  ...overrides,
});
