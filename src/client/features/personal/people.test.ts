import { describe, expect, it } from 'vitest';
import {
  describeAge,
  describeDependency,
  describeDoctors,
  describeSexAndAge,
  describeVolunteer,
  nameOf,
} from './people';
import { makePerson } from './test-fixtures';

describe('words for a row of the list', () => {
  it('gives the age, also of a person born this year or without a birth year', () => {
    expect([63, 0, null].map(describeAge)).toEqual(['63 ปี', 'อายุไม่ถึง 1 ปี', 'ไม่ทราบอายุ']);
    expect(describeSexAndAge(makePerson())).toBe('หญิง 63 ปี');
    expect(describeSexAndAge(makePerson({ sex: '', age: null }))).toBe('ไม่ระบุเพศ ไม่ทราบอายุ');
  });

  it('tells an older person without a group from somebody younger', () => {
    const say = (age: number | null, elderlyGroup: string) =>
      describeDependency(makePerson({ age, elderlyGroup }));
    expect(say(80, 'กลุ่มติดเตียง')).toBe('ติดเตียง');
    // The group stays as recorded, whatever the age
    expect(say(40, 'กลุ่มติดบ้าน')).toBe('ติดบ้าน');
    expect(say(62, 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ')).toBe('ยังไม่ได้จัดกลุ่ม');
    expect(say(59, '')).toBe('ไม่ใช่ผู้สูงอายุ');
    expect(say(null, '')).toBe('ยังไม่ได้จัดกลุ่ม และไม่ทราบอายุ');
  });

  it('says so when the registry has no name', () => {
    expect(nameOf(makePerson())).toBe('นางทดสอบ สมมุติ');
    expect(nameOf(makePerson({ prefix: '', firstName: '', lastName: '' }))).toBe('ไม่มีชื่อในทะเบียน');
  });

  it('names the doctors who are missing', () => {
    const say = (...missingDoctors: (1 | 2 | 3)[]) =>
      describeDoctors(makePerson({ missingDoctors }));
    expect(say()).toBe('ครบ 3 คน');
    expect(say(2)).toBe('ยังไม่มีหมอคนที่ 2');
    expect(say(1, 3)).toBe('ยังไม่มีหมอคนที่ 1 และคนที่ 3');
    expect(say(1, 2, 3)).toBe('ยังไม่มีหมอทั้ง 3 คน');
    expect(describeVolunteer(makePerson({ doctor1Name: '' }))).toBe('ยังไม่มี');
  });

  it('does not call something missing before the details arrive', () => {
    const person = makePerson({
      detailSynced: false,
      sex: '',
      age: null,
      elderlyGroup: '',
      doctor1Name: '',
      missingDoctors: [1, 2, 3],
    });
    for (const say of [describeSexAndAge, describeDependency, describeDoctors, describeVolunteer]) {
      expect(say(person)).toBe('รอดึงรายละเอียด');
    }
  });
});
