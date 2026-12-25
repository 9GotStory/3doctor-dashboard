import type { ElderlySummaryResponse } from '@/types/api';
import { formatCount, formatDataDateTime } from '@/features/overview/format';
import { explainRegistry } from './priority';
import { countPeople, type ElderlyTotal } from './progress';

/** What a reader has to know before relying on the lists. Defects without a case stay out. */
export function buildNotes(
  total: ElderlyTotal,
  {
    updatedAt,
    registryStatus,
    registryUpdatedAt,
    budgetYear,
  }: Pick<
    ElderlySummaryResponse,
    'updatedAt' | 'registryStatus' | 'registryUpdatedAt' | 'budgetYear'
  >,
): string[] {
  const { quality, registry } = total;
  const repeats = [
    ...(quality.repeatedScreened > 0
      ? [`บัญชีที่คัดกรองแล้วมีชื่อซ้ำ ${formatCount(quality.repeatedScreened)} รายการ`]
      : []),
    ...(quality.repeatedWaiting > 0
      ? [`บัญชีรอคัดกรองมีชื่อซ้ำ ${formatCount(quality.repeatedWaiting)} รายการ`]
      : []),
    ...(quality.onBothLists > 0 ? [`มี ${formatCount(quality.onBothLists)} คนที่อยู่ในทั้งสองบัญชี`] : []),
  ];
  const listDate = formatDataDateTime(updatedAt);
  const registryDate = formatDataDateTime(registryUpdatedAt);
  return [
    ...(listDate ? [`ข้อมูลการคัดกรองปรับปรุงล่าสุดเมื่อ ${listDate}`] : []),
    `อายุนับจากปี พ.ศ. ${Number(budgetYear) - 1} ลบด้วยปีเกิดทั้งสองบัญชี`,
    'ผลของปีก่อนได้จากการเทียบชื่อ ตำบล และปีเกิดระหว่างสองปีงบประมาณ ผู้ที่ชื่อสะกดต่างกันหรือย้ายตำบลจึงแสดงว่าไม่มีผลของปีก่อน',
    ...(repeats.length > 0
      ? [
          `${repeats.join(' ')} ยอดรวม ${formatCount(countPeople(total))} คนจึงอาจสูงกว่าจำนวนคนจริงเล็กน้อย`,
        ]
      : []),
    ...(quality.withoutUnit > 0
      ? [
          `ผู้ที่คัดกรองแล้ว ${formatCount(quality.withoutUnit)} คนยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในรายชื่อของหน่วยบริการใด`,
        ]
      : []),
    ...(quality.riskWithoutDimension > 0
      ? [
          `ต้นทางสรุปว่ามีความเสี่ยง ${formatCount(quality.riskWithoutDimension)} คนโดยไม่ได้ระบุด้านที่พบ หน้านี้จึงนับเป็นผลปกติทุกด้าน`,
        ]
      : []),
    ...(quality.withoutDimensionResult > 0
      ? [`ผู้ที่คัดกรองแล้ว ${formatCount(quality.withoutDimensionResult)} คนมีบางด้านที่ไม่ทราบผล`]
      : []),
    ...(registry
      ? [
          `หมู่บ้านของผู้ที่คัดกรองแล้วและกลุ่มศักยภาพมาจากฐานข้อมูล อสม. (ทะเบียน 3 หมอ)${registryDate ? ` ซึ่งปรับปรุงล่าสุดเมื่อ ${registryDate}` : ''} โดยเทียบชื่อ ตำบล และปีเกิด ผู้สูงอายุ ${formatCount(countPeople(registry.unmatched))} คนยังเทียบกับฐานข้อมูลนี้ไม่ได้`,
          `ฐานข้อมูล อสม. มีผู้ที่อายุ 60 ปีขึ้นไป ${formatCount(registry.aged60)} คน ในจำนวนนี้ ${formatCount(registry.notListed)} คนไม่พบชื่อในบัญชีทั้งสอง`,
        ]
      : [`${explainRegistry(registryStatus)} จึงไม่ทราบกลุ่มศักยภาพ และไม่ทราบหมู่บ้านของผู้ที่คัดกรองแล้ว`]),
    'ผู้ใช้ระดับอำเภอเห็นรายชื่อของทุกหน่วยบริการ ส่วนผู้ใช้ของหน่วยบริการเห็นรายชื่อของหน่วยบริการตนเองเท่านั้น หน้านี้และไฟล์ Excel ไม่มีเลขประจำตัวประชาชน',
  ];
}
