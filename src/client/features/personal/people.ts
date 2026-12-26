import type { PersonalListItem } from '@/types/api';

/** Words for one row of the list. Without details, what is missing may only not be here yet. */

export const PENDING = 'รอดึงรายละเอียด';

/** Ages count in full calendar years, so 0 is somebody born this year. */
export const describeAge = (age: number | null) =>
  age === null ? 'ไม่ทราบอายุ' : age === 0 ? 'อายุไม่ถึง 1 ปี' : `${age} ปี`;

export const nameOf = (person: Pick<PersonalListItem, 'prefix' | 'firstName' | 'lastName'>) =>
  `${person.prefix}${person.firstName} ${person.lastName}`.trim() || 'ไม่มีชื่อในทะเบียน';

export const describeSexAndAge = ({ sex, age, detailSynced }: PersonalListItem) =>
  sex === '' && age === null && !detailSynced
    ? PENDING
    : `${sex || 'ไม่ระบุเพศ'} ${describeAge(age)}`;

export function describeDependency({ elderlyGroup, age, detailSynced }: PersonalListItem): string {
  // The source names its groups กลุ่มติด…; its other value says that it has none
  if (elderlyGroup.startsWith('กลุ่ม')) return elderlyGroup.slice('กลุ่ม'.length);
  if (!detailSynced) return PENDING;
  if (age === null) return 'ยังไม่ได้จัดกลุ่ม และไม่ทราบอายุ';
  return age < 60 ? 'ไม่ใช่ผู้สูงอายุ' : 'ยังไม่ได้จัดกลุ่ม';
}

export function describeDoctors({ missingDoctors, detailSynced }: PersonalListItem): string {
  if (missingDoctors.length === 0) return 'ครบ 3 คน';
  if (!detailSynced) return PENDING;
  if (missingDoctors.length === 3) return 'ยังไม่มีหมอทั้ง 3 คน';
  return `ยังไม่มีหมอ${missingDoctors.map((doctor) => `คนที่ ${doctor}`).join(' และ')}`;
}

export const describeVolunteer = ({ doctor1Name, detailSynced }: PersonalListItem) =>
  doctor1Name || (detailSynced ? 'ยังไม่มี' : PENDING);
