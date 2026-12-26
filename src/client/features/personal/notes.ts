import { VOLUNTEER_LOADS } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { when } from '@/features/report/when';
import type {
  PersonalCompletenessResponse,
  PersonalDoctorsResponse,
  PersonalPopulationResponse,
  PersonalVulnerableResponse,
} from '@/types/api';
import { getCautions } from './cautions';
import { describeUneven, getMissingRows } from './completeness';
import {
  describeConcentration,
  describeFewPeople,
  describeManyPeople,
  LOAD_NAMES,
} from './doctors';
import {
  countChildren,
  describeChildren,
  describeNewlyOld,
  describeUnder60,
  getUnitAges,
  isUnevenlyRegistered,
} from './population';
import { countDependents, DEPENDENTS, describeAssessment, SMALLEST_SHARE_BASE } from './vulnerable';

const unlessBlank = (note: string) => when(note !== '', note);

/** What holds for every tab (ADR-0021). */
const getRegistryNotes = (ageYear: number) => [
  'ทะเบียนมีเฉพาะผู้ที่อยู่ในระบบ 3 หมอ ไม่ใช่ประชากรทั้งอำเภอ',
  'หากพบข้อมูลที่ไม่ถูกต้อง ให้แก้ไขในระบบ 3 หมอ หน้านี้เปิดได้เฉพาะผู้ใช้ระดับอำเภอ',
  `อายุนับจากปี พ.ศ. ${ageYear} ลบด้วยปีเกิด จึงอาจต่างจากหน้าคัดกรองผู้สูงอายุ 1 ปี`,
  'หน่วยบริการจัดตามหมู่บ้านที่อาศัยอยู่ หากไม่พบหมู่บ้านจึงใช้รหัสในทะเบียน',
];

const SMALL_GROUPS = `กลุ่มที่มีไม่ถึง ${SMALLEST_SHARE_BASE} รายแสดงเฉพาะจำนวน เพราะรายเดียวก็ทำให้ร้อยละเปลี่ยนมาก`;

const LIVING_ALONE =
  '“อยู่คนเดียว” คือไม่มีผู้อื่นในทะเบียนที่มีตำบล หมู่ และบ้านเลขที่เดียวกัน แต่อาจมีญาติที่ไม่ได้อยู่ในทะเบียน จึงควรตรวจสอบก่อนใช้';

const USABLE_PHONE = 'เบอร์โทรศัพท์ที่ใช้ได้คือเลข 10 หลักที่ขึ้นต้นด้วย 0';

const DISEASE = 'ข้อมูลโรคประจำตัวใช้บอกความชุกของโรคไม่ได้ เพราะผู้ที่ไม่มีบันทึกอาจป่วยอยู่ก็ได้';

const NO_OSK = 'บ้านที่ไม่มีบันทึก อสค. อาจไม่มี อสค. จริงหรือยังไม่ได้บันทึก';

export function buildVulnerableNotes(data: PersonalVulnerableResponse): string[] {
  const { ageYear, district, units, unitsWithFewOsk, aged60Living, aged60HomesWithChildrenOnly } =
    data;
  const hasDependents = countDependents(district) > 0;
  return [
    ...getRegistryNotes(ageYear),
    LIVING_ALONE,
    ...when(
      district.aged60 > 0,
      '“อยู่กับผู้สูงอายุด้วยกัน” คือทุกคนในบ้านมีอายุ 60 ปีขึ้นไป ส่วน “อยู่กับคนวัยอื่น” รวมบ้านที่มีผู้ไม่ทราบอายุด้วย',
    ),
    ...when(
      aged60Living.unknown > 0,
      `การอยู่อาศัยไม่รวมผู้สูงอายุ ${formatCount(aged60Living.unknown)} คนที่ทะเบียนไม่มีบ้านเลขที่หรือหมู่ที่ใช้ได้`,
    ),
    ...when(
      aged60HomesWithChildrenOnly > 0,
      `มีบ้าน ${formatCount(aged60HomesWithChildrenOnly)} หลังที่ผู้สูงอายุอยู่กับเด็กอายุต่ำกว่า 15 ปีเท่านั้น`,
    ),
    'บ้านหนึ่งหลังคือตำบล หมู่ และบ้านเลขที่เดียวกัน ไม่นับผู้ที่ไม่มีบ้านเลขที่หรือมีเลขเป็น 0 หรือ 999',
    ...when(hasDependents, 'บ้านที่ “มีเฉพาะผู้สูงอายุหรือเด็ก” คือไม่มีผู้ที่มีอายุ 15 ถึง 59 ปีในทะเบียน'),
    ...when(
      hasDependents && district.dependentHomes === 0,
      `ทะเบียนไม่มีบ้านเลขที่ที่ใช้ได้ของ${DEPENDENTS} จึงไม่แสดงบ้านที่อยู่อาศัย`,
    ),
    `อสค. คืออาสาสมัครประจำครอบครัว ${NO_OSK}`,
    ...when(
      unitsWithFewOsk > 0,
      `หน่วยบริการ ${formatCount(unitsWithFewOsk)} แห่งแทบไม่มีบันทึก อสค. ซึ่งอาจเป็นเพราะยังไม่ได้บันทึก ไม่ใช่ไม่มีผู้ดูแล`,
    ),
    'หมอ 3 คนคือ หมอคนที่ 1 (อสม.) หมอคนที่ 2 (รพ.สต.) และหมอคนที่ 3 (รพ.)',
    DISEASE,
    USABLE_PHONE,
    ...unlessBlank(describeAssessment(units)),
    'ร้อยละของผู้ที่ติดบ้านหรือติดเตียงนับเฉพาะอายุ 60 ปีขึ้นไป ส่วนจำนวนคนนับทุกอายุ',
    SMALL_GROUPS,
    'ไฟล์ Excel มีเฉพาะยอดรวม ไม่มีข้อมูลรายบุคคล',
  ];
}

export function buildPopulationNotes(data: PersonalPopulationResponse): string[] {
  const { ageYear, unknownAge, ageBands, withoutHousehold, under60WithGroup } = data;
  const unstated = ageBands.reduce((total, band) => total + band.unstated, 0);
  // Left out of every household measure (ADR-0021, decision 4)
  const { blankHouseNumber, placeholderHouseNumber, noVillage } = withoutHousehold;
  const reasons = [
    { people: blankHouseNumber, reason: 'ไม่มีบ้านเลขที่' },
    { people: placeholderHouseNumber, reason: 'มีบ้านเลขที่เป็น 0 หรือ 999' },
    { people: noVillage, reason: 'ไม่ระบุหมู่' },
  ].filter(({ people }) => people > 0);
  return [
    ...getRegistryNotes(ageYear),
    describeChildren(countChildren(data)),
    'ไม่ควรเทียบจำนวนประชากรระหว่างหน่วยบริการ เพราะแต่ละแห่งขึ้นทะเบียนไม่เท่ากัน',
    ...when(
      isUnevenlyRegistered(getUnitAges(data)),
      'สัดส่วนอายุของแต่ละหน่วยบริการที่ต่างกันมากน่าจะเกิดจากการขึ้นทะเบียนที่ไม่เท่ากัน',
    ),
    ...when(
      unknownAge > 0,
      `ผู้ที่ไม่มีปีเกิดที่ใช้ได้ ${formatCount(unknownAge)} คนไม่อยู่ในกราฟและไม่นับในสัดส่วนของกลุ่มอายุ`,
    ),
    ...when(
      unstated > 0,
      `ผู้ที่ไม่ระบุเพศ ${formatCount(unstated)} คนไม่อยู่ในกราฟโครงสร้างอายุ แต่นับในยอดอื่น`,
    ),
    'ผู้สูงอายุแบ่งเป็นกลุ่มติดสังคม ติดบ้าน และติดเตียง ค่า “ไม่ระบุ / ไม่ใช่ผู้สูงอายุ” นับว่ายังไม่ได้จัดกลุ่ม',
    ...unlessBlank(describeNewlyOld(data)),
    ...unlessBlank(describeUnder60(under60WithGroup)),
    ...when(
      reasons.length > 0,
      `ตัวเลขเรื่องบ้านและการอยู่คนเดียวในแท็บกลุ่มเปราะบางไม่รวมผู้ที่${joinThaiList(
        reasons.map(({ people, reason }) => `${reason} จำนวน ${formatCount(people)} คน`),
      )}`,
    ),
    SMALL_GROUPS,
  ];
}

export function buildDoctorsNotes(data: PersonalDoctorsResponse): string[] {
  const { total, unknownAge, withLoad } = data.volunteers;
  const { people30, households15 } = VOLUNTEER_LOADS;
  return [
    ...getRegistryNotes(data.ageYear),
    ...unlessBlank(describeConcentration(data)),
    ...when(
      total > 0,
      `ไม่มีเกณฑ์ว่า อสม. หนึ่งคนควรดูแลกี่คน แท่งสีเข้มตั้งแต่ ${people30.from} คนและ ${households15.from} หลังคาเรือนใช้เปรียบเทียบเท่านั้น ไม่ได้ใช้ประเมิน อสม.`,
    ),
    ...when(
      withLoad.dependents2 > 0,
      `อสม. ${formatCount(withLoad.dependents2)} คน${LOAD_NAMES.dependents2}`,
    ),
    // Definitions of an อสม. and of their households (ADR-0021, decisions 4 and 8)
    'อสม. นับตามชื่อหมอคนที่ 1 ในแต่ละตำบล ชื่อซ้ำในตำบลเดียวกันจึงนับเป็นคนเดียว และผู้ที่ดูแลสองตำบลนับเป็นสองคน',
    'หน่วยบริการของ อสม. คือแห่งที่มีผู้ที่อยู่ในความดูแลมากที่สุด',
    'หลังคาเรือนนับจากบ้านเลขที่และหมู่ที่ไม่ซ้ำกัน ไม่นับผู้ที่ไม่มีบ้านเลขที่ มีเลขเป็น 0 หรือ 999 หรือไม่ระบุหมู่',
    ...when(
      total > 0,
      'อายุของ อสม. ได้จากการจับคู่ชื่อกับประชากรในตำบลเดียวกัน เพราะต้นทางไม่ได้ส่งวันเกิดของ อสม. มา',
    ),
    ...when(
      unknownAge > 0,
      `ไม่ทราบอายุของ อสม. ${formatCount(unknownAge)} คน เพราะจับคู่ชื่อหรือปีเกิดไม่ได้ จึงไม่นับในสัดส่วน`,
    ),
    ...unlessBlank(describeManyPeople(data)),
    ...unlessBlank(describeFewPeople(data)),
    SMALL_GROUPS,
  ];
}

export function buildCompletenessNotes(data: PersonalCompletenessResponse): string[] {
  const { district, cautions } = data;
  const rows = getMissingRows(data);
  const cells = rows.flatMap((row) => row.cells);
  const { recorded: usable } = district.phone;
  return [
    ...getRegistryNotes(data.ageYear),
    ...getCautions(data),
    `ช่องโรคประจำตัวนับผู้ที่มีบันทึกโรคอย่างน้อย 1 โรค ${DISEASE}`,
    USABLE_PHONE,
    ...when(
      cautions.phonesOnRecord > usable,
      `ประชากร ${formatCount(cautions.phonesOnRecord)} คนมีเบอร์โทรศัพท์ในทะเบียน แต่${usable > 0 ? `ใช้ได้เพียง ${formatCount(usable)} คน` : 'ไม่มีเบอร์ที่ใช้ได้'}`,
    ),
    ...unlessBlank(describeUneven(rows)),
    'ในตารางรายหน่วยบริการ การจัดกลุ่มคิดจากผู้ที่มีอายุ 60 ถึง 64 ปี อสค. คิดจากจำนวนบ้าน และช่องอื่นคิดจากประชากรทุกคนในทะเบียน',
    NO_OSK,
    ...when(
      cells.some((cell) => cell.base === 0),
      'เครื่องหมาย – คือไม่มีผู้ที่มีอายุในช่วงนั้นหรือไม่มีบ้านที่นับได้',
    ),
    SMALL_GROUPS,
  ];
}

export const buildListNotes = (ageYear: number): string[] => [
  ...getRegistryNotes(ageYear),
  'รายชื่อแสดงเลขประจำตัวประชาชนบางส่วน เลขเต็มอยู่ในรายละเอียดของแต่ละคน',
  '“จัดตามหมู่บ้าน” คือผู้ที่ไม่มีรหัสหน่วยบริการ หรือมีรหัสไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน',
  LIVING_ALONE,
  'ไฟล์สรุปยอดมีเฉพาะจำนวนคนตามตัวกรองที่ใช้อยู่ ไม่มีข้อมูลรายบุคคล',
];
