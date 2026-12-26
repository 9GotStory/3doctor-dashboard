import { AGED60_WITHOUT_GROUP_FILTER } from '@shared/index';
import { describeShare, formatCount, joinThaiList, padStart } from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import { describeChildren } from './population';
import {
  COUNTED,
  DEPENDENTS,
  findSpread,
  getUnitName,
  joinUnitNames,
  SMALLEST_SHARE_BASE,
  sum,
  type ListFilters,
} from './vulnerable';

type Completeness = PersonalCompletenessResponse;
type Fields = Completeness['district'];
type FieldKey = keyof Fields;
type Unit = Completeness['units'][number];

/** `null` when the base is too small for a share. */
const getShare = (part: number, base: number) =>
  base < SMALLEST_SHARE_BASE ? null : (part / base) * 100;

const FIELD_NAMES = {
  unitCode: 'รหัสหน่วยบริการ',
  doctor1: 'หมอคนที่ 1 (อสม.)',
  doctor2: 'หมอคนที่ 2 (รพ.สต.)',
  doctor3: 'หมอคนที่ 3 (รพ.)',
  group60To64: 'การจัดกลุ่มผู้ที่มีอายุ 60 ถึง 64 ปี',
  group65Up: 'การจัดกลุ่มผู้ที่มีอายุ 65 ปีขึ้นไป',
  phone: 'เบอร์โทรศัพท์ที่ใช้ได้',
  disease: 'โรคประจำตัว',
  // `homesWithOsk` is not here: a home without an อสค. member may be recorded in full
} as const satisfies Partial<Record<FieldKey, string>>;

export interface FieldShare {
  code: string;
  name: string;
  recorded: number;
  base: number;
  percent: number | null;
}

/** From the most complete field down, then those that too few people should have. */
export const getFieldShares = ({ district }: Completeness): FieldShare[] =>
  (Object.keys(FIELD_NAMES) as (keyof typeof FIELD_NAMES)[])
    .filter((key) => district[key].base > 0)
    .map((key) => {
      const { recorded, base } = district[key];
      return {
        code: key,
        name: FIELD_NAMES[key],
        recorded,
        base,
        percent: getShare(recorded, base),
      };
    })
    .toSorted(
      (a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name, 'th'),
    );

/** Never as how common a disease is: the registry cannot tell (ADR-0021, decision 10). */
export function describeFields(data: Completeness): string {
  const shares = getFieldShares(data).flatMap(({ name, percent }) =>
    percent === null ? [] : [{ name, share: describeShare(percent) }],
  );
  const [first, last] = [shares[0], shares.at(-1)];
  const parts: string[] = [];
  if (!first || !last) parts.push('ทะเบียนมีคนน้อยเกินกว่าจะบอกความครบถ้วนเป็นร้อยละ');
  else if (first.share === last.share) {
    parts.push(`ข้อมูลทุกช่องมีบันทึกไว้${padStart(first.share)} เท่ากัน`);
  } else {
    const nameAll = ({ share }: typeof first) =>
      joinThaiList(shares.filter((field) => field.share === share).map((field) => field.name));
    parts.push(
      `ช่องที่มีข้อมูลครบมากที่สุดคือ${nameAll(first)} ซึ่งมีข้อมูล${first.share}`,
      `ส่วนช่องที่ขาดข้อมูลมากที่สุดคือ${nameAll(last)} ซึ่งมีข้อมูลเพียง${last.share}`,
    );
  }
  const { disease, phone } = data.district;
  const withoutDisease = disease.base - disease.recorded;
  if (withoutDisease > 0) {
    const share = getShare(withoutDisease, disease.base);
    parts.push(
      `ประชากรในทะเบียน${share === null ? ` ${formatCount(withoutDisease)} คน` : describeShare(share)} ไม่มีบันทึกโรคประจำตัว ตัวเลขโรคในทะเบียนนี้จึงใช้บอกความชุกของโรคไม่ได้`,
    );
  }
  const { phonesOnRecord } = data.cautions;
  if (phonesOnRecord > phone.recorded) {
    parts.push(
      `เบอร์โทรศัพท์มีบันทึกไว้ ${formatCount(phonesOnRecord)} คน แต่${phone.recorded > 0 ? `ใช้ได้เพียง ${formatCount(phone.recorded)} คน` : 'ไม่มีเบอร์ที่ใช้ได้'}`,
    );
  }
  return parts.join(' ');
}

interface Column {
  field: FieldKey;
  /** What a unit lacks. */
  missing: string;
  /** What it should record, for a sentence. */
  name: string;
  counter: 'คน' | 'หลัง';
  /** `null`: the list has no filter for these people. */
  filters: ListFilters | null;
}

/** The columns that open a list come first. */
export const COLUMNS: readonly Column[] = [
  {
    field: 'unitCode',
    missing: 'ไม่มีรหัสหน่วยบริการ',
    name: 'รหัสหน่วยบริการ',
    counter: 'คน',
    filters: { noHospcode: '1' },
  },
  {
    field: 'doctor2',
    missing: 'ไม่มีหมอคนที่ 2',
    name: 'หมอคนที่ 2',
    counter: 'คน',
    filters: { doctorGap: 'missing_doctor2' },
  },
  {
    field: 'doctor3',
    missing: 'ไม่มีหมอคนที่ 3',
    name: 'หมอคนที่ 3',
    counter: 'คน',
    filters: { doctorGap: 'missing_doctor3' },
  },
  {
    field: 'group60To64',
    missing: 'อายุ 60 ถึง 64 ปีที่ยังไม่ได้จัดกลุ่ม',
    name: 'การจัดกลุ่มผู้ที่มีอายุ 60 ถึง 64 ปี',
    counter: 'คน',
    filters: { elderlyGroup: AGED60_WITHOUT_GROUP_FILTER, ageBand: '60-64' },
  },
  {
    field: 'phone',
    missing: 'ไม่มีเบอร์โทรศัพท์ที่ใช้ได้',
    name: 'เบอร์โทรศัพท์',
    counter: 'คน',
    filters: { noPhone: '1' },
  },
  {
    field: 'homesWithOsk',
    missing: 'บ้านที่ไม่มีบันทึกสมาชิก อสค.',
    name: 'สมาชิก อสค.',
    counter: 'หลัง',
    filters: null,
  },
  {
    field: 'disease',
    missing: 'ไม่มีบันทึกโรคประจำตัว',
    name: 'โรคประจำตัว',
    counter: 'คน',
    filters: null,
  },
];

export interface MissingCell {
  column: Column;
  missing: number;
  base: number;
  /** `null` when the base is too small for a share. */
  percent: number | null;
  /** `null` when there is no list, or nobody to list. */
  filters: ListFilters | null;
}

export interface MissingRow {
  code: string;
  name: string;
  people: number;
  isUnassigned: boolean;
  cells: MissingCell[];
}

/** From the units that lack most down, then those too small for a share, then people without one. */
export const getMissingRows = ({ units }: Completeness): MissingRow[] =>
  units
    .filter((unit) => unit.people > 0)
    .map((unit): MissingRow => ({
      code: unit.key,
      name: getUnitName(unit),
      people: unit.people,
      isUnassigned: unit.isUnassigned ?? false,
      cells: COLUMNS.map((column) => {
        const { recorded, base } = unit.fields[column.field];
        const missing = base - recorded;
        return {
          column,
          missing,
          base,
          percent: getShare(missing, base),
          filters:
            column.filters && missing > 0
              ? { ...COUNTED, hospcode: unit.key, ...column.filters }
              : null,
        };
      }),
    }))
    .toSorted((a, b) => {
      const isSmall = (row: MissingRow) => Number(row.people < SMALLEST_SHARE_BASE);
      const lack = (row: MissingRow) => sum(row.cells.map((cell) => cell.percent ?? 0));
      return (
        Number(a.isUnassigned) - Number(b.isUnassigned) ||
        isSmall(a) - isSmall(b) ||
        lack(b) - lack(a) ||
        a.name.localeCompare(b.name, 'th')
      );
    });

/** A unit has recorded a field for nearly everybody, or for hardly anybody, up to this percentage. */
const NEARLY = 10;

export function describeMissing(rows: readonly MissingRow[]): string {
  const units = rows.filter((row) => !row.isUnassigned);
  const uneven = COLUMNS.filter(({ field }, i) => {
    // A home without an อสค. member may be recorded in full
    if (field === 'homesWithOsk') return false;
    const shares = units.flatMap((row) => row.cells[i]?.percent ?? []);
    return shares.some((share) => share <= NEARLY) && shares.some((share) => share >= 100 - NEARLY);
  });
  return [
    ...(uneven.length > 0
      ? [
          `การบันทึก${joinThaiList(uneven.map((column) => column.name))}ต่างกันมากในแต่ละหน่วยบริการ บางแห่งบันทึกครบเกือบทุกคน ขณะที่บางแห่งแทบไม่ได้บันทึก`,
        ]
      : []),
    'ตารางนี้ใช้ดูได้ว่าแต่ละหน่วยบริการยังขาดข้อมูลช่องใดในระบบ 3 หมอ',
  ].join(' ');
}

export interface Caution {
  title: string;
  text: string;
}

function describeDisease({ cautions }: Completeness): string {
  const { diabetes, hypertension, dependents, dependentsWithoutDisease } = cautions;
  const parts: string[] = [];
  if (diabetes + hypertension > 0) {
    parts.push(
      `ทะเบียนมีบันทึกโรคเบาหวาน ${formatCount(diabetes)} คน และโรคความดันโลหิตสูง ${formatCount(hypertension)} คน ตัวเลขนี้บอกเพียงว่าบันทึกไว้เท่าใด ไม่ใช่จำนวนผู้ป่วยจริง`,
    );
  }
  if (dependentsWithoutDisease > 0) {
    parts.push(
      dependentsWithoutDisease === dependents
        ? `${DEPENDENTS}ทั้ง ${formatCount(dependents)} คนไม่มีบันทึกโรคประจำตัว`
        : `${DEPENDENTS} ${formatCount(dependentsWithoutDisease)} คนจาก ${formatCount(dependents)} คนไม่มีบันทึกโรคประจำตัว`,
    );
  }
  return parts.join(' ');
}

function describeAssessment({ units }: Completeness): string {
  const spread = findSpread(
    units
      .filter((unit) => !unit.isUnassigned && unit.aged60 >= SMALLEST_SHARE_BASE)
      .map((unit) => (unit.aged60Dependents / unit.aged60) * 100),
  );
  if (!spread) return '';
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
    parts.push(`ประชากร ${formatCount(withoutUnitCode)} คนไม่มีรหัสหน่วยบริการในทะเบียน`);
    if (without.length > 0) {
      const people = sum(without.map((unit) => unit.people));
      const where = joinUnitNames(without.map(getUnitName));
      parts.push(
        `${people === withoutUnitCode ? 'ซึ่งเป็น' : `ในจำนวนนี้ ${formatCount(people)} คนเป็น`}ประชากรทั้งหมดของ ${where}`,
      );
    }
    const unresolved = withoutUnitCode - withoutUnitCodeResolved;
    if (withoutUnitCodeResolved > 0) {
      parts.push(
        `หน้านี้จัด${unresolved > 0 ? ` ${formatCount(withoutUnitCodeResolved)} คน` : 'ทุกคน'}เข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว`,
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
      `${parts.length > 0 ? 'นอกจากนี้ ' : ''}ประชากร ${formatCount(codeDiffersFromVillage)} คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน`,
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
              ? 'โดยทุกเลขปรากฏในหลายหมู่บ้าน'
              : 'และปรากฏในหลายหมู่บ้าน'
            : `ในจำนวนนี้ ${formatCount(several)} เลขปรากฏในหลายหมู่บ้าน`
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
