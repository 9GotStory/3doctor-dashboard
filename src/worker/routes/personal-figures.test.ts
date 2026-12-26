import {
  personalPopulationResponseSchema,
  personalSummaryResponseSchema,
  personalVulnerableResponseSchema,
  UNASSIGNED_HOSPCODE_FILTER,
  type RegistryGroupCounts,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { addPeople, get, list, OTHER_TAMBON, seedPlaces, TAMBON } from './personal-test-data';

const HOME = 'กลุ่มติดบ้าน';
const BED = 'กลุ่มติดเตียง';
const SOCIAL = 'กลุ่มติดสังคม';
const MEMBER = 'เป็นสมาชิก';

const vulnerable = async () =>
  personalVulnerableResponseSchema.parse(await (await get('/api/personal/vulnerable')).json());
const population = async () =>
  personalPopulationResponseSchema.parse(await (await get('/api/personal/population')).json());

const totalOf = async (filters: Record<string, string>) =>
  (await list({ detailState: 'synced', ...filters })).total;

beforeEach(seedPlaces);

describe('GET /api/personal/vulnerable (ADR-0021)', () => {
  /** Unit one: houses 1 to 4 of หมู่ 1. Unit two: house 1 of หมู่ 2. The rest have no unit or no house. */
  beforeEach(() =>
    addPeople({
      // House 1: every kind of member
      bed: {
        address: '1',
        born: '2480',
        group: BED,
        doctor2: '',
        telephone: '',
        diseases: ['โรคเบาหวาน'],
      },
      wife: { address: '1', born: '2485', group: HOME },
      son: { address: '1', born: '2520', osk: MEMBER },
      child: { address: '1', born: '2560' },
      // House 2: alone, and House 3: two older people
      alone: { address: '2', born: '2480', group: HOME, doctor1: '' },
      old1: { address: '3', born: '2500', group: SOCIAL },
      old2: { address: '3', born: '2489', group: BED, telephone: '123' },
      // House 4: a grandparent with a child
      grandma: { address: '4', born: '2495', group: SOCIAL },
      grandchild: { address: '4', born: '2560' },
      // Unit two
      aloneToo: { address: '1', moo: '02', hospcode: '', born: '2485', group: SOCIAL },
      // Nobody knows where these live
      blank: { address: '', born: '2480', group: HOME },
      dummy: { address: '999', moo: '02', born: '2480', group: BED },
      nowhere: { address: '7', moo: '09', hospcode: '', born: '2480', group: BED },
      // Not counted: details never fetched, or gone from the registry
      waiting: { address: '', moo: '', hospcode: '', born: '', pending: true },
      gone: { address: '2', active: 0, born: '2480', group: BED },
    }),
  );

  it('counts homebound and bedridden people and what they have', async () => {
    const { ageYear, district } = await vulnerable();

    expect(ageYear).toBe(2569);
    expect(district).toEqual({
      people: 13,
      aged60: 10,
      aged80: 8,
      aged80Alone: 3,
      homebound: 3,
      bedridden: 4,
      aged60Dependents: 7,
      oskMembers: 1,
      missingDoctor1: 1,
      missingDoctor2: 1,
      missingDoctor3: 0,
      dependentsWithDoctor1: 6,
      dependentsWithoutThreeDoctors: 2,
      dependentsAlone: 2,
      dependentsWithOthers: 3,
      dependentsWithDisease: 1,
      dependentsWithPhone: 5,
      dependentsInHomesWithoutOsk: 3,
      homes: 6,
      homesWithOsk: 1,
      dependentHomes: 4,
      dependentHomesWithoutOsk: 3,
      dependentHomesWithoutAdult: 3,
      dependentHomesWithSeveral: 1,
    } satisfies RegistryGroupCounts);
  });

  it('counts only older people in the share of older people', async () => {
    await addPeople({ young: { address: '1', born: '2540', group: HOME } });
    const { district } = await vulnerable();
    expect([district.homebound + district.bedridden, district.aged60Dependents]).toEqual([8, 7]);
  });

  it('gives the headline of the page the same numbers', async () => {
    const res = await get('/api/personal/summary');
    const { headline } = personalSummaryResponseSchema.parse(await res.json());
    const { district } = await vulnerable();

    expect(headline).toEqual({
      // หมู่ 9 is no village of the district
      villages: 2,
      withThreeDoctors: await totalOf({}).then(
        async (all) => all - (await totalOf({ doctorGap: 'missing_any' })),
      ),
      dependents: district.homebound + district.bedridden,
      dependentsWithoutThreeDoctors: district.dependentsWithoutThreeDoctors,
    });
    expect(headline.withThreeDoctors).toBe(11);
  });

  it('says who older people live with', async () => {
    const { aged60Living, aged60HomesWithChildrenOnly } = await vulnerable();

    expect(aged60Living).toEqual({ alone: 3, onlyAged60: 2, withOthers: 3, unknown: 2 });
    expect(aged60HomesWithChildrenOnly).toBe(1);
  });

  it('adds up to the district by unit, by tambon and by village', async () => {
    const { district, units, tambons, villages } = await vulnerable();

    for (const rows of [units, tambons, villages]) {
      for (const key of Object.keys(district) as (keyof RegistryGroupCounts)[]) {
        expect(
          rows.reduce((sum, row) => sum + row[key], 0),
          key,
        ).toBe(district[key]);
      }
    }
    expect(units.map((u) => [u.key, u.people])).toEqual([
      ['GA0000588', 10],
      ['GA0000589', 2],
      ['00590', 0],
      ['GA0000592', 0],
      [UNASSIGNED_HOSPCODE_FILTER, 1],
    ]);
  });

  it('keeps villages where nobody is registered, and never shows the district office', async () => {
    const { units, villages } = await vulnerable();

    expect(
      villages.map((v) => [v.tambon, v.villageNo, v.villageName, v.unitKey, v.people]),
    ).toEqual([
      [TAMBON, 1, 'บ้านหนึ่ง', 'GA0000588', 10],
      [TAMBON, 2, 'บ้านสอง', 'GA0000589', 2],
      [TAMBON, 3, 'บ้านสาม', '', 0],
      [TAMBON, 4, 'บ้านสี่', '', 0],
      [TAMBON, 9, '', '', 1],
      [OTHER_TAMBON, 1, 'บ้านห้า', '00590', 0],
      [OTHER_TAMBON, 2, 'บ้านหก', '', 0],
    ]);
    expect(units.some((u) => u.label.includes('สำนักงาน'))).toBe(false);
  });

  it('counts units with hardly any อสค. on record, and only units that have homes', async () => {
    expect((await vulnerable()).unitsWithFewOsk).toBe(1);
  });

  it('gives the same numbers as the lists it links to', async () => {
    const { district, units, villages, tambons, aged60Living } = await vulnerable();
    const DEPENDENT = { elderlyGroup: 'homebound_or_bedridden' };

    const expectLists = async (place: Record<string, string>, row: RegistryGroupCounts) => {
      const dependents = row.homebound + row.bedridden;
      expect({
        people: await totalOf(place),
        aged60: await totalOf({ ...place, ageBand: '60-up' }),
        aged80: await totalOf({ ...place, ageBand: '80-up' }),
        aged80Alone: await totalOf({ ...place, ageBand: '80-up', livingAlone: '1' }),
        homebound: await totalOf({ ...place, elderlyGroup: HOME }),
        bedridden: await totalOf({ ...place, elderlyGroup: BED }),
        dependents: await totalOf({ ...place, ...DEPENDENT }),
        oskMembers: await totalOf({ ...place, oskStatus: MEMBER }),
        missingDoctor1: await totalOf({ ...place, doctorGap: 'missing_doctor1' }),
        missingDoctor2: await totalOf({ ...place, doctorGap: 'missing_doctor2' }),
        missingDoctor3: await totalOf({ ...place, doctorGap: 'missing_doctor3' }),
        noDoctor1: await totalOf({ ...place, ...DEPENDENT, doctorGap: 'missing_doctor1' }),
        withoutThree: await totalOf({ ...place, ...DEPENDENT, doctorGap: 'missing_any' }),
        alone: await totalOf({ ...place, ...DEPENDENT, livingAlone: '1' }),
        noPhone: await totalOf({ ...place, ...DEPENDENT, noPhone: '1' }),
        withoutOsk: await totalOf({ ...place, ...DEPENDENT, homeWithoutOsk: '1' }),
      }).toEqual({
        people: row.people,
        aged60: row.aged60,
        aged80: row.aged80,
        aged80Alone: row.aged80Alone,
        homebound: row.homebound,
        bedridden: row.bedridden,
        dependents,
        oskMembers: row.oskMembers,
        missingDoctor1: row.missingDoctor1,
        missingDoctor2: row.missingDoctor2,
        missingDoctor3: row.missingDoctor3,
        noDoctor1: dependents - row.dependentsWithDoctor1,
        withoutThree: row.dependentsWithoutThreeDoctors,
        alone: row.dependentsAlone,
        noPhone: dependents - row.dependentsWithPhone,
        withoutOsk: row.dependentsInHomesWithoutOsk,
      });
    };

    await expectLists({}, district);
    for (const unit of units) await expectLists({ hospcode: unit.key }, unit);
    await expectLists({ village: `${TAMBON}|2` }, villages[1]!);
    await expectLists({ tambon: TAMBON }, tambons[0]!);
    expect(await totalOf({ ageBand: '60-up', livingAlone: '1' })).toBe(aged60Living.alone);
  });

  it('returns no name, house number or phone number', async () => {
    const text = await (await get('/api/personal/vulnerable')).text();
    expect(text).not.toMatch(/ทดสอบ|สมมุติ|ตัวอย่าง |อสม ตัวอย่าง|0812345678|1-1111/);
  });
});

it('counts a home only with somebody whose details are fetched', async () => {
  await addPeople({
    waitingAlone: { address: '1', group: BED, pending: true },
    counted: { address: '2' },
    waitingHousemate: { address: '2', group: BED, born: '2480', osk: MEMBER, pending: true },
  });
  const { district } = await vulnerable();

  expect(district).toMatchObject({
    people: 1,
    homebound: 0,
    bedridden: 0,
    homes: 1,
    homesWithOsk: 1,
    dependentHomes: 0,
  });
});

it('gives a home to one unit, whichever of its members comes first', async () => {
  // หมู่ 9 has no unit, so each neighbour has the unit of their own code
  await addPeople({
    a: { moo: '09', address: '1', hospcode: '' },
    b: { moo: '09', address: '1', hospcode: 'GA0000589' },
    c: { moo: '09', address: '1', hospcode: 'GA0000588' },
  });
  const { units } = await vulnerable();
  expect(units.filter((u) => u.homes > 0).map((u) => u.key)).toEqual(['GA0000588']);
});

it('has a row of zeros for the older people of a unit that has none', async () => {
  await addPeople({ adult: { address: '1' }, child: { address: '1', born: '2560' } });
  const { units } = await vulnerable();
  expect(units[0]).toMatchObject({
    key: 'GA0000588',
    people: 2,
    aged60: 0,
    aged80Alone: 0,
    homes: 1,
    dependentHomes: 0,
  });
});

it('answers with zeros for an empty registry', async () => {
  const { district, units, aged60HomesWithChildrenOnly } = await vulnerable();
  expect(Object.values(district).every((n) => n === 0)).toBe(true);
  expect(units.map((u) => u.people)).toEqual([0, 0, 0, 0]);
  expect(aged60HomesWithChildrenOnly).toBe(0);
  expect((await population()).people).toBe(0);
});

it('keeps a housemate with a missing birth year out of the claims about ages', async () => {
  await addPeople({
    bed: { address: '1', born: '2480', group: BED },
    unknown: { address: '1', born: '' },
    child: { address: '1', born: '2560' },
  });
  const { district, aged60Living, aged60HomesWithChildrenOnly } = await vulnerable();

  expect(district.dependentHomesWithoutAdult).toBe(0);
  expect(aged60Living).toMatchObject({ onlyAged60: 0, withOthers: 1 });
  expect(aged60HomesWithChildrenOnly).toBe(0);
});

it('counts people who wait for a refresh as housemates, but not as people', async () => {
  await addPeople({
    old: { address: '1', born: '2480' },
    waiting: { address: '1', born: '2520', pending: true },
  });
  const { district } = await vulnerable();

  expect(district).toMatchObject({ people: 1, aged80: 1, aged80Alone: 0, homes: 1 });
});

describe('GET /api/personal/population (ADR-0021)', () => {
  beforeEach(() =>
    addPeople({
      baby: { born: '2569', sex: 'หญิง' },
      boy: { born: '2555' },
      adult: { born: '2554', sex: 'หญิง' },
      almost: { born: '2510', group: BED },
      fifties: { born: '2515', group: SOCIAL },
      sixty: { born: '2509' },
      sixtyToo: { born: '2509', group: SOCIAL },
      seventyFour: { born: '2495', group: HOME, moo: '02' },
      seventyFive: { born: '2494', sex: '', moo: '02' },
      ninety: { born: '2479', group: BED, moo: '02', address: '' },
      hundred: { born: '2465', moo: '09', hospcode: '', address: '0' },
      noYear: { born: '', address: '5', moo: '' },
      later: { born: '2570' },
      waiting: { born: '2480', pending: true },
    }),
  );

  it('counts people by five-year band and sex', async () => {
    const { ageBands, people, unknownAge } = await population();

    expect(people).toBe(13);
    expect(unknownAge).toBe(2);
    expect(ageBands).toHaveLength(19);
    expect(ageBands.filter((b) => b.male + b.female + b.unstated > 0)).toEqual([
      { from: 0, male: 0, female: 1, unstated: 0 },
      { from: 10, male: 1, female: 0, unstated: 0 },
      { from: 15, male: 0, female: 1, unstated: 0 },
      { from: 50, male: 1, female: 0, unstated: 0 },
      { from: 55, male: 1, female: 0, unstated: 0 },
      { from: 60, male: 2, female: 0, unstated: 0 },
      { from: 70, male: 1, female: 0, unstated: 0 },
      { from: 75, male: 0, female: 0, unstated: 1 },
      { from: 90, male: 2, female: 0, unstated: 0 },
    ]);
  });

  it('splits every unit by age, also one without children or older people', async () => {
    const { units, people } = await population();

    expect(units).toEqual([
      expect.objectContaining({
        key: 'GA0000588',
        people: 9,
        under15: 2,
        aged15To59: 3,
        aged60: 2,
        unknownAge: 2,
      }),
      expect.objectContaining({ key: 'GA0000589', people: 3, under15: 0, aged60: 3 }),
      expect.objectContaining({ key: '00590', people: 0 }),
      expect.objectContaining({ key: 'GA0000592', people: 0 }),
      expect.objectContaining({ isUnassigned: true, people: 1, aged60: 1 }),
    ]);
    expect(units.reduce((sum, u) => sum + u.people, 0)).toBe(people);
    for (const { key, aged60 } of units) {
      expect(await totalOf({ hospcode: key, ageBand: '60-up' })).toBe(aged60);
    }
    expect(units[0]!.under15).toBe(await totalOf({ hospcode: 'GA0000588', ageBand: '0-14' }));
    expect(units[0]!.aged15To59).toBe(await totalOf({ hospcode: 'GA0000588', ageBand: '15-59' }));
  });

  it('shows at which age people have a dependency group', async () => {
    const { dependencyByAge, dependencyByBand, under60WithGroup } = await population();

    expect(dependencyByAge.map((y) => y.age)).toEqual(Array.from({ length: 15 }, (_, i) => 60 + i));
    expect(dependencyByAge[0]).toEqual({ age: 60, withGroup: 1, withoutGroup: 1 });
    expect(dependencyByAge[14]).toEqual({ age: 74, withGroup: 1, withoutGroup: 0 });
    expect(dependencyByBand).toEqual([
      { from: 60, social: 1, homebound: 0, bedridden: 0, none: 1 },
      { from: 65, social: 0, homebound: 0, bedridden: 0, none: 0 },
      { from: 70, social: 0, homebound: 1, bedridden: 0, none: 0 },
      { from: 75, social: 0, homebound: 0, bedridden: 0, none: 1 },
      { from: 80, social: 0, homebound: 0, bedridden: 0, none: 0 },
      { from: 85, social: 0, homebound: 0, bedridden: 0, none: 0 },
      { from: 90, social: 0, homebound: 0, bedridden: 1, none: 1 },
    ]);
    expect(under60WithGroup).toEqual({ people: 2, dependents: 1 });
    expect(dependencyByBand.reduce((sum, b) => sum + b.none, 0)).toBe(
      await totalOf({ elderlyGroup: 'aged60_without_group' }),
    );
  });

  it('counts the people who are in no household', async () => {
    await addPeople({ dummyWithoutVillage: { address: '999', moo: '' } });
    expect((await population()).withoutHousehold).toEqual({
      blankHouseNumber: 1,
      placeholderHouseNumber: 2,
      noVillage: 1,
    });
  });
});
