import { formatCount } from '@/features/overview/format';
import type { PersonalHospcodeOption, PersonalTotalsResponse } from '@/types/api';
import { formatUnitName } from '@/lib/unit';
import { describeFilters } from './filters';
import type { PersonalFilters } from './view';
import { NO_UNIT_NAME } from './vulnerable';

/**
 * The sheets of the Excel summary: people per unit and per village, and the filters behind them.
 * Totals only. Search text can hold a name or a national ID, so the file says no more than that a
 * search was used.
 */
export function buildTotalsSheets(
  { total, hospcodes, unassignedHospcodeCount, villages }: PersonalTotalsResponse,
  filters: PersonalFilters,
  units: readonly PersonalHospcodeOption[],
) {
  const names = new Map(hospcodes.map((unit) => [unit.hospcode, formatUnitName(unit.unitName)]));
  const used = describeFilters({ ...filters, search: '' }, units);
  if (filters.search) used.push('ตรงกับคำค้นที่ใช้ขณะดาวน์โหลด (ไฟล์นี้ไม่บันทึกคำค้น)');
  if (filters.activeState === 'all') used.push('รวมผู้ที่ไม่พบในระบบ 3 หมอแล้ว');
  return [
    {
      name: 'รายหน่วยบริการ',
      records: [
        ...hospcodes.map(({ hospcode, count }) => ({ code: hospcode, count })),
        ...(unassignedHospcodeCount > 0 ? [{ code: '', count: unassignedHospcodeCount }] : []),
      ].map(({ code, count }, i) => ({
        ลำดับ: i + 1,
        รหัสหน่วยบริการ: code || '-',
        หน่วยบริการ: names.get(code) ?? NO_UNIT_NAME,
        'ประชากรในทะเบียน (คน)': count,
      })),
    },
    {
      name: 'รายหมู่บ้าน',
      records: villages.map(({ tambon, villageNo, villageName, unitKey, count }, i) => ({
        ลำดับ: i + 1,
        ตำบล: tambon || 'ไม่ระบุ',
        หมู่ที่: villageNo || 'ไม่ระบุ',
        หมู่บ้าน: villageName || '-',
        หน่วยบริการ: names.get(unitKey) ?? NO_UNIT_NAME,
        'ประชากรในทะเบียน (คน)': count,
      })),
    },
    {
      name: 'เงื่อนไข',
      records: [
        { หัวข้อ: 'ประชากรในทะเบียน', รายละเอียด: `${formatCount(total)} คน` },
        ...(used.length > 0 ? used : ['ไม่ได้กรอง']).map((text) => ({
          หัวข้อ: 'ตัวกรอง',
          รายละเอียด: text,
        })),
      ],
    },
  ];
}
