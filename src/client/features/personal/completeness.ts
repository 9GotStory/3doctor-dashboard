import { AGED60_WITHOUT_GROUP_FILTER } from '@shared/index';
import {
  describeShare,
  formatCount,
  joinThaiList,
  padLatinEnd,
  padStart,
} from '@/features/overview/format';
import type { PersonalCompletenessResponse } from '@/types/api';
import {
  COUNTED,
  getShare,
  getUnitName,
  SMALLEST_SHARE_BASE,
  sum,
  unassignedLast,
  type ListFilters,
} from './vulnerable';

type Completeness = PersonalCompletenessResponse;
type Fields = Completeness['district'];
type FieldKey = keyof Fields;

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
    const every = shares.length < getFieldShares(data).length ? 'ทุกช่องที่คิดเป็นร้อยละได้' : 'ทุกช่อง';
    parts.push(`ข้อมูล${every}มีบันทึกไว้${padStart(first.share)} เท่ากัน`);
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
      `ประชากร ${formatCount(phonesOnRecord)} คนมีเบอร์โทรศัพท์ในทะเบียน แต่${phone.recorded > 0 ? `ใช้ได้เพียง ${formatCount(phone.recorded)} คน` : 'ไม่มีเบอร์ที่ใช้ได้'}`,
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

/** A home without an อสค. member may be recorded in full (ADR-0021, decision 6). */
const isField = ({ field }: Column) => field !== 'homesWithOsk';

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
      const lack = (row: MissingRow) =>
        sum(row.cells.map((cell) => (isField(cell.column) ? (cell.percent ?? 0) : 0)));
      return (
        unassignedLast(a, b) ||
        isSmall(a) - isSmall(b) ||
        lack(b) - lack(a) ||
        a.name.localeCompare(b.name, 'th')
      );
    });

/** A unit has recorded a field for nearly everybody, or for hardly anybody, up to this percentage. */
const NEARLY = 10;

export function describeMissing(rows: readonly MissingRow[]): string {
  const units = rows.filter((row) => !row.isUnassigned);
  const uneven = COLUMNS.filter((column, i) => {
    if (!isField(column)) return false;
    const shares = units.flatMap((row) => row.cells[i]?.percent ?? []);
    return shares.some((share) => share <= NEARLY) && shares.some((share) => share >= 100 - NEARLY);
  });
  return [
    ...(uneven.length > 0
      ? [
          `การบันทึก${padLatinEnd(joinThaiList(uneven.map((column) => column.name)))}ต่างกันมากในแต่ละหน่วยบริการ บางแห่งบันทึกครบเกือบทุกคน ขณะที่บางแห่งแทบไม่ได้บันทึก`,
        ]
      : []),
    'ตารางนี้ใช้ดูได้ว่าแต่ละหน่วยบริการยังขาดข้อมูลช่องใดในระบบ 3 หมอ',
  ].join(' ');
}
