import { PACE_NOTE } from '@/features/report/pace-legend';
import { WHOLE_AREA } from '@/lib/unit-on-view';
import type { DashboardOverviewResponse, DashboardOverviewUnitRow } from '@/types/api';
import { formatCount, joinThaiList } from './format';
import type { FiscalYearProgress } from './pace';
import { getOnlyUnit } from './roster';
import { startWords } from './volunteer-start';

function describeUnmapped(row: DashboardOverviewUnitRow, waiting: string): string[] {
  const parts = [
    ...(row.elderlyScreened > 0 ? [`ผู้สูงอายุที่คัดกรองแล้ว ${formatCount(row.elderlyScreened)} คน`] : []),
    ...(row.elderlyWait > 0 ? [`${waiting} ${formatCount(row.elderlyWait)} คน`] : []),
    ...(row.ncdsTotal > 0 ? [`อสม. ในงาน NCDs ${formatCount(row.ncdsTotal)} คน`] : []),
    ...(row.carbTotal > 0 ? [`อสม. ในงานนับคาร์บ ${formatCount(row.carbTotal)} คน`] : []),
  ];
  return parts.length === 0 ? [] : [`ยอดรวมนับ${joinThaiList(parts)} ที่ยังไม่ทราบหน่วยบริการไว้ด้วย`];
}

/** Everything a reader has to know about the figures of the Overview tab. */
export function buildNotes(
  data: DashboardOverviewResponse,
  year: FiscalYearProgress,
  area = WHOLE_AREA,
): string[] {
  const { totals, units } = data;
  const volunteers = totals.ncdsTotal || totals.carbTotal;
  const unmapped = units.find((row) => row.isUnmapped);
  const onlyUnit = getOnlyUnit(units, area);
  const isOneUnit = onlyUnit !== undefined;
  const words = startWords(year.isRunning);
  return [
    ...(year.isRunning ? [PACE_NOTE] : []),
    'งานคัดกรองผู้สูงอายุคิดจากผู้ที่คัดกรองแล้ว ส่วนงาน 5 บทบาท NCDs คือค่าเฉลี่ยของ 6 รายการ และงานนับคาร์บคือค่าเฉลี่ยของ 2 รายการ',
    `อสม. ที่${words.notStarted} คือผู้ที่ไม่มีผลงานในรายการใดของงานนั้น`,
    ...(isOneUnit
      ? []
      : ['“รอคัดกรองมากที่สุด” คือหน่วยบริการกลุ่มเล็กที่สุดที่มีผู้รอคัดกรองรวมกันถึง 2 ใน 3 ของทั้งหมด']),
    isOneUnit
      ? 'ผลงานนับตามที่บันทึกในระบบ 3 หมอ หากเจ้าหน้าที่บันทึกแทน ผลงานนั้นจะไม่อยู่ในชื่อของ อสม.'
      : 'การเริ่มงานนับจากผลงานในระบบ 3 หมอ ผลคัดกรองที่เจ้าหน้าที่บันทึกแทนไม่นับเป็นผลงานของ อสม.',
    '“จับคู่ อสม. ไม่ได้” คือผู้สูงอายุที่ไม่มีชื่อ อสม. หรือชื่อ อสม. ไม่ตรงกับผู้ใดหรือตรงกับหลายคนในหน่วยบริการเดียวกัน โดยเทียบเฉพาะ อสม. ในพื้นที่ที่เลือก',
    ...(isOneUnit
      ? [
          'ระบบจับคู่ อสม. ด้วยชื่อ หากสะกดต่างกันในแต่ละงาน งานที่สะกดต่างไปจะไม่แสดงในแถวของ อสม. คนนั้น',
          'หมู่บ้านของ อสม. คือหมู่บ้านที่มีผู้ที่อยู่ในความดูแลมากที่สุดในทะเบียน 3 หมอปัจจุบัน',
        ]
      : []),
    ...(onlyUnit && onlyUnit.coveredTambons.length > 1
      ? [
          `เมื่อเลือกตำบล จำนวนผู้ที่ อสม. คัดกรองแล้วยังนับจากทุกตำบล ส่วนผู้ที่${words.notScreened}นับเฉพาะในตำบลที่เลือก`,
        ]
      : []),
    `ข้อมูลครอบคลุม ${formatCount(totals.villageCount)} หมู่บ้าน${volunteers > 0 ? ` และ อสม. ${formatCount(volunteers)} คน` : ''}`,
    ...(unmapped
      ? describeUnmapped(unmapped, startWords(year.isRunning || !isOneUnit).waiting)
      : []),
    ...(isOneUnit ? [] : ['สสอ.สอง เป็นผู้กำกับติดตาม จึงไม่อยู่ในรายการหน่วยบริการ']),
    'ผลงานของแต่ละวันคือยอดที่เพิ่มขึ้นจากการซิงก์ครั้งก่อน',
  ];
}
