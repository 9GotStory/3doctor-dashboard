import { describe, expect, it } from 'vitest';
import {
  countDoctorGaps,
  describeDoctors,
  describeFewPeople,
  describeLoads,
  describeStaff,
  describeVolunteerAges,
  getAgeColumns,
  getGapRows,
  getHouseholdHistogram,
  getPeopleHistogram,
  getStaffRows,
  getUnitVolunteerAges,
} from './doctors';
import {
  makeCombinations,
  makeDoctors,
  makeUnitDoctors,
  makeUnitVolunteers,
} from './test-fixtures';

const withVolunteers = (overrides: Partial<ReturnType<typeof makeDoctors>['volunteers']>) => {
  const data = makeDoctors();
  return { ...data, volunteers: { ...data.volunteers, ...overrides } };
};

describe('who has three doctors', () => {
  it('splits everybody by the doctors they lack', () => {
    const data = makeDoctors();
    const gaps = countDoctorGaps(data);
    expect(gaps).toEqual({ complete: 598, only2: 150, only3: 48, both2And3: 200, noDoctor1: 4 });
    expect(Object.values(gaps).reduce((a, b) => a + b)).toBe(data.people);
    expect(
      countDoctorGaps(makeDoctors({ combinations: makeCombinations({ '010': 2, '000': 3 }) })),
    ).toMatchObject({ noDoctor1: 5, only2: 0, both2And3: 0 });
  });

  it('says in how many units most of the gap is', () => {
    expect(describeDoctors(makeDoctors())).toBe(
      'ประชากรในทะเบียน 598 คน หรือร้อยละ 59.8 มีหมอครบ 3 คน ผู้ที่ยังไม่มีหมอคนที่ 1 มี 4 คน ผู้ที่ยังไม่มีหมอคนที่ 2 มี 350 คน และผู้ที่ยังไม่มีหมอคนที่ 3 มี 248 คน ช่องว่างนี้กระจุกอยู่ในบางหน่วยบริการ กล่าวคือ ผู้ที่ยังไม่มีหมอคนที่ 2 ร้อยละ 91.4 อยู่ในหน่วยบริการ 2 แห่ง และผู้ที่ยังไม่มีหมอคนที่ 3 ร้อยละ 96.8 อยู่ใน รพ.สอง เพียงแห่งเดียว จึงควรแก้ไขการบันทึกในระบบ 3 หมอของหน่วยบริการนั้นทั้งหน่วย มากกว่าตามแก้ทีละคน',
    );
  });

  it('gives no such advice when the gap is spread over the units', () => {
    const units = [1, 2, 3, 4, 5].map((n) =>
      makeUnitDoctors({ key: `GA${n}`, missingDoctor2: 20 }),
    );
    const text = describeDoctors(
      makeDoctors({ people: 500, units, combinations: makeCombinations({ 111: 400, 101: 100 }) }),
    );
    expect(text).toBe('ประชากรในทะเบียน 400 คน หรือร้อยละ 80.0 มีหมอครบ 3 คน ผู้ที่ยังไม่มีหมอคนที่ 2 มี 100 คน');
  });

  it('gives no such advice when a unit has most of the gap only because it is large', () => {
    const units = [900, 50, 50].map((people, i) =>
      makeUnitDoctors({ key: `GA${i}`, people, missingDoctor2: people / 10 }),
    );
    const combinations = makeCombinations({ 111: 900, 101: 100 });
    expect(describeDoctors(makeDoctors({ units, combinations }))).not.toContain('กระจุก');
  });

  it('does not put people without a unit into the units', () => {
    const units = [
      ...[1, 2, 3].map((n) => makeUnitDoctors({ key: `GA${n}`, missingDoctor2: n === 1 ? 10 : 0 })),
      makeUnitDoctors({ key: '', isUnassigned: true, people: 40, missingDoctor2: 40 }),
    ];
    const data = makeDoctors({
      people: 340,
      units,
      combinations: makeCombinations({ 111: 290, 101: 50 }),
    });
    expect(describeDoctors(data)).not.toContain('กระจุก');
  });

  it('reads well when everybody or nobody has three doctors', () => {
    const all = (people: number) =>
      describeDoctors(makeDoctors({ people, combinations: makeCombinations({ 111: people }) }));
    expect(all(20)).toBe('ประชากรในทะเบียน 20 คนมีหมอครบ 3 คนทุกคน');
    expect(all(1)).toBe('ประชากรในทะเบียน 1 คนมีหมอครบ 3 คน');
    expect(
      describeDoctors(
        makeDoctors({
          people: 5,
          combinations: makeCombinations({ 110: 5 }),
          units: [makeUnitDoctors({ people: 5, missingDoctor3: 5 })],
        }),
      ),
    ).toBe('ประชากรในทะเบียนทั้ง 5 คนยังมีหมอไม่ครบ 3 คน ผู้ที่ยังไม่มีหมอคนที่ 3 มี 5 คน');
  });

  it('puts the units with the largest gaps first, and small ones and people without a unit last', () => {
    const rows = getGapRows(makeDoctors());
    expect(rows.map((row) => row.name)).toEqual([
      'รพ.สอง',
      'รพ.สต.บ้านหนึ่ง',
      'รพ.สต.บ้านสอง',
      'รพ.สต.บ้านห้า',
      'รพ.สต.บ้านหก',
      'สสช.บ้านสี่',
      'ยังระบุหน่วยบริการไม่ได้',
    ]);
    expect(rows[0]!.cells[2]).toMatchObject({
      missing: 240,
      percent: 80,
      filters: { hospcode: 'GA3', doctorGap: 'missing_doctor3', detailState: 'synced' },
    });
    expect(rows[5]!.cells[2]).toMatchObject({ missing: 4, percent: null });
  });
});

describe('the load of volunteers', () => {
  it('puts everybody into bins of equal width, with an open last one', () => {
    const { volunteers } = makeDoctors();
    const people = getPeopleHistogram(volunteers);
    expect(people.map((bin) => bin.name)).toEqual(
      '1–4 5–9 10–14 15–19 20–24 25–29 30–34 35–39 40–44 45–49 50+'.split(' '),
    );
    expect(people.map((bin) => bin.count)).toEqual([5, 0, 0, 0, 25, 2, 6, 0, 0, 0, 2]);
    expect(people.filter((bin) => bin.isMarked).map((bin) => bin.name)).toEqual(
      '30–34 35–39 40–44 45–49 50+'.split(' '),
    );
    expect(people.at(-1)!.longName).toBe('50 คนขึ้นไป');

    const households = getHouseholdHistogram(volunteers);
    expect(households.map((bin) => [bin.name, bin.count])).toEqual([
      ['0–2', 1],
      ['3–5', 0],
      ['6–8', 0],
      ['9–11', 34],
      ['12–14', 0],
      ['15–17', 4],
      ['18–20', 0],
      ['21+', 1],
    ]);
    expect(households.findIndex((bin) => bin.isMarked)).toBe(5);
  });

  it('says what half of them have and how many have more', () => {
    expect(describeLoads(makeDoctors().volunteers)).toBe(
      'ทะเบียนมี อสม. ที่เป็นหมอคนที่ 1 จำนวน 40 คน อย่างน้อยครึ่งหนึ่งดูแลประชากรไม่เกิน 20 คน และอย่างน้อยครึ่งหนึ่งดูแลไม่เกิน 9 หลังคาเรือน อสม. 8 คนดูแลประชากรตั้งแต่ 30 คนขึ้นไป อสม. 5 คนดูแลตั้งแต่ 15 หลังคาเรือนขึ้นไป และ อสม. 3 คนดูแลผู้ที่ติดบ้านหรือติดเตียงตั้งแต่ 2 คนขึ้นไป',
    );
  });

  it('leaves out what does not apply', () => {
    const none = { people30: 0, households15: 0, dependents1: 0, dependents2: 0 };
    const describe = (overrides: Parameters<typeof withVolunteers>[0]) =>
      describeLoads(withVolunteers(overrides).volunteers);
    expect(describe({ medianPeople: 12.5, medianHouseholds: 0.5, withLoad: none })).toBe(
      'ทะเบียนมี อสม. ที่เป็นหมอคนที่ 1 จำนวน 40 คน อย่างน้อยครึ่งหนึ่งดูแลประชากรไม่เกิน 12 คน',
    );
    expect(describe({ total: 2, withLoad: none })).toBe('ทะเบียนมี อสม. ที่เป็นหมอคนที่ 1 จำนวน 2 คน');
    expect(describe({ total: 0, medianPeople: null })).toMatch(/^ทะเบียนไม่มีชื่อหมอคนที่ 1/);
  });
});

describe('the ages of volunteers', () => {
  it('gives shares of those of known age only', () => {
    expect(describeVolunteerAges(makeDoctors())).toBe(
      'อสม. 32 คนจาก 40 คนมีชื่ออยู่ในกลุ่มประชากรของทะเบียนด้วย จึงทราบอายุ ในจำนวนนี้ 12 คน หรือร้อยละ 37.5 มีอายุ 60 ปีขึ้นไป และ 2 คนมีอายุ 70 ปีขึ้นไป อสม. ที่มีอายุ 60 ปีขึ้นไปดูแลประชากรรวม 350 คน หรือร้อยละ 35.0 ของทะเบียน ส่วน อสม. ที่มีอายุต่ำกว่า 40 ปีมี 2 คน',
    );
  });

  it('reads well without unknown, older or known ages', () => {
    const ageBands = [0, 40, 50, 60, 70].map((from) => ({ from, volunteers: from === 40 ? 5 : 0 }));
    expect(
      describeVolunteerAges(
        withVolunteers({ total: 5, unknownAge: 0, ageBands, peopleOfAged60: 0 }),
      ),
    ).toBe('อสม. 5 คนมีชื่ออยู่ในกลุ่มประชากรของทะเบียนด้วย จึงทราบอายุครบทุกคน ในจำนวนนี้ไม่มีผู้ที่มีอายุ 60 ปีขึ้นไป');
    expect(describeVolunteerAges(withVolunteers({ unknownAge: 40 }))).toMatch(
      /ยังไม่ทราบอายุของ อสม\.$/,
    );
  });

  it('names the columns and marks those aged 60 and over', () => {
    const columns = getAgeColumns(makeDoctors().volunteers);
    expect(columns.map((c) => c.name)).toEqual(['ต่ำกว่า 40', '40–49', '50–59', '60–69', '70 ขึ้นไป']);
    expect(columns.map((c) => c.isMarked)).toEqual([false, false, false, true, true]);
  });

  it('ranks units by their share, without one where few ages are known', () => {
    const units = getUnitVolunteerAges(
      withVolunteers({
        units: [
          ...makeDoctors().volunteers.units,
          makeUnitVolunteers({
            key: 'GA9',
            label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านเก้า',
            volunteers: 2,
          }),
        ],
      }).volunteers,
    );
    expect(units.map((unit) => [unit.name, unit.percent])).toEqual([
      ['รพ.สต.บ้านหนึ่ง', 50],
      ['รพ.สอง', 25],
      ['รพ.สต.บ้านเก้า', null],
      ['รพ.สต.บ้านสอง', null],
      ['ยังระบุหน่วยบริการไม่ได้', null],
    ]);
  });
});

describe('doctors 2 and 3', () => {
  it('counts names, not people of the staff', () => {
    expect(describeStaff(makeDoctors())).toBe(
      'ทะเบียนมีชื่อหมอคนที่ 2 จำนวน 3 ชื่อ ในจำนวนนี้ 1 ชื่อดูแลประชากรตั้งแต่ 500 คนขึ้นไป และชื่อที่ดูแลประชากรมากที่สุดมี 520 คน ส่วนหมอคนที่ 3 มี 2 ชื่อ โดยชื่อที่ดูแลประชากรมากที่สุดมี 700 คนในหน่วยบริการ 3 แห่ง',
    );
  });

  it('reads well with one name or none', () => {
    const data = makeDoctors();
    const [doctor2, doctor3] = [data.doctor2.slice(0, 1), data.doctor3.slice(1)];
    expect(describeStaff({ ...data, doctor2, doctor3 })).toBe(
      'ทะเบียนมีชื่อหมอคนที่ 2 เพียงชื่อเดียว ซึ่งดูแลประชากร 520 คน ส่วนหมอคนที่ 3 มีเพียงชื่อเดียว ซึ่งดูแลประชากร 52 คนในหน่วยบริการ 1 แห่ง',
    );
    expect(describeStaff({ ...data, doctor2: [] })).toMatch(/^ทะเบียนไม่มีชื่อหมอคนที่ 2 ส่วนหมอคนที่ 3 มี/);
    expect(describeStaff({ ...data, doctor3: [] })).toMatch(/ยังไม่มีชื่อในทะเบียน$/);
    expect(describeStaff({ ...data, doctor2: [], doctor3: [] })).toBe(
      'ทะเบียนไม่มีชื่อหมอคนที่ 2 และหมอคนที่ 3',
    );
  });

  it('says where the people of each name live', () => {
    expect(getStaffRows(makeDoctors()).map((row) => row.note)).toEqual([
      'รพ.สต.บ้านสอง 3 หมู่บ้าน',
      'รพ.สอง และ รพ.สต.บ้านห้า 2 หมู่บ้าน',
      'รพ.สต.บ้านหนึ่ง รพ.สต.บ้านสอง และ รพ.สต.บ้านห้า 3 หมู่บ้าน',
    ]);
    expect(describeFewPeople(makeDoctors())).toMatch(
      /^หมอคนที่ 2 จำนวน 1 ชื่อมีประชากรไม่ถึง 50 คน ซึ่งอาจเป็นชื่อเดียวกันที่สะกดต่างกัน/,
    );
    const { doctor2, ...rest } = makeDoctors();
    const few = doctor2[2]!;
    expect(describeFewPeople({ ...rest, doctor2, doctor3: [few] })).toMatch(
      /^หมอคนที่ 2 จำนวน 1 ชื่อ และหมอคนที่ 3 จำนวน 1 ชื่อมีประชากรไม่ถึง/,
    );
    const nowhere = [{ key: '', label: 'ยังระบุหน่วยบริการไม่ได้', isUnassigned: true }];
    const lost = { name: 'หมอ สมมุติ', people: 5, units: nowhere, villages: 0 };
    expect(getStaffRows({ ...rest, doctor2: [lost] })[0]!.note).toBe('ยังระบุหน่วยบริการไม่ได้');
    expect(describeStaff({ ...rest, doctor2, doctor3: [lost] })).toMatch(/ซึ่งดูแลประชากร 5 คน$/);
    expect(describeFewPeople({ ...rest, doctor2: doctor2.slice(0, 2) })).toBe('');
  });
});
