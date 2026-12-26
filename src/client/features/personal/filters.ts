import {
  AGED60_WITHOUT_GROUP_FILTER,
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  PERSONAL_AGE_BANDS,
  UNASSIGNED_HOSPCODE_FILTER,
  type PersonalAgeBand,
} from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { formatUnitName } from '@/lib/unit';
import type { PersonalHospcodeOption } from '@/types/api';
import type { PersonalFilters } from './view';
import { NO_UNIT_NAME } from './vulnerable';

const DOCTOR_GAPS: Record<Exclude<PersonalFilters['doctorGap'], ''>, string> = {
  missing_any: 'มีหมอไม่ครบ 3 คน',
  missing_doctor1: 'ยังไม่มีหมอคนที่ 1',
  missing_doctor2: 'ยังไม่มีหมอคนที่ 2',
  missing_doctor3: 'ยังไม่มีหมอคนที่ 3',
};

function describeAgeBand(band: string): string {
  const ages = PERSONAL_AGE_BANDS[band as PersonalAgeBand] as
    { from: number; to: number | null } | undefined;
  if (!ages) return `มีช่วงอายุ “${band}”`;
  return ages.to === null ? `มีอายุ ${ages.from} ปีขึ้นไป` : `มีอายุ ${ages.from} ถึง ${ages.to} ปี`;
}

function describeGroup(group: string): string {
  if (group === HOMEBOUND_OR_BEDRIDDEN_FILTER) return 'ติดบ้านหรือติดเตียง';
  if (group === AGED60_WITHOUT_GROUP_FILTER) return 'เป็นผู้สูงอายุที่ยังไม่ได้จัดกลุ่ม';
  return group.startsWith('กลุ่ม') ? `อยู่ใน${group}` : `มีกลุ่มผู้สูงอายุเป็น “${group}”`;
}

function describeUnit(hospcode: string, units: readonly PersonalHospcodeOption[]): string {
  if (hospcode === UNASSIGNED_HOSPCODE_FILTER) return NO_UNIT_NAME;
  const unit = units.find((u) => u.hospcode === hospcode);
  return unit ? `อยู่ในพื้นที่ของ ${formatUnitName(unit.unitName)}` : `มีรหัสหน่วยบริการ ${hospcode}`;
}

/** What is true of everybody on the list, each to follow `ที่`. */
export function describeFilters(
  filters: PersonalFilters,
  units: readonly PersonalHospcodeOption[],
): string[] {
  const [villageTambon, villageNo] = filters.village.split('|');
  return [
    filters.elderlyGroup && describeGroup(filters.elderlyGroup),
    filters.ageBand && describeAgeBand(filters.ageBand),
    filters.doctorGap && DOCTOR_GAPS[filters.doctorGap],
    filters.livingAlone && 'อยู่คนเดียวตามทะเบียน',
    filters.homeWithoutOsk &&
      (filters.elderlyGroup === HOMEBOUND_OR_BEDRIDDEN_FILTER
        ? 'อยู่ในบ้านที่ไม่มีบันทึกสมาชิก อสค.'
        : 'อยู่ในบ้านที่มีผู้ติดบ้านหรือติดเตียงแต่ไม่มีบันทึกสมาชิก อสค.'),
    filters.noPhone && 'ไม่มีเบอร์โทรศัพท์ที่ใช้ได้ในทะเบียน',
    filters.noHospcode && 'ไม่มีรหัสหน่วยบริการในทะเบียน',
    filters.oskStatus && `${filters.oskStatus} อสค.`,
    filters.disease && `มีบันทึก${filters.disease}`,
    filters.volunteer && 'อยู่ในความดูแลของ อสม. คนที่เลือก',
    filters.status && `มีสถานะในระบบ 3 หมอเป็น “${filters.status}”`,
    filters.search && `ตรงกับคำค้น “${filters.search}”`,
    filters.hospcode && describeUnit(filters.hospcode, units),
    filters.village &&
      (villageNo ? `อยู่หมู่ที่ ${villageNo} ต.${villageTambon}` : `อยู่ใน “${filters.village}”`),
    filters.tambon && `อยู่ใน ต.${filters.tambon}`,
    filters.detailState === 'synced' && 'ดึงรายละเอียดแล้ว',
    filters.detailState === 'pending' && 'รอดึงรายละเอียด',
    filters.activeState === 'inactive' && 'ไม่พบในระบบ 3 หมอแล้ว',
  ].filter((part) => typeof part === 'string' && part !== '') as string[];
}

/** The sentence above the list. */
export function describeResult(
  total: number,
  filters: PersonalFilters,
  units: readonly PersonalHospcodeOption[],
): string {
  const parts = describeFilters(filters, units);
  const withGone = filters.activeState === 'all' ? ' รวมผู้ที่ไม่พบในระบบ 3 หมอแล้ว' : '';
  if (parts.length === 0) return `รายชื่อทั้งหมด ${formatCount(total)} คน${withGone}`;
  const who = joinThaiList(parts);
  return total === 0 ? `ไม่พบผู้ที่${who}${withGone}` : `พบ ${formatCount(total)} คนที่${who}${withGone}`;
}
