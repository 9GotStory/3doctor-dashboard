import { describe, expect, it } from 'vitest';
import {
  countDoctorGaps,
  countOlderVolunteers,
  describeConcentration,
  describeFewPeople,
  describeManyPeople,
  describePeopleOfOlder,
  describeStaff,
  getAgeColumns,
  getGapRows,
  getHalf,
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
    expect(describeConcentration(makeDoctors())).toBe(
      'ผู้ที่ยังไม่มีหมอคนที่ 2 ร้อยละ 91.4 อยู่ในหน่วยบริการ 2 แห่ง และผู้ที่ยังไม่มีหมอคนที่ 3 ร้อยละ 96.8 อยู่ใน รพ.สอง เพียงแห่งเดียว จึงควรแก้ไขการบันทึกในระบบ 3 หมอทั้งหน่วยบริการ มากกว่าแก้ทีละคน',
    );
  });

  it('gives no such advice when the gap is spread over the units', () => {
    const units = [1, 2, 3, 4, 5].map((n) =>
      makeUnitDoctors({ key: `GA${n}`, missingDoctor2: 20 }),
    );
    const text = describeConcentration(
      makeDoctors({ people: 500, units, combinations: makeCombinations({ 111: 400, 101: 100 }) }),
    );
    expect(text).toBe('');
  });

  it('gives no such advice when a unit has most of the gap only because it is large', () => {
    const units = [900, 50, 50].map((people, i) =>
      makeUnitDoctors({ key: `GA${i}`, people, missingDoctor2: people / 10 }),
    );
    const combinations = makeCombinations({ 111: 900, 101: 100 });
    expect(describeConcentration(makeDoctors({ units, combinations }))).toBe('');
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
    expect(describeConcentration(data)).toBe('');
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

  it('says what half of them have, but not of a few volunteers', () => {
    const { volunteers } = makeDoctors();
    expect(getHalf(volunteers.medianPeople, volunteers)).toBe(20);
    expect(getHalf(12.5, volunteers)).toBe(12);
    expect(getHalf(0.5, volunteers)).toBeNull();
    expect(getHalf(null, volunteers)).toBeNull();
    expect(getHalf(20, { ...volunteers, total: 9 })).toBeNull();
  });
});

describe('the ages of volunteers', () => {
  it('gives shares of those of known age only', () => {
    expect(countOlderVolunteers(makeDoctors().volunteers)).toEqual({
      known: 32,
      aged60: 12,
      percent: 37.5,
    });
  });

  it('says whom the older ones look after, if there are any', () => {
    expect(describePeopleOfOlder(makeDoctors())).toBe(
      'อสม. ที่มีอายุ 60 ปีขึ้นไปดูแลประชากร 350 คน หรือร้อยละ 35.0 ของทะเบียน',
    );
    expect(describePeopleOfOlder(withVolunteers({ ageBands: [{ from: 40, volunteers: 5 }] }))).toBe(
      '',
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
  it('says how many names doctor 3 has, and who has none', () => {
    const data = makeDoctors();
    expect(describeStaff(data)).toBe(
      'หมอคนที่ 3 (รพ.) มี 2 ชื่อ โดยชื่อที่ดูแลประชากรมากที่สุดมี 700 คนในหน่วยบริการ 3 แห่ง',
    );
    expect(describeStaff({ ...data, doctor3: data.doctor3.slice(1) })).toBe(
      'หมอคนที่ 3 (รพ.) มี 1 ชื่อ ซึ่งดูแลประชากร 52 คนในหน่วยบริการ 1 แห่ง',
    );
    expect(describeStaff({ ...data, doctor2: [] })).toMatch(
      /^ทะเบียนไม่มีชื่อหมอคนที่ 2 ส่วนหมอคนที่ 3 \(รพ\.\) มี/,
    );
    expect(describeStaff({ ...data, doctor3: [] })).toBe('ทะเบียนไม่มีชื่อหมอคนที่ 3');
    expect(describeStaff({ ...data, doctor2: [], doctor3: [] })).toBe(
      'ทะเบียนไม่มีชื่อหมอคนที่ 2 และหมอคนที่ 3',
    );
  });

  it('counts the names with many people', () => {
    const data = makeDoctors();
    expect(describeManyPeople(data)).toBe('หมอคนที่ 2 จำนวน 1 ชื่อดูแลประชากรตั้งแต่ 500 คนขึ้นไป');
    expect(describeManyPeople({ ...data, doctor2: data.doctor2.slice(1) })).toBe('');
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
