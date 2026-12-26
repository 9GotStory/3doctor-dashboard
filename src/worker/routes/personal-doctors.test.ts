import {
  personalCompletenessResponseSchema,
  personalDoctorsResponseSchema,
  personalVolunteersResponseSchema,
  UNASSIGNED_HOSPCODE_FILTER,
  VOLUNTEER_LOAD_KEYS,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addPeople,
  get,
  list,
  OTHER_TAMBON,
  seedPlaces,
  TAMBON,
  type Person,
} from './personal-test-data';

const doctors = async () =>
  personalDoctorsResponseSchema.parse(await (await get('/api/personal/doctors')).json());
const completeness = async () =>
  personalCompletenessResponseSchema.parse(await (await get('/api/personal/completeness')).json());
const volunteers = async (filters: Record<string, string> = {}) => {
  const res = await get(`/api/personal/volunteers?${new URLSearchParams(filters).toString()}`);
  expect(res.status).toBe(200);
  return personalVolunteersResponseSchema.parse(await res.json());
};
const totalOf = async (filters: Record<string, string>) =>
  (await list({ detailState: 'synced', ...filters })).total;

const many = (prefix: string, count: number, person: Person) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}`, person]));

const DAO = 'นางดาว ตัวอย่าง';
const MEK = 'นายเมฆ ตัวอย่าง';

beforeEach(seedPlaces);

describe('GET /api/personal/doctors (ADR-0021)', () => {
  it('counts every combination of the three doctors, and what is missing per unit', async () => {
    const without = (...numbers: number[]): Person =>
      Object.fromEntries(numbers.map((n) => [`doctor${n}`, ' ']));
    await addPeople({
      ...many('all', 8, {}),
      ...many('no3-', 7, without(3)),
      ...many('no2-', 6, { ...without(2), moo: '02' }),
      ...many('no23-', 5, without(2, 3)),
      ...many('no1-', 4, without(1)),
      ...many('no13-', 3, without(1, 3)),
      ...many('no12-', 2, without(1, 2)),
      none: without(1, 2, 3),
      waiting: { ...without(1, 2, 3), pending: true },
    });
    const { people, combinations, units } = await doctors();

    expect(people).toBe(36);
    expect(combinations).toEqual([
      { doctor1: true, doctor2: true, doctor3: true, people: 8 },
      { doctor1: true, doctor2: true, doctor3: false, people: 7 },
      { doctor1: true, doctor2: false, doctor3: true, people: 6 },
      { doctor1: true, doctor2: false, doctor3: false, people: 5 },
      { doctor1: false, doctor2: true, doctor3: true, people: 4 },
      { doctor1: false, doctor2: true, doctor3: false, people: 3 },
      { doctor1: false, doctor2: false, doctor3: true, people: 2 },
      { doctor1: false, doctor2: false, doctor3: false, people: 1 },
    ]);
    expect(units.slice(0, 2)).toMatchObject([
      { key: 'GA0000588', people: 30, missingDoctor1: 10, missingDoctor2: 8, missingDoctor3: 16 },
      { key: 'GA0000589', people: 6, missingDoctor1: 0, missingDoctor2: 6, missingDoctor3: 0 },
    ]);
    for (const unit of units) {
      for (const n of [1, 2, 3] as const) {
        expect(await totalOf({ hospcode: unit.key, doctorGap: `missing_doctor${n}` })).toBe(
          unit[`missingDoctor${n}`],
        );
      }
    }
  });

  it('counts the people, units and villages of doctors 2 and 3 by name', async () => {
    await addPeople({
      a: { doctor2: 'นางสาวฟ้า ตัวอย่าง' },
      b: { doctor2: 'นางสาวฟ้า  ตัวอย่าง ', moo: '02' },
      c: { doctor2: 'นางสาวฟ้า ตัวอย่าง', moo: '02' },
      d: { doctor2: 'นายดิน ตัวอย่าง', moo: '09', hospcode: '' },
      e: { doctor2: '' },
    });
    const { doctor2, doctor3 } = await doctors();

    expect(doctor2).toEqual([
      {
        name: 'นางสาวฟ้า ตัวอย่าง',
        people: 3,
        units: [
          { key: 'GA0000588', label: 'หน่วยหนึ่ง' },
          { key: 'GA0000589', label: 'หน่วยสอง' },
        ],
        villages: 2,
      },
      expect.objectContaining({ name: 'นายดิน ตัวอย่าง', people: 1, villages: 1 }),
    ]);
    expect(doctor2[1]!.units[0]).toMatchObject({ isUnassigned: true });
    expect(doctor3).toHaveLength(1);
    expect(doctor3[0]).toMatchObject({ people: 5, villages: 3 });
  });

  it('describes the load of the volunteers', async () => {
    await addPeople({
      ...many('dao', 3, { doctor1: DAO, address: '1' }),
      mek1: { doctor1: MEK },
      mek2: { doctor1: MEK },
      fon: { doctor1: 'นางฝน ตัวอย่าง', address: '' },
      nobody: { doctor1: '' },
    });
    const { volunteers: stats } = await doctors();

    expect(stats).toMatchObject({
      total: 3,
      people: [
        { count: 1, volunteers: 1 },
        { count: 2, volunteers: 1 },
        { count: 3, volunteers: 1 },
      ],
      households: [
        { count: 0, volunteers: 1 },
        { count: 1, volunteers: 1 },
        { count: 2, volunteers: 1 },
      ],
      medianPeople: 2,
      medianHouseholds: 1,
      unknownAge: 3,
    });
  });

  it('counts the volunteers of every load as the list does', async () => {
    await addPeople({
      ...many('dao', 30, { doctor1: DAO, address: '1' }),
      mek1: { doctor1: MEK, group: 'กลุ่มติดเตียง' },
      mek2: { doctor1: MEK, group: 'กลุ่มติดบ้าน' },
      fon: { doctor1: 'นางฝน ตัวอย่าง', group: 'กลุ่มติดบ้าน' },
    });
    const { withLoad } = (await doctors()).volunteers;
    expect(withLoad).toEqual({ people30: 1, households15: 0, dependents1: 2, dependents2: 1 });
    for (const load of VOLUNTEER_LOAD_KEYS) {
      expect((await volunteers({ load })).total).toBe(withLoad[load]);
    }
  });

  it('takes the mean of the two in the middle as the median', async () => {
    await addPeople({ ...many('dao', 4, { doctor1: DAO }), mek: { doctor1: MEK } });
    expect((await doctors()).volunteers.medianPeople).toBe(2.5);
  });

  it('answers for a registry without volunteers', async () => {
    const { volunteers: stats, doctor2 } = await doctors();
    expect(stats).toMatchObject({ total: 0, people: [], medianPeople: null, peopleOfAged60: 0 });
    expect(doctor2).toEqual([]);
  });

  it('knows the age of a volunteer only when the registry leaves no doubt', async () => {
    const [prefix, last] = ['นาง', 'ตัวอย่าง'];
    await addPeople({
      // One person of that name, and a namesake in another tambon
      dao: { name: [prefix, 'ดาว', last], born: '2499', doctor1: 'นางหนึ่ง ก' },
      daoElsewhere: { name: [prefix, 'ดาว', last], born: '2530', tambon: OTHER_TAMBON },
      ...many('ofDao', 5, { doctor1: `${prefix}ดาว  ${last}` }),
      // Two people of different ages
      jan1: { name: [prefix, 'จันทร์', last], born: '2499' },
      jan2: { name: [prefix, 'จันทร์', last], born: '2530' },
      ofJan: { doctor1: 'นางจันทร์ ตัวอย่าง' },
      // The same person listed twice
      rung1: { name: [prefix, 'รุ้ง', last], born: '2505' },
      rung2: { name: [prefix, 'รุ้ง', last], born: '2505', moo: '02' },
      ofRung: { doctor1: 'นางรุ้ง ตัวอย่าง', moo: '02' },
      // No longer in the registry
      gone: { name: [prefix, 'ฟ้า', last], born: '2499', active: 0 },
      ofGone: { doctor1: 'นางฟ้า ตัวอย่าง' },
    });
    const ages = Object.fromEntries((await volunteers()).records.map((v) => [v.name, v.age]));
    expect(ages).toMatchObject({
      'นางดาว ตัวอย่าง': 70,
      'นางจันทร์ ตัวอย่าง': null,
      'นางรุ้ง ตัวอย่าง': 64,
      'นางฟ้า ตัวอย่าง': null,
    });

    const { volunteers: stats } = await doctors();
    expect(stats.ageBands).toEqual([
      { from: 0, volunteers: 0 },
      { from: 40, volunteers: 0 },
      { from: 50, volunteers: 0 },
      { from: 60, volunteers: 1 },
      { from: 70, volunteers: 1 },
    ]);
    expect(stats.unknownAge).toBe(stats.total - 2);
    expect(stats.peopleOfAged60).toBe(6);
    expect(stats.units.find((u) => u.key === 'GA0000588')).toMatchObject({ aged60: 1, aged70: 1 });
    expect(stats.units.find((u) => u.key === 'GA0000589')).toMatchObject({
      volunteers: 1,
      knownAge: 1,
      aged60: 1,
      aged70: 0,
    });
    expect(stats.units.reduce((sum, u) => sum + u.volunteers, 0)).toBe(stats.total);
  });
});

describe('GET /api/personal/volunteers (ADR-0021)', () => {
  beforeEach(() =>
    addPeople({
      // One volunteer in two villages of two units
      dao1: { doctor1: DAO, moo: '02', address: '1', born: '2480', group: 'กลุ่มติดเตียง' },
      dao2: { doctor1: DAO, moo: '02', address: '1', born: '2520' },
      dao3: { doctor1: `${DAO} `, moo: '01', address: '5', born: '2500', group: 'กลุ่มติดบ้าน' },
      // The same name in another tambon is another volunteer
      other: { doctor1: DAO, tambon: OTHER_TAMBON, moo: '01', group: 'กลุ่มติดบ้าน' },
      mek: { doctor1: MEK, moo: '09', hospcode: '' },
      waiting: { doctor1: MEK, moo: '01', pending: true },
    }),
  );

  it('describes each volunteer by name within a tambon', async () => {
    const { records, total } = await volunteers();

    expect(total).toBe(3);
    expect(records[0]).toEqual({
      key: expect.stringMatching(/^[0-9a-f]{32}$/) as string,
      name: DAO,
      tambon: TAMBON,
      unitKey: 'GA0000589',
      unitLabel: 'หน่วยสอง',
      villages: [
        { villageNo: 2, villageName: 'บ้านสอง', people: 2 },
        { villageNo: 1, villageName: 'บ้านหนึ่ง', people: 1 },
      ],
      people: 3,
      households: 2,
      aged60: 2,
      dependents: 2,
      livingAlone: 1,
      age: null,
    });
    expect(records.slice(1).map((v) => [v.name, v.tambon, v.unitKey])).toEqual([
      [DAO, OTHER_TAMBON, '00590'],
      [MEK, TAMBON, ''],
    ]);
  });

  it('gives a key that opens the list of their people', async () => {
    const { records } = await volunteers();
    for (const { key, people, dependents, aged60, livingAlone } of records) {
      expect(await totalOf({ volunteer: key, ageBand: '60-up' })).toBe(aged60);
      expect(await totalOf({ volunteer: key, livingAlone: '1' })).toBe(livingAlone);
      expect(await totalOf({ volunteer: key })).toBe(people);
      expect(await totalOf({ volunteer: key, elderlyGroup: 'homebound_or_bedridden' })).toBe(
        dependents,
      );
    }
    expect(new Set(records.map((v) => v.key)).size).toBe(3);
    expect(await totalOf({ volunteer: 'f'.repeat(32) })).toBe(0);
  });

  it('prefers a unit to no unit when as many people belong to each', async () => {
    await addPeople({
      known: { doctor1: 'นายลม ตัวอย่าง' },
      unknown: { doctor1: 'นายลม ตัวอย่าง', moo: '09', hospcode: '' },
    });
    const { records } = await volunteers({ hospcode: 'GA0000588' });
    expect(records.map((v) => v.name)).toEqual(['นายลม ตัวอย่าง']);
  });

  it('filters by unit and by load', async () => {
    const found = async (filters: Record<string, string>) => (await volunteers(filters)).total;

    expect(await found({ hospcode: 'GA0000589' })).toBe(1);
    // The village of one of her people, but not her unit
    expect(await found({ hospcode: 'GA0000588' })).toBe(0);
    expect(await found({ hospcode: UNASSIGNED_HOSPCODE_FILTER })).toBe(1);
    expect(await found({ hospcode: 'GA9999999' })).toBe(0);
    expect(await found({ load: 'dependents1' })).toBe(2);
    expect(await found({ load: 'dependents2' })).toBe(1);
    expect(await found({ load: 'people30' })).toBe(0);
    expect(await found({ load: 'dependents1', hospcode: '00590' })).toBe(1);
  });

  it('counts from 30 people and from 15 households', async () => {
    await addPeople({
      ...many('thirty', 30, { doctor1: 'ก ก', address: '900' }),
      ...many('twentynine', 29, { doctor1: 'ข ข', address: '901' }),
      ...Object.fromEntries(
        Array.from({ length: 15 }, (_, i) => [
          `fifteen${i}`,
          { doctor1: 'ค ค', address: `91${i}` },
        ]),
      ),
    });

    expect((await volunteers({ load: 'people30' })).records.map((v) => v.name)).toEqual(['ก ก']);
    expect((await volunteers({ load: 'households15' })).records.map((v) => v.name)).toEqual([
      'ค ค',
    ]);
  });

  it('gives fifty at a time', async () => {
    await addPeople(
      Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`v${i}`, { doctor1: `อสม ${i}` }])),
    );
    const first = await volunteers();
    const second = await volunteers({ page: '2' });

    expect([first.total, first.pages, first.records.length]).toEqual([63, 2, 50]);
    expect([second.page, second.records.length]).toEqual([2, 13]);
  });

  it.each(['?load=30', '?load=%20', '?page=0'])('refuses %s', async (query) => {
    expect((await get(`/api/personal/volunteers${query}`)).status).toBe(400);
  });
});

describe('GET /api/personal/completeness (ADR-0021)', () => {
  beforeEach(() =>
    addPeople({
      full: {
        address: '1',
        born: '2505',
        group: 'กลุ่มติดสังคม',
        osk: 'เป็นสมาชิก',
        diseases: ['โรคเบาหวาน', 'โรคความดันโลหิตสูง'],
      },
      bare: {
        address: '2',
        moo: '02',
        hospcode: '',
        born: '2505',
        telephone: '',
        doctor1: '',
        doctor2: '',
        doctor3: '',
      },
      old: { address: '2', moo: '02', born: '2480', group: 'กลุ่มติดบ้าน', diseases: ['โรคเบาหวาน'] },
      young: { address: '', cidHmac: 'twice', diseases: [] },
      youngToo: { address: '', moo: '09', hospcode: '', cidHmac: 'twice' },
      twin1: { address: '', cidHmac: 'same-village' },
      twin2: { address: '', cidHmac: 'same-village' },
      noId1: { address: '', cidHmac: '' },
      noId2: { address: '', cidHmac: '' },
      gone: { address: '', cidHmac: 'hmac-full', active: 0, diseases: ['โรคเบาหวาน'] },
    }),
  );

  it('counts what is recorded, each field on its own base', async () => {
    const { people, district } = await completeness();

    expect(people).toBe(9);
    expect(district).toEqual({
      unitCode: { recorded: 7, base: 9 },
      doctor1: { recorded: 8, base: 9 },
      doctor2: { recorded: 8, base: 9 },
      doctor3: { recorded: 8, base: 9 },
      group60To64: { recorded: 1, base: 2 },
      group65Up: { recorded: 1, base: 1 },
      homesWithOsk: { recorded: 1, base: 2 },
      phone: { recorded: 8, base: 9 },
      disease: { recorded: 2, base: 9 },
    });
  });

  it('adds up to the district, and to the lists that exist for a field', async () => {
    const { district, units } = await completeness();

    for (const field of Object.keys(district) as (keyof typeof district)[]) {
      for (const part of ['recorded', 'base'] as const) {
        expect(
          units.reduce((sum, u) => sum + u.fields[field][part], 0),
          `${field} ${part}`,
        ).toBe(district[field][part]);
      }
    }
    for (const { key, fields } of units) {
      const missing = (field: keyof typeof fields) => fields[field].base - fields[field].recorded;
      const place = { hospcode: key };
      expect(await totalOf({ ...place, noHospcode: '1' })).toBe(missing('unitCode'));
      expect(await totalOf({ ...place, noPhone: '1' })).toBe(missing('phone'));
      expect(
        await totalOf({ ...place, elderlyGroup: 'aged60_without_group', ageBand: '60-64' }),
      ).toBe(missing('group60To64'));
    }
  });

  it('counts what a reader has to know', async () => {
    await addPeople({
      // Without a หมู่ nobody can tell whether the villages differ
      half1: { address: '', cidHmac: 'half' },
      half2: { address: '', moo: '', cidHmac: 'half' },
      moved: { address: '', hospcode: 'GA0000588', moo: '02' },
      // Their unit has no 9-digit code to compare with, but the code is that of another unit
      movedToo: { address: '', hospcode: 'GA0000588', tambon: OTHER_TAMBON },
      unclear: { address: '', hospcode: 'GA0000999', tambon: OTHER_TAMBON },
      // Has something in the phone field that nobody can call
      child: { address: '', born: '2566', telephone: '1234' },
      sibling: { address: '', born: '2561', group: 'กลุ่มติดเตียง' },
    });
    const { cautions, district, units } = await completeness();

    expect(cautions).toEqual({
      under5: 1,
      aged5To9: 1,
      aged10To14: 0,
      diabetes: 2,
      hypertension: 1,
      dependents: 2,
      dependentsWithoutDisease: 1,
      phonesOnRecord: 15,
      repeatedIds: 3,
      repeatedIdsInSeveralVillages: 1,
      // `old`, `moved` and `movedToo`
      codeDiffersFromVillage: 3,
      withoutUnitCode: 2,
      withoutUnitCodeResolved: 1,
    });
    expect(await totalOf({ disease: 'โรคเบาหวาน' })).toBe(cautions.diabetes);
    expect(district.phone.recorded).toBe(14);
    // `full`, `bare` and `old`, but not the child with a dependency group
    expect(units.reduce((sum, u) => sum + u.aged60, 0)).toBe(3);
    expect(units.reduce((sum, u) => sum + u.aged60Dependents, 0)).toBe(1);
  });
});

it('returns no citizen name and no national ID from any of the figures', async () => {
  await addPeople({
    secret: { name: ['นาง', 'ลับเฉพาะ', 'ห้ามแสดง'], cidHmac: 'hmac-x' },
    secretToo: { name: ['นาย', 'ลับเฉพาะ', 'ห้ามแสดง'], cidHmac: 'hmac-x' },
  });
  for (const path of ['vulnerable', 'population', 'doctors', 'volunteers', 'completeness']) {
    const text = await (await get(`/api/personal/${path}`)).text();
    expect(text, path).not.toMatch(/ลับเฉพาะ|ห้ามแสดง|0812345678|hmac-x|1-1111|cid/i);
  }
});
