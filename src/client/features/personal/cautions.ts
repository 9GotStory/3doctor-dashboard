import { formatCount, joinThaiList } from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import { describeChildren } from './population';
import {
  DEPENDENTS,
  describeAssessment,
  getUnitName,
  joinUnitNames,
  SMALLEST_SHARE_BASE,
  sum,
} from './vulnerable';

type Completeness = PersonalCompletenessResponse;
type Unit = Completeness['units'][number];

function describeDisease({ cautions }: Completeness): string[] {
  const { diabetes, hypertension, dependents, dependentsWithoutDisease } = cautions;
  const recorded = [
    { name: 'โรคเบาหวาน', people: diabetes },
    { name: 'โรคความดันโลหิตสูง', people: hypertension },
  ].filter(({ people }) => people > 0);
  return [
    recorded.length > 0
      ? `ทะเบียนมีบันทึก${joinThaiList(recorded.map(({ name, people }) => `${name} ${formatCount(people)} คน`))} ตัวเลขนี้คือจำนวนที่บันทึกไว้ ไม่ใช่จำนวนผู้ป่วยจริง`
      : '',
    dependentsWithoutDisease > 0
      ? `${DEPENDENTS} ${formatCount(dependentsWithoutDisease)} จาก ${formatCount(dependents)} คนไม่มีบันทึกโรคประจำตัว`
      : '',
  ];
}

/** Units assess unevenly when one has at least this many times the share of another. */
const UNEVEN = 2;

/** Units that the registry has people of, but never the code of. */
const isWithoutCode = ({ isUnassigned, people, fields }: Unit) =>
  !isUnassigned && people >= SMALLEST_SHARE_BASE && fields.unitCode.recorded === 0;

/** Who has no unit code, and how the page puts them into a unit. */
function describeWithoutCode({ units, cautions }: Completeness): string[] {
  const { withoutUnitCode: all, withoutUnitCodeResolved: resolved } = cautions;
  if (all === 0) return [];
  const without = units.filter(isWithoutCode);
  const people = sum(without.map((unit) => unit.people));
  const where = joinUnitNames(without.map(getUnitName));
  const whole = people === all ? 'ซึ่งเป็น' : `ในจำนวนนี้ ${formatCount(people)} คนเป็น`;
  const unresolved = all - resolved;
  const isAll = unresolved === 0;
  return [
    `ประชากร ${formatCount(all)} คนไม่มีรหัสหน่วยบริการในทะเบียน${without.length > 0 ? ` ${whole}ประชากรทั้งหมดของ ${where}` : ''}`,
    resolved > 0
      ? `ผู้ที่ไม่มีรหัสหน่วยบริการ${isAll ? (all > 1 ? 'ทุกคน' : '') : ` ${formatCount(resolved)} คน`}จัดเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว${isAll ? '' : ` ส่วนอีก ${formatCount(unresolved)} คนยังระบุหน่วยบริการไม่ได้`}`
      : 'ยังระบุหน่วยบริการของผู้ที่ไม่มีรหัสจากหมู่บ้านไม่ได้',
  ];
}

function describeRepeatedIds({ cautions }: Completeness): string {
  const { repeatedIds, repeatedIdsInSeveralVillages: several } = cautions;
  if (repeatedIds === 0) return '';
  const which =
    several < repeatedIds
      ? `ในจำนวนนี้ ${formatCount(several)} เลข`
      : repeatedIds > 1
        ? 'โดยทุกเลข'
        : 'และ';
  const where =
    several > 0 ? ` ${which}ปรากฏในมากกว่า 1 หมู่บ้าน จึงอาจเป็นผู้ที่ย้ายที่อยู่แล้วแต่รายการเดิมยังไม่ถูกนำออก` : '';
  return `เลขประจำตัวประชาชน ${formatCount(repeatedIds)} เลขปรากฏมากกว่า 1 รายการในทะเบียน${where}`;
}

/** What the figures of the registry themselves warn of. One without a finding is left out. */
export const getCautions = (data: Completeness): string[] => {
  const { codeDiffersFromVillage } = data.cautions;
  return [
    describeChildren(data.cautions),
    ...describeDisease(data),
    describeAssessment(data.units, UNEVEN),
    ...describeWithoutCode(data),
    codeDiffersFromVillage > 0
      ? `ประชากร ${formatCount(codeDiffersFromVillage)} คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน`
      : '',
    describeRepeatedIds(data),
    'ระบบเก็บเฉพาะสถานะล่าสุดของแต่ละคน จึงยังบอกความเปลี่ยนแปลงตามเวลาไม่ได้ เช่น ผู้ที่เพิ่งเข้าทะเบียนหรือเปลี่ยนกลุ่ม และความครบถ้วนที่เพิ่มขึ้น',
  ].filter((caution) => caution !== '');
};
