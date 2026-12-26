import type {
  PersonalCompletenessResponse,
  PersonalDoctorsResponse,
  PersonalListItem,
  PersonalListResponse,
  PersonalPopulationResponse,
  PersonalSummaryResponse,
  PersonalVolunteersResponse,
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

type UnitDoctors = PersonalDoctorsResponse['units'][number];
type UnitVolunteers = PersonalDoctorsResponse['volunteers']['units'][number];
type Volunteer = PersonalVolunteersResponse['records'][number];

export const makeUnitDoctors = (overrides: Partial<UnitDoctors> = {}): UnitDoctors => ({
  key: 'GA1',
  label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
  people: 100,
  missingDoctor1: 0,
  missingDoctor2: 0,
  missingDoctor3: 0,
  ...overrides,
});

export const makeUnitVolunteers = (overrides: Partial<UnitVolunteers> = {}): UnitVolunteers => ({
  key: 'GA1',
  label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
  volunteers: 0,
  knownAge: 0,
  aged60: 0,
  aged70: 0,
  ...overrides,
});

/** People by whether they have doctor 1, 2 and 3. */
export const makeCombinations = (
  people: Partial<Record<`${0 | 1}${0 | 1}${0 | 1}`, number>>,
): PersonalDoctorsResponse['combinations'] =>
  (['111', '110', '101', '100', '011', '010', '001', '000'] as const).map((key) => ({
    doctor1: key[0] === '1',
    doctor2: key[1] === '1',
    doctor3: key[2] === '1',
    people: people[key] ?? 0,
  }));

/** 1,000 people in seven units, most of the gap of doctor 2 in two of them. 40 อสม. */
export const makeDoctors = (
  overrides: Partial<PersonalDoctorsResponse> = {},
): PersonalDoctorsResponse => {
  const places = {
    1: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
    2: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านสอง',
    3: 'โรงพยาบาลสอง',
    4: 'สถานบริการสาธารณสุขชุมชนบ้านสี่',
    5: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านห้า',
    6: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหก',
    7: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านเจ็ด',
  };
  const unit = (n: keyof typeof places) => ({ key: `GA${n}`, label: places[n] });
  return {
    ageYear: 2569,
    people: 1000,
    combinations: makeCombinations({ 111: 598, 101: 150, 110: 48, 100: 200, '011': 4 }),
    units: [
      makeUnitDoctors({ ...unit(3), people: 300, missingDoctor2: 200, missingDoctor3: 240 }),
      makeUnitDoctors({ ...unit(1), people: 200, missingDoctor2: 120, missingDoctor1: 1 }),
      makeUnitDoctors({ ...unit(2), people: 200, missingDoctor2: 20 }),
      makeUnitDoctors({ ...unit(5), people: 150, missingDoctor2: 8 }),
      makeUnitDoctors({ ...unit(6), people: 141, missingDoctor1: 3 }),
      makeUnitDoctors({ ...unit(4), people: 5, missingDoctor3: 4 }),
      makeUnitDoctors({ ...unit(7), people: 0 }),
      makeUnitDoctors({
        key: '__UNASSIGNED__',
        label: 'ยังระบุหน่วยบริการไม่ได้',
        isUnassigned: true,
        people: 4,
        missingDoctor2: 2,
        missingDoctor3: 4,
      }),
    ],
    doctor2: [
      { name: 'หมอสอง สมมุติหนึ่ง', people: 520, units: [unit(2)], villages: 3 },
      { name: 'หมอสอง สมมุติสอง', people: 100, units: [unit(3), unit(5)], villages: 2 },
      { name: 'หมอสอง สมมุติสาม', people: 30, units: [unit(1), unit(2), unit(5)], villages: 3 },
    ],
    doctor3: [
      { name: 'หมอสาม สมมุติหนึ่ง', people: 700, units: [unit(1), unit(2), unit(5)], villages: 9 },
      { name: 'หมอสาม สมมุติสอง', people: 52, units: [unit(6)], villages: 1 },
    ],
    volunteers: {
      total: 40,
      people: [
        { count: 4, volunteers: 5 },
        { count: 20, volunteers: 25 },
        { count: 29, volunteers: 2 },
        { count: 30, volunteers: 6 },
        { count: 72, volunteers: 2 },
      ],
      households: [
        { count: 0, volunteers: 1 },
        { count: 9, volunteers: 34 },
        { count: 15, volunteers: 4 },
        { count: 21, volunteers: 1 },
      ],
      medianPeople: 20,
      medianHouseholds: 9,
      withLoad: { people30: 8, households15: 5, dependents1: 12, dependents2: 3 },
      unknownAge: 8,
      ageBands: [
        { from: 0, volunteers: 2 },
        { from: 40, volunteers: 6 },
        { from: 50, volunteers: 12 },
        { from: 60, volunteers: 10 },
        { from: 70, volunteers: 2 },
      ],
      peopleOfAged60: 350,
      units: [
        makeUnitVolunteers({ ...unit(3), volunteers: 16, knownAge: 12, aged60: 3 }),
        makeUnitVolunteers({ ...unit(1), volunteers: 14, knownAge: 12, aged60: 6, aged70: 2 }),
        makeUnitVolunteers({ ...unit(2), volunteers: 9, knownAge: 8, aged60: 3 }),
        makeUnitVolunteers(unit(7)),
        makeUnitVolunteers({
          key: '__UNASSIGNED__',
          label: 'ยังระบุหน่วยบริการไม่ได้',
          isUnassigned: true,
          volunteers: 1,
        }),
      ],
    },
    ...overrides,
  };
};

type Completeness = PersonalCompletenessResponse;
type Fields = Completeness['district'];

/** Every field recorded for everybody, except those given as `[recorded, base]`. */
export const makeFields = (
  people: number,
  overrides: Partial<Record<keyof Fields, [recorded: number, base: number]>> = {},
): Fields => {
  const field = (key: keyof Fields) => {
    const [recorded, base] = overrides[key] ?? [people, people];
    return { recorded, base };
  };
  return {
    unitCode: field('unitCode'),
    doctor1: field('doctor1'),
    doctor2: field('doctor2'),
    doctor3: field('doctor3'),
    group60To64: field('group60To64'),
    group65Up: field('group65Up'),
    homesWithOsk: field('homesWithOsk'),
    phone: field('phone'),
    disease: field('disease'),
  };
};

/** 1,000 people: three units, one of them of 5 people and one without a unit code, and 4 others. */
export const makeCompleteness = (overrides: Partial<Completeness> = {}): Completeness => ({
  ageYear: 2569,
  people: 1000,
  district: makeFields(1000, {
    unitCode: [796, 1000],
    doctor1: [996, 1000],
    doctor2: [400, 1000],
    group60To64: [30, 90],
    group65Up: [190, 200],
    homesWithOsk: [100, 400],
    phone: [66, 1000],
    disease: [90, 1000],
  }),
  units: [
    {
      key: 'GA3',
      label: 'โรงพยาบาลสอง',
      people: 791,
      aged60: 200,
      aged60Dependents: 2,
      fields: makeFields(791, {
        doctor2: [200, 791],
        group60To64: [25, 80],
        homesWithOsk: [20, 310],
        phone: [0, 791],
        disease: [80, 791],
      }),
    },
    {
      key: 'GA1',
      label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
      people: 200,
      aged60: 90,
      aged60Dependents: 15,
      fields: makeFields(200, {
        unitCode: [0, 200],
        group60To64: [5, 8],
        homesWithOsk: [80, 88],
        phone: [66, 200],
        disease: [10, 200],
      }),
    },
    {
      key: 'GA4',
      label: 'สถานบริการสาธารณสุขชุมชนบ้านสี่',
      people: 5,
      aged60: 0,
      aged60Dependents: 0,
      fields: makeFields(5, { doctor2: [1, 5], group60To64: [0, 0] }),
    },
    {
      key: 'GA7',
      label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านเจ็ด',
      people: 0,
      aged60: 0,
      aged60Dependents: 0,
      fields: makeFields(0),
    },
    {
      key: '__UNASSIGNED__',
      label: 'ยังระบุหน่วยบริการไม่ได้',
      isUnassigned: true,
      people: 4,
      aged60: 0,
      aged60Dependents: 0,
      fields: makeFields(4, { unitCode: [0, 4], group60To64: [0, 0] }),
    },
  ],
  cautions: {
    under5: 5,
    aged5To9: 55,
    aged10To14: 40,
    diabetes: 60,
    hypertension: 12,
    dependents: 20,
    dependentsWithoutDisease: 14,
    phonesOnRecord: 120,
    repeatedIds: 3,
    repeatedIdsInSeveralVillages: 2,
    codeDiffersFromVillage: 7,
    withoutUnitCode: 204,
    withoutUnitCodeResolved: 200,
  },
  ...overrides,
});

export const makeVolunteer = (overrides: Partial<Volunteer> = {}): Volunteer => ({
  key: 'a'.repeat(32),
  name: 'นางดาว ตัวอย่าง',
  tambon: 'บ้านกลาง',
  unitKey: 'GA1',
  unitLabel: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
  villages: [{ villageNo: 5, villageName: 'บ้านตัวอย่าง', people: 72 }],
  people: 72,
  households: 21,
  aged60: 12,
  dependents: 2,
  livingAlone: 1,
  age: 63,
  ...overrides,
});

export const makeVolunteers = (
  records: Volunteer[],
  overrides: Partial<PersonalVolunteersResponse> = {},
): PersonalVolunteersResponse => ({
  records,
  total: records.length,
  page: 1,
  pages: records.length > 0 ? 1 : 0,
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
  villages: [
    { tambon: 'บ้านกลาง', villageNo: 1, villageName: 'บ้านตัวอย่าง', unitKey: 'GA1', count: 900 },
    { tambon: 'บ้านกลาง', villageNo: 2, villageName: 'บ้านสอง', unitKey: 'GA1', count: 600 },
    { tambon: 'บ้านกลาง', villageNo: 0, villageName: '', unitKey: 'GA1', count: 3 },
    { tambon: 'บ้านกลาง', villageNo: 9, villageName: 'บ้านเก้า', unitKey: '', count: 20 },
  ],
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

export const makePerson = (overrides: Partial<PersonalListItem> = {}): PersonalListItem => ({
  personalId: '900001',
  cidMasked: '1-2345-6789X-XX-X',
  hospcode: 'GA1',
  unitKey: 'GA1',
  unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง',
  unitFromVillage: false,
  prefix: 'นาง',
  firstName: 'ทดสอบ',
  lastName: 'สมมุติ',
  sex: 'หญิง',
  age: 63,
  tambon: 'บ้านกลาง',
  villageNo: 1,
  villageName: 'บ้านตัวอย่าง',
  elderlyGroup: 'กลุ่มติดสังคม',
  doctor1Name: 'นายอสม ตัวอย่าง',
  missingDoctors: [],
  detailSynced: true,
  isActive: true,
  ...overrides,
});

export const makePeople = (
  records: PersonalListItem[],
  overrides: Partial<PersonalListResponse> = {},
): PersonalListResponse => ({
  records,
  ageYear: 2569,
  total: records.length,
  page: 1,
  pages: records.length > 0 ? 1 : 0,
  pageSize: 50,
  ...overrides,
});
