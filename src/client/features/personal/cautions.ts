import { describeShare, formatCount, joinThaiList, padStart } from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import { describeChildren } from './population';
import {
  DEPENDENTS,
  findSpread,
  getUnitName,
  joinUnitNames,
  SMALLEST_SHARE_BASE,
  sum,
} from './vulnerable';

type Completeness = PersonalCompletenessResponse;
type Unit = Completeness['units'][number];

export interface Caution {
  title: string;
  text: string;
}

function describeDisease({ cautions }: Completeness): string {
  const { diabetes, hypertension, dependents, dependentsWithoutDisease } = cautions;
  const parts: string[] = [];
  const recorded = [
    { name: 'โรคเบาหวาน', people: diabetes },
    { name: 'โรคความดันโลหิตสูง', people: hypertension },
  ].filter(({ people }) => people > 0);
  if (recorded.length > 0) {
    parts.push(
      `ทะเบียนมีบันทึก${joinThaiList(recorded.map(({ name, people }) => `${name} ${formatCount(people)} คน`))} ตัวเลขนี้บอกเพียงว่าบันทึกไว้เท่าใด ไม่ใช่จำนวนผู้ป่วยจริง`,
    );
  }
  if (dependentsWithoutDisease > 0) {
    parts.push(
      dependentsWithoutDisease === dependents
        ? `${DEPENDENTS}ในทะเบียน${dependents > 1 ? 'ทั้ง' : ''} ${formatCount(dependents)} คนไม่มีบันทึกโรคประจำตัว`
        : `${DEPENDENTS}ในทะเบียน ${formatCount(dependentsWithoutDisease)} คนจาก ${formatCount(dependents)} คนไม่มีบันทึกโรคประจำตัว`,
    );
  }
  return parts.join(' ');
}

/** Units assess unevenly when one has at least this many times the share of another. */
const UNEVEN = 2;

function describeAssessment({ units }: Completeness): string {
  const spread = findSpread(
    units
      .filter((unit) => !unit.isUnassigned && unit.aged60 >= SMALLEST_SHARE_BASE)
      .map((unit) => (unit.aged60Dependents / unit.aged60) * 100),
  );
  if (!spread || spread[1] < spread[0] * UNEVEN) return '';
  return `สัดส่วนของ${DEPENDENTS}ในกลุ่มผู้สูงอายุตามทะเบียนต่างกันตั้งแต่${padStart(describeShare(spread[0]))} ถึง${padStart(describeShare(spread[1]))} ในแต่ละหน่วยบริการ จำนวนในหน่วยบริการที่มีสัดส่วนต่ำจึงอาจต่ำกว่าความเป็นจริง`;
}

/** Units that the registry has people of, but never the code of. */
const isWithoutCode = ({ isUnassigned, people, fields }: Unit) =>
  !isUnassigned && people >= SMALLEST_SHARE_BASE && fields.unitCode.recorded === 0;

function describeUnits({ units, cautions }: Completeness): string {
  const { withoutUnitCode, withoutUnitCodeResolved, codeDiffersFromVillage } = cautions;
  const parts: string[] = [];
  if (withoutUnitCode > 0) {
    const without = units.filter(isWithoutCode);
    parts.push(`ประชากรในทะเบียน ${formatCount(withoutUnitCode)} คนไม่มีรหัสหน่วยบริการ`);
    if (without.length > 0) {
      const people = sum(without.map((unit) => unit.people));
      const where = joinUnitNames(without.map(getUnitName));
      parts.push(
        `${people === withoutUnitCode ? 'ซึ่งเป็น' : `ในจำนวนนี้ ${formatCount(people)} คนเป็น`}ประชากรในทะเบียนทั้งหมดของ ${where}`,
      );
    }
    const unresolved = withoutUnitCode - withoutUnitCodeResolved;
    if (withoutUnitCodeResolved > 0) {
      parts.push(
        `หน้านี้จัด${unresolved > 0 ? ` ${formatCount(withoutUnitCodeResolved)} คน` : withoutUnitCode > 1 ? 'ทุกคน' : 'คนนี้'}เข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว`,
      );
    }
    if (unresolved > 0) {
      parts.push(
        `${withoutUnitCodeResolved > 0 ? `ส่วนอีก ${formatCount(unresolved)} คน` : 'และ'}ยังระบุหน่วยบริการจากหมู่บ้านไม่ได้`,
      );
    }
  }
  if (codeDiffersFromVillage > 0) {
    parts.push(
      `${parts.length > 0 ? 'นอกจากนี้ ' : ''}ประชากรในทะเบียน ${formatCount(codeDiffersFromVillage)} คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน`,
    );
  }
  return parts.join(' ');
}

function describeRepeatedIds({ cautions }: Completeness): string {
  const { repeatedIds, repeatedIdsInSeveralVillages: several } = cautions;
  if (repeatedIds === 0) return '';
  const where =
    several === 0
      ? ''
      : ` ${
          several === repeatedIds
            ? repeatedIds > 1
              ? 'โดยทุกเลขปรากฏในมากกว่า 1 หมู่บ้าน'
              : 'และปรากฏในมากกว่า 1 หมู่บ้าน'
            : `ในจำนวนนี้ ${formatCount(several)} เลขปรากฏในมากกว่า 1 หมู่บ้าน`
        } จึงอาจเป็นผู้ที่ย้ายที่อยู่แล้วแต่รายการเดิมยังไม่ถูกนำออก`;
  return `เลขประจำตัวประชาชน ${formatCount(repeatedIds)} เลขปรากฏมากกว่า 1 รายการในทะเบียน${where}`;
}

/** What to know before reading the registry. One without a finding is left out. */
export const getCautions = (data: Completeness): Caution[] =>
  [
    {
      title: 'ทะเบียนไม่ใช่ประชากรทั้งอำเภอ',
      text: `ทะเบียนมีเฉพาะผู้ที่อยู่ในระบบ 3 หมอ ${describeChildren(data.cautions)}`,
    },
    { title: 'โรคประจำตัว', text: describeDisease(data) },
    { title: 'การประเมินผู้สูงอายุ', text: describeAssessment(data) },
    { title: 'หน่วยบริการของประชากร', text: describeUnits(data) },
    { title: 'เลขประจำตัวประชาชนที่ซ้ำกัน', text: describeRepeatedIds(data) },
    {
      title: 'ความเปลี่ยนแปลงตามเวลา',
      text: 'ระบบเก็บเฉพาะสถานะล่าสุดของแต่ละคน จึงยังบอกไม่ได้ว่าผู้ใดเพิ่งเข้าทะเบียน ผู้ใดเปลี่ยนกลุ่ม หรือทะเบียนครบถ้วนขึ้นเพียงใดเมื่อเทียบกับช่วงก่อน',
    },
  ].filter((caution) => caution.text !== '');
