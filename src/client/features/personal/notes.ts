import { VOLUNTEER_LOADS } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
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

/** A note, or none when its case is not there. */
const when = (applies: boolean, note: string) => (applies ? [note] : []);
const unlessBlank = (note: string) => when(note !== '', note);

/** What holds for every tab (ADR-0021). */
const getRegistryNotes = (ageYear: number) => [
  'ทะเบียนมีเฉพาะผู้ที่อยู่ในระบบ 3 หมอ ไม่ใช่ประชากรทั้งอำเภอ จำนวนและร้อยละจึงเป็นของผู้ที่อยู่ในทะเบียนเท่านั้น',
  'หน้านี้เปิดได้เฉพาะผู้ใช้ระดับอำเภอและอ่านได้อย่างเดียว หากพบข้อมูลที่ไม่ถูกต้อง ต้องแก้ไขในระบบ 3 หมอซึ่งเป็นต้นทาง',
  `อายุนับจากปี พ.ศ. ${ageYear} ลบด้วยปีเกิด จึงอาจต่างจากหน้าคัดกรองผู้สูงอายุ 1 ปี เพราะหน้านั้นนับจากปีที่เริ่มปีงบประมาณ`,
  'หน่วยบริการของแต่ละคนจัดตามหมู่บ้านที่อาศัยอยู่ หากไม่พบหมู่บ้านจึงใช้รหัสหน่วยบริการในทะเบียน',
];

const SMALL_GROUPS = `กลุ่มที่มีไม่ถึง ${SMALLEST_SHARE_BASE} รายแสดงเฉพาะจำนวน ไม่มีร้อยละและสี เพราะเพียงรายเดียวทำให้ร้อยละเปลี่ยนไปมาก`;

const LIVING_ALONE =
  '“อยู่คนเดียว” หมายถึงไม่มีผู้อื่นในทะเบียนที่มีบ้านเลขที่และหมู่เดียวกัน แต่อาจมีญาติที่ไม่ได้อยู่ในทะเบียนอาศัยอยู่ด้วย จึงควรใช้เป็นรายชื่อสำหรับตรวจสอบ ไม่ใช่ข้อสรุป';

const USABLE_PHONE = 'เบอร์โทรศัพท์นับเฉพาะเบอร์ที่ใช้ได้ คือเลข 10 หลักที่ขึ้นต้นด้วย 0';

const DISEASE = 'ข้อมูลโรคประจำตัวใช้บอกความชุกของโรคไม่ได้ เพราะทะเบียนไม่ได้แยกผู้ที่ไม่มีโรคออกจากผู้ที่ยังไม่ได้บันทึก';

const NO_OSK = 'บ้านที่ไม่มีบันทึกสมาชิก อสค. อาจไม่มีสมาชิกจริงหรือยังไม่ได้บันทึก';

export function buildVulnerableNotes(data: PersonalVulnerableResponse): string[] {
  const { ageYear, district, units, unitsWithFewOsk, aged60Living, aged60HomesWithChildrenOnly } =
    data;
  const hasDependents = countDependents(district) > 0;
  return [
    ...getRegistryNotes(ageYear),
    LIVING_ALONE,
    ...when(
      district.aged60 > 0,
      '“อยู่กับผู้สูงอายุด้วยกัน” หมายถึงทุกคนในบ้านมีอายุ 60 ปีขึ้นไป ส่วน “อยู่กับคนวัยอื่น” หมายถึงมีผู้ที่มีอายุต่ำกว่า 60 ปีหรือไม่ทราบอายุอยู่ด้วย',
    ),
    ...when(
      aged60Living.unknown > 0,
      `การอยู่อาศัยไม่รวมผู้สูงอายุ ${formatCount(aged60Living.unknown)} คนที่ทะเบียนไม่มีบ้านเลขที่หรือหมู่ที่ใช้ได้`,
    ),
    ...when(
      aged60HomesWithChildrenOnly > 0,
      `มีบ้าน ${formatCount(aged60HomesWithChildrenOnly)} หลังที่ผู้สูงอายุอยู่กับเด็กอายุต่ำกว่า 15 ปี โดยไม่มีผู้ที่มีอายุ 15 ถึง 59 ปีอยู่ด้วย`,
    ),
    'บ้านหนึ่งหลังคือผู้ที่มีตำบล หมู่ และบ้านเลขที่เดียวกัน ไม่นับผู้ที่ไม่มีบ้านเลขที่ หรือมีบ้านเลขที่เป็น 0 หรือ 999',
    ...when(hasDependents, 'บ้านที่ “มีเฉพาะผู้สูงอายุหรือเด็ก” คือบ้านที่ไม่มีผู้ที่มีอายุ 15 ถึง 59 ปีในทะเบียน'),
    ...when(
      hasDependents && district.dependentHomes === 0,
      `ทะเบียนไม่มีบ้านเลขที่ที่ใช้ได้ของ${DEPENDENTS} จึงไม่แสดงบ้านที่อยู่อาศัย`,
    ),
    `อสค. คืออาสาสมัครประจำครอบครัว ${NO_OSK}`,
    ...when(
      unitsWithFewOsk > 0,
      `หน่วยบริการ ${formatCount(unitsWithFewOsk)} แห่งแทบไม่มีบันทึกสมาชิก อสค. ซึ่งอาจหมายถึงยังไม่ได้บันทึก ไม่ใช่ไม่มีผู้ดูแล`,
    ),
    'หมอ 3 คนคือ หมอคนที่ 1 (อสม.) หมอคนที่ 2 (รพ.สต.) และหมอคนที่ 3 (รพ.)',
    DISEASE,
    USABLE_PHONE,
    ...unlessBlank(describeAssessment(units)),
    'ร้อยละของผู้สูงอายุนับเฉพาะผู้ที่ติดบ้านหรือติดเตียงซึ่งมีอายุ 60 ปีขึ้นไป ส่วนจำนวนคนนับทุกอายุ',
    SMALL_GROUPS,
    'ตัวเลขทุกช่องในตารางสรุปเป็นจำนวนคน',
    'ไฟล์ Excel จากแท็บนี้มีเฉพาะยอดรวม ไม่มีชื่อ ที่อยู่ เบอร์โทรศัพท์ และเลขประจำตัวประชาชน',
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
    'ไม่ควรนำจำนวนคนในทะเบียนไปเทียบกันในฐานะจำนวนประชากรของหน่วยบริการ เพราะแต่ละแห่งขึ้นทะเบียนไม่เท่ากัน',
    ...when(
      isUnevenlyRegistered(getUnitAges(data)),
      'สัดส่วนอายุของแต่ละหน่วยบริการต่างกันมาก ซึ่งน่าจะเกิดจากการขึ้นทะเบียนที่ไม่เท่ากัน มากกว่าโครงสร้างประชากรที่ต่างกันจริง',
    ),
    'แกนตั้งของโครงสร้างอายุคือช่วงอายุ (ปี) และแกนนอนคือจำนวนคน',
    ...when(
      unknownAge > 0,
      `ผู้ที่ไม่มีปีเกิดที่ใช้ได้ ${formatCount(unknownAge)} คนไม่อยู่ในแผนภูมิและไม่นับในสัดส่วนของกลุ่มอายุ`,
    ),
    ...when(
      unstated > 0,
      `ผู้ที่ไม่ระบุเพศ ${formatCount(unstated)} คนไม่อยู่ในแผนภูมิโครงสร้างอายุ แต่นับรวมในจำนวนและสัดส่วนอื่น`,
    ),
    'การจัดกลุ่มผู้สูงอายุหมายถึงการระบุว่าเป็นกลุ่มติดสังคม ติดบ้าน หรือติดเตียง ผู้ที่มีค่าเป็น “ไม่ระบุ / ไม่ใช่ผู้สูงอายุ” นับว่ายังไม่ได้จัดกลุ่ม',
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
      `ไม่มีเกณฑ์กำหนดว่า อสม. หนึ่งคนควรดูแลกี่คน แท่งสีเข้มซึ่งเริ่มที่ ${people30.from} คนและ ${households15.from} หลังคาเรือนจึงใช้เปรียบเทียบเท่านั้น ไม่ได้ใช้ประเมิน อสม.`,
    ),
    ...when(
      withLoad.dependents2 > 0,
      `อสม. ${formatCount(withLoad.dependents2)} คน${LOAD_NAMES.dependents2}`,
    ),
    // Definitions of an อสม. and of their households (ADR-0021, decisions 4 and 8)
    'อสม. หนึ่งคนหมายถึงชื่อหมอคนที่ 1 หนึ่งชื่อในตำบลหนึ่ง ผู้ที่มีชื่อเดียวกันในตำบลเดียวกันจึงนับเป็นคนเดียว และ อสม. ที่ดูแลประชากรในสองตำบลนับเป็นสองคน',
    'หน่วยบริการของ อสม. คือหน่วยบริการที่ประชากรส่วนใหญ่ในความดูแลอาศัยอยู่',
    'หลังคาเรือนนับจากบ้านเลขที่และหมู่ที่ไม่ซ้ำกันในทะเบียน ไม่รวมบ้านที่ไม่มีบ้านเลขที่ มีบ้านเลขที่เป็น 0 หรือ 999 หรือไม่ระบุหมู่',
    ...when(
      total > 0,
      'อายุของ อสม. ได้จากการจับคู่คำนำหน้า ชื่อ และนามสกุลของหมอคนที่ 1 กับประชากรในตำบลเดียวกัน เพราะระบบต้นทางไม่ได้ส่งวันเกิดของ อสม. มาโดยตรง',
    ),
    ...when(
      unknownAge > 0,
      `ไม่ทราบอายุของ อสม. ${formatCount(unknownAge)} คน เพราะไม่พบชื่อที่ตรงกัน พบผู้ที่ชื่อตรงกันแต่อายุต่างกัน หรือไม่มีปีเกิดที่ใช้ได้ จึงไม่นับในสัดส่วน`,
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
    'แถบเต็มความกว้างหมายถึง 100%',
    ...unlessBlank(describeUneven(rows)),
    'ในตารางรายหน่วยบริการ การจัดกลุ่มคิดจากผู้ที่มีอายุ 60 ถึง 64 ปี และ อสค. คิดจากจำนวนบ้านในทะเบียน ช่องอื่นคิดจากประชากรทุกคนของหน่วยบริการในทะเบียน',
    NO_OSK,
    ...when(
      cells.some((cell) => cell.filters !== null),
      'ตัวเลขที่ขีดเส้นใต้เปิดรายชื่อได้',
    ),
    ...when(
      cells.some((cell) => cell.base === 0),
      'เครื่องหมาย – หมายถึงไม่มีผู้ที่มีอายุในช่วงนั้น หรือไม่มีบ้านที่นับได้',
    ),
    SMALL_GROUPS,
  ];
}

export const buildListNotes = (ageYear: number): string[] => [
  ...getRegistryNotes(ageYear),
  'เลขประจำตัวประชาชนในรายชื่อปิดบังไว้บางส่วน เลขเต็มอยู่ในรายละเอียดของแต่ละคน',
  '“จัดตามหมู่บ้าน” หมายถึงทะเบียนไม่มีรหัสหน่วยบริการของผู้นั้น หรือมีรหัสไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้าน หน้านี้จึงใช้หน่วยบริการที่ดูแลหมู่บ้าน',
  LIVING_ALONE,
  'ไฟล์สรุปยอดมีเฉพาะจำนวนคนรายหน่วยบริการและรายหมู่บ้านตามตัวกรองที่ใช้อยู่ ไม่มีชื่อ ที่อยู่ เบอร์โทรศัพท์ หรือเลขประจำตัวประชาชน',
];
