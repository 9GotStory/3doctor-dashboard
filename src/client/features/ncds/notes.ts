import { readCitizensScreened, readNcdsItems } from '@shared/index';
import { formatCount, formatDataDateTime, joinThaiList } from '@/features/overview/format';
import { PACE_NOTE } from '@/features/report/pace-legend';
import {
  aged35Plus,
  buildCoverageBands,
  buildLoadBands,
  groupBySex,
  type CareByRecord,
} from './care';
import { buildCitizensBins, hasColumns, type CitizenCounts } from './citizens';
import { describeLastYear, type NcdsLastYear } from './progress';
import type { NcdsRecord } from './types';
import type { UnitProgress } from './units';

/** One อสม. moves the share of a smaller group by more than ten points. */
const SMALL_GROUP = 10;
/** Place of สร้าง อสค. in `NCDS_STATUS_COLUMNS`. */
const OSK_ITEM = 3;

interface NotesInput {
  records: readonly NcdsRecord[];
  units: readonly UnitProgress[];
  /** อสม. whose service unit is unknown. */
  withoutUnit: number;
  citizens: CitizenCounts;
  /** `null` = no data for that year; `undefined` = not loaded, which the header says. */
  lastYear: NcdsLastYear | null | undefined;
  /** `null` when ฐานข้อมูล อสม. is empty or could not be loaded. */
  careOf: CareByRecord | null;
  isCareEmpty: boolean;
  registryUpdatedAt: string | null;
  budgetYear: string;
  isRunning: boolean;
}

const when = (applies: boolean, note: string) => (applies ? [note] : []);

/** What a reader has to know before relying on the page. Notes without a case stay out. */
export function buildNotes(input: NotesInput): string[] {
  const { records, units, withoutUnit, citizens, lastYear, budgetYear, isRunning } = input;
  if (records.length === 0) return [];
  const previousYear = Number(budgetYear) - 1;
  const { groups, unknown } = groupBySex(records);

  return [
    'งาน NCDs มี 6 รายการ คือ การคัดกรองตนเองและงานตาม 5 บทบาท',
    `อสม. แต่ละคนอยู่ในขั้นเดียว ตามงานแรกที่${isRunning ? 'ยังไม่ทำ' : 'ไม่ได้ทำ'} โดยเรียงจากคัดกรองตนเอง คัดกรองประชาชน ให้คำแนะนำ และงานที่เหลือ ส่วนผู้ที่ไม่มีผลงานเลยอยู่ในขั้น${isRunning ? 'ยังไม่เริ่มงาน' : 'ไม่ได้เริ่มงาน'}`,
    ...when(isRunning, PACE_NOTE),
    ...(lastYear ? [describeLastYear(lastYear, budgetYear, isRunning)] : []),
    ...when(lastYear === null, `ไม่มีข้อมูลของปีงบประมาณ ${previousYear} ให้เทียบ`),
    ...(groups.length > 0
      ? [
          `เพศของ อสม. ดูจากคำนำหน้าชื่อ${unknown > 0 ? ` กราฟตามเพศจึงไม่รวม อสม. ${formatCount(unknown)} คนที่คำนำหน้าชื่อไม่ได้บอกเพศ` : ''}`,
        ]
      : ['คำนำหน้าชื่อของ อสม. ไม่ได้บอกเพศ จึงไม่แสดงกราฟตามเพศ']),
    ...when(
      hasColumns(buildCitizensBins(citizens, lastYear?.citizens ?? null)),
      `กราฟจำนวนประชาชนที่ อสม. แต่ละคนคัดกรอง ไม่รวม อสม. ที่${isRunning ? 'ยังไม่คัดกรอง' : 'ไม่ได้คัดกรอง'}ประชาชน`,
    ),
    ...[
      { year: budgetYear, count: citizens.unstated },
      { year: previousYear, count: lastYear?.citizens.unstated ?? 0 },
    ].flatMap(({ year, count }) =>
      when(
        count > 0,
        `ปีงบประมาณ ${year} มี อสม. ${formatCount(count)} คนที่คัดกรองประชาชนแล้ว แต่ข้อมูลไม่ได้ระบุจำนวน จึงไม่อยู่ในกราฟของปีนั้น`,
      ),
    ),
    ...buildCareNotes(input),
    ...when(
      units.length > 1,
      `กราฟรายหน่วยบริการเรียงจากหน่วยที่มีสัดส่วน อสม. ที่${isRunning ? 'ยังไม่เริ่มงาน' : 'ไม่ได้เริ่มงาน'}มากที่สุด ส่วนตารางงานทั้ง 6 รายการเรียงจากหน่วยที่คืบหน้าน้อยที่สุด`,
    ),
    ...when(
      withoutUnit > 0,
      `อสม. ${formatCount(withoutUnit)} คนยังไม่ทราบหน่วยบริการ จึงไม่อยู่ในผลงานรายหน่วยบริการ`,
    ),
  ];
}

/** Where the people in care come from, and whom the figures about them leave out. */
function buildCareNotes({
  records,
  units,
  careOf,
  isCareEmpty,
  registryUpdatedAt,
  citizens,
  lastYear,
  isRunning,
}: NotesInput): string[] {
  const source =
    'ฐานข้อมูล อสม. คือข้อมูลหมอคนที่ 1 ในทะเบียน 3 หมอ ซึ่งบอกว่า อสม. แต่ละคนดูแลใคร และคนเหล่านั้นอาศัยอยู่หมู่บ้านใด';
  const hidden = 'จึงไม่แสดงกราฟที่ใช้จำนวนผู้ที่อยู่ในความดูแลและกราฟรายหมู่บ้าน';
  if (!careOf) {
    return [source, ...when(isCareEmpty, `ฐานข้อมูล อสม. ยังไม่มีข้อมูลของพื้นที่นี้ ${hidden}`)];
  }
  const matched = records.filter((record) => careOf.get(record));
  if (matched.length === 0) {
    return [source, `ยังจับคู่ อสม. ของพื้นที่นี้กับฐานข้อมูล อสม. ไม่ได้ ${hidden}`];
  }

  const date = formatDataDateTime(registryUpdatedAt);
  const unstated = matched.filter((record) => {
    const care = careOf.get(record);
    return care && aged35Plus(care) > 0 && readCitizensScreened(record) === null;
  }).length;
  // Without a column the section says why, and draws neither of its charts
  const hasChart = hasColumns(buildCitizensBins(citizens, lastYear?.citizens ?? null));
  const coverage = hasChart ? buildCoverageBands(records, careOf, isRunning) : undefined;
  const unmatchedUnits = units.filter((unit) => !unit.records.some((r) => careOf.get(r)));
  return [
    `${source}${date ? ` ข้อมูลวันที่ ${date}` : ''}`,
    ...when(!isRunning, 'ฐานข้อมูล อสม. เป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณที่เลือก'),
    matched.length < records.length
      ? `จับคู่ อสม. กับฐานข้อมูลนี้ได้ ${formatCount(matched.length)} จาก ${formatCount(records.length)} คน อีก ${formatCount(records.length - matched.length)} คนจึงไม่อยู่ในการเทียบกับผู้ที่อยู่ในความดูแล แต่ยังนับรวมในยอดอื่นทุกยอด`
      : 'จับคู่ อสม. กับฐานข้อมูลนี้ได้ครบทุกคน',
    'การเทียบจำนวนประชาชนที่คัดกรอง นับเฉพาะผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล',
    'ต้นทางไม่ได้ระบุว่าคัดกรองผู้ใด สัดส่วนที่คัดกรองจึงเกิน 100% ได้ โดยแถบจะหยุดที่ 100%',
    ...when(
      unstated > 0,
      `การเทียบจำนวนประชาชนที่คัดกรองไม่รวม อสม. ${formatCount(unstated)} คนที่ข้อมูลไม่ได้ระบุจำนวนประชาชน`,
    ),
    ...when(coverage === null, 'ข้อมูลไม่พอให้เทียบกับผู้ที่อยู่ในความดูแล จึงไม่แสดงกราฟสัดส่วนที่คัดกรองแล้ว'),
    ...when(
      (coverage?.leftOut ?? 0) > 0,
      `กราฟสัดส่วนที่คัดกรองแล้วไม่รวม อสม. ${formatCount(coverage?.leftOut ?? 0)} คนที่ข้อมูลไม่พอให้เทียบ`,
    ),
    'ผู้มีโรคเรื้อรัง ผู้สูงอายุติดบ้านหรือติดเตียง และสมาชิก อสค. นับตามที่บันทึกไว้ในฐานข้อมูล อสม.',
    ...when(
      matched.some((r) => (careOf.get(r)?.oskMembers ?? 0) > 0 && !readNcdsItems(r)[OSK_ITEM]),
      `อสม. ที่ดูแลสมาชิก อสค. อาจสร้าง อสค. แล้ว แต่${isRunning ? 'ยัง' : ''}ไม่ได้บันทึกในระบบ 3 หมอ`,
    ),
    ...when(
      buildLoadBands(records, careOf).some((b) => b.volunteers > 0 && b.volunteers < SMALL_GROUP),
      `กลุ่มที่มี อสม. ไม่ถึง ${SMALL_GROUP} คน ไม่ควรนำสัดส่วนไปเทียบกับกลุ่มอื่น`,
    ),
    'หมู่บ้านของ อสม. คือหมู่บ้านที่ผู้ที่อยู่ในความดูแลส่วนใหญ่อาศัยอยู่',
    ...when(
      unmatchedUnits.length > 0,
      `ยังจับคู่ อสม. กับฐานข้อมูล อสม. ไม่ได้ จึงไม่มีกราฟรายหมู่บ้านของ ${joinThaiList(unmatchedUnits.map((u) => u.name))}`,
    ),
  ];
}
