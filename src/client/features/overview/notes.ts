import { PACE_NOTE } from '@/features/report/pace-legend';
import type { DashboardOverviewResponse, DashboardOverviewUnitRow } from '@/types/api';
import { formatCount, joinThaiList } from './format';
import type { FiscalYearProgress } from './pace';

function describeUnmapped(row: DashboardOverviewUnitRow): string[] {
  const parts = [
    ...(row.elderlyScreened > 0 ? [`ผู้สูงอายุที่คัดกรองแล้ว ${formatCount(row.elderlyScreened)} คน`] : []),
    ...(row.elderlyWait > 0 ? [`ผู้สูงอายุที่รอคัดกรอง ${formatCount(row.elderlyWait)} คน`] : []),
    ...(row.ncdsTotal > 0 ? [`อสม. ในงาน NCDs ${formatCount(row.ncdsTotal)} คน`] : []),
    ...(row.carbTotal > 0 ? [`อสม. ในงานนับคาร์บ ${formatCount(row.carbTotal)} คน`] : []),
  ];
  return parts.length === 0
    ? []
    : [`ยอดรวมของหน้านี้นับ${joinThaiList(parts)} ที่ยังไม่ทราบหน่วยบริการไว้ด้วย`];
}

/** Everything a reader has to know about the figures of the Overview tab. */
export function buildNotes(data: DashboardOverviewResponse, year: FiscalYearProgress): string[] {
  const { totals, units } = data;
  const volunteers = totals.ncdsTotal || totals.carbTotal;
  const unmapped = units.find((row) => row.isUnmapped);
  return [
    ...(year.isRunning ? [`${PACE_NOTE} งานที่แถบยังไม่ถึงเส้นคือช้ากว่าเวลาที่ผ่านไป`] : []),
    'งานคัดกรองผู้สูงอายุแสดงสัดส่วนของผู้ที่คัดกรองแล้ว งาน 5 บทบาท NCDs แสดงค่าเฉลี่ยของ 6 รายการ และงานนับคาร์บแสดงค่าเฉลี่ยของ 2 รายการ',
    'จำนวนที่ยังไม่เริ่มของงาน 5 บทบาท NCDs และงานนับคาร์บ คือจำนวน อสม. ที่ยังไม่ได้ทำรายการใดของงานนั้น',
    '“รอคัดกรองมากที่สุด” คือหน่วยบริการจำนวนน้อยที่สุดที่มีผู้สูงอายุรอคัดกรองรวมกันถึง 2 ใน 3 ของทั้งหมด',
    'การเริ่มงานของ อสม. นับจากผลงานในระบบ 3 หมอ หากเจ้าหน้าที่บันทึกผลคัดกรองผู้สูงอายุแทน อสม. จะไม่นับเป็นผลงานของ อสม. คนนั้น',
    'ระบบจับคู่ อสม. ด้วยชื่อภายในหน่วยบริการเดียวกัน “จับคู่ อสม. ไม่ได้” คือผู้สูงอายุที่ในข้อมูลไม่ได้ระบุชื่อ อสม. ระบุชื่อที่ไม่ตรงกับรายชื่อ อสม. ในพื้นที่ที่เลือก หรือระบุชื่อที่ตรงกับ อสม. มากกว่า 1 คน',
    `ข้อมูลครอบคลุม ${formatCount(totals.villageCount)} หมู่บ้าน${volunteers > 0 ? ` และ อสม. ${formatCount(volunteers)} คน` : ''}`,
    ...(unmapped ? describeUnmapped(unmapped) : []),
    'สสอ.สอง เป็นผู้กำกับติดตาม จึงไม่อยู่ในรายการหน่วยบริการ',
    'ผลงานตามช่วงเวลามาจากยอดที่ระบบบันทึกวันละครั้งหลังซิงก์ข้อมูล ตัวเลขของแต่ละวันจึงเป็นผลงานที่เพิ่มขึ้นนับจากการซิงก์ครั้งก่อน',
  ];
}
