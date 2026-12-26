import type { CarbSummaryResponse, DashboardUnitOption } from '@/types/api';
import { formatCount, formatDataDateTime, joinThaiList } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { PACE_NOTE } from '@/features/report/pace-legend';
import { when } from '@/features/report/when';
import { buildCoverage, buildYears } from './head-counts';
import { summarizeReach } from './reach';
import { describeCitizensStatus, describeLastYear } from './progress';
import { buildUnits, type CarbUnit } from './units';

/** What a reader has to know before relying on the page. Notes without a case stay out. */
export function buildNotes(
  data: CarbSummaryResponse,
  year: FiscalYearProgress,
  unitOptions: readonly DashboardUnitOption[],
  tambons: readonly string[],
): string[] {
  const { total, budgetYear } = data;
  if (!total) return [];
  const { isRunning } = year;
  const previousYear = Number(budgetYear) - 1;
  const { lastYear, care, unstated } = total;
  const { units, withoutUnit, withoutVolunteers } = buildUnits(data.units, unitOptions, tambons);
  const reach = summarizeReach(total);
  const [placed, unplaced] = [true, false].map((isPlaced) =>
    units.filter((unit) => unit.villages.some((v) => v.volunteers > 0) === isPlaced),
  ) as [CarbUnit[], CarbUnit[]];
  const coverage = buildCoverage(total);
  const years = buildYears(total, budgetYear);
  const registryDate = formatDataDateTime(data.registryUpdatedAt);

  return [
    'งานนับคาร์บมี 2 รายการ คือ อสม. นับคาร์บของตนเอง และนับคาร์บให้ประชาชน',
    ...when(isRunning, PACE_NOTE),
    ...when(
      isRunning && lastYear !== null,
      'อัตราต่อวันคำนวณจากจำนวนวันที่เหลือ โดยถือว่างานกระจายเท่ากันทุกวัน และไม่ใช่เป้าหมายที่ทางการกำหนด',
    ),
    ...(lastYear
      ? [
          describeLastYear(lastYear, budgetYear, isRunning),
          `อสม. เดิมคือผู้ที่มีชื่อในรายงานของปีงบประมาณ ${previousYear} ด้วย ส่วน อสม. ใหม่คือผู้ที่เพิ่งมีชื่อในรายงานของปีงบประมาณ ${budgetYear}`,
        ]
      : [`ไม่มีข้อมูลของปีงบประมาณ ${previousYear} ${total.yearOnYear ? 'ในพื้นที่ที่เลือก' : ''}ให้เทียบ`]),
    ...describeCitizensStatus(total, isRunning),
    'กราฟจำนวนประชาชนที่ อสม. แต่ละคนนับให้ ไม่รวม อสม. ที่ไม่ได้นับให้ประชาชน',
    ...when(
      years.filter((y) => y.counted > 0).length > 1,
      'แกนตั้งของกราฟแต่ละปีใช้มาตราส่วนต่างกัน จึงไม่ควรเทียบความสูงของแท่งข้ามปี',
    ),
    ...years
      .slice(1)
      .flatMap((y) =>
        when(
          y.unstated > 0,
          `ปีงบประมาณ ${y.budgetYear} มี อสม. ${formatCount(y.unstated)} คนที่ไม่ได้ระบุจำนวนประชาชน จึงไม่อยู่ในกราฟของปีนั้น`,
        ),
      ),
    ...(care
      ? [
          `จำนวนประชากรและผู้ที่อยู่ในความดูแลมาจากฐานข้อมูล อสม. (ทะเบียน 3 หมอ)${registryDate ? ` ข้อมูลวันที่ ${registryDate}` : ''} นับทุกวัย และใช้เป็นฐานเทียบเท่านั้น ไม่ใช่เป้าหมาย`,
          ...when(!isRunning, 'ทะเบียน 3 หมอเป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณที่เลือก'),
          'ทะเบียน 3 หมอยังไม่มีชื่อครบทุกคน สัดส่วนจึงเกินร้อยละ 100 ได้ โดยแถบจะหยุดที่ร้อยละ 100',
        ]
      : []),
    ...(reach
      ? [
          'ต้นทางไม่ได้ระบุว่านับคาร์บให้ผู้ใด จึงถือว่านับให้ผู้ที่อยู่ในความดูแลของ อสม. คนนั้น',
          ...when(
            reach.matched < total.volunteers,
            `จับคู่ อสม. กับทะเบียน 3 หมอได้ ${formatCount(reach.matched)} จาก ${formatCount(total.volunteers)} คน ยอดผู้ที่อยู่ในความดูแลจึงนับเฉพาะ อสม. กลุ่มนี้`,
          ),
          ...when(
            unstated > 0,
            `ยอดผู้ที่อยู่ในความดูแลซึ่งได้รับการนับคาร์บ ไม่รวมผลงานของ อสม. ${formatCount(unstated)} คนที่ไม่ได้ระบุจำนวนประชาชน`,
          ),
        ]
      : when(care !== null, 'ยังจับคู่ อสม. ของพื้นที่นี้กับทะเบียน 3 หมอไม่ได้ จึงไม่แสดงผู้ที่อยู่ในความดูแล')),
    ...when(
      (coverage?.leftOut ?? 0) > 0,
      `สัดส่วนของผู้ที่อยู่ในความดูแลไม่รวม อสม. ${formatCount(coverage?.leftOut ?? 0)} คนที่ข้อมูลไม่พอให้เทียบ`,
    ),
    ...when(
      care !== null && data.units.some((unit) => unit.villages.length > 0),
      'หมู่บ้านของ อสม. คือหมู่บ้านที่ผู้ที่อยู่ในความดูแลส่วนใหญ่อาศัยอยู่',
    ),
    ...when(
      placed.some((unit) => unit.withoutVillage.volunteers > 0),
      `จำนวนหมู่บ้านที่${isRunning ? 'ยัง' : ''}ไม่มี อสม. นับให้ประชาชน ไม่นับผลงานของ อสม. ที่ยังระบุหมู่บ้านไม่ได้`,
    ),
    ...when(
      reach !== null && unplaced.length > 0,
      `ยังระบุหมู่บ้านของ อสม. ไม่ได้ จึงไม่มีกราฟรายหมู่บ้านของ ${joinThaiList(unplaced.map((unit) => unit.name))}`,
    ),
    ...when(
      withoutUnit > 0,
      `อสม. ${formatCount(withoutUnit)} คนยังไม่ทราบหน่วยบริการ จึงไม่อยู่ในผลงานรายหน่วยบริการ`,
    ),
    ...when(
      withoutVolunteers.length > 0,
      `รายงานของปีงบประมาณ ${budgetYear} ไม่มีชื่อ อสม. ของ ${joinThaiList(withoutVolunteers)}`,
    ),
  ];
}
