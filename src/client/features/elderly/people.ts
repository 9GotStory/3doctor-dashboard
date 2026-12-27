import { ELDERLY_DIMENSIONS } from '@shared/index';
import type { ElderlyPeopleExportResponse, ElderlyPeopleResponse } from '@/types/api';
import { joinThaiList, NO_DATA_LABEL } from '@/features/overview/format';
import type { ElderlyGroupChoice } from '@/lib/dashboard-view';
import { getGroupName } from './progress';

export type Person = ElderlyPeopleResponse['records'][number];
type ExportedPerson = ElderlyPeopleExportResponse['records'][number];
type Cell = string | number | boolean | null;

const NO_RESULT = 'ไม่ทราบผล';

/** This year's result in words, with every dimension that is at risk or not known. */
export function describeResult({ group, results }: Person, isRunning: boolean): string {
  if (group === 'waiting' || !results) return getGroupName('waiting', isRunning);
  const risks = ELDERLY_DIMENSIONS.filter((_, i) => results[i] === 'risk');
  const unknown = ELDERLY_DIMENSIONS.filter((_, i) => results[i] === null);
  if (unknown.length === ELDERLY_DIMENSIONS.length) return `คัดกรองแล้ว แต่${NO_RESULT}ทุกด้าน`;
  if (risks.length + unknown.length === 0) return 'ผลปกติทุกด้าน';
  return [
    risks.length > 0 ? `พบความเสี่ยงด้าน${joinThaiList(risks)}` : 'ไม่พบความเสี่ยงในด้านที่ทราบผล',
    ...(unknown.length > 0 ? [`${NO_RESULT}ด้าน${joinThaiList(unknown)}`] : []),
  ].join(' ');
}

export function describeLastYear({ lastYearRisks }: Person, hasLastYear: boolean): string {
  if (!hasLastYear) return 'ยังไม่มีข้อมูลของปีก่อน';
  if (lastYearRisks === null) return 'ไม่มีผลของปีก่อน';
  return lastYearRisks === 0 ? 'ไม่พบความเสี่ยง' : `พบความเสี่ยง ${lastYearRisks} ด้าน`;
}

const DEPENDENCY_NAMES = { social: 'ติดสังคม', homebound: 'ติดบ้าน', bedridden: 'ติดเตียง' };

export const describeDependency = ({ dependency }: Person) =>
  dependency ? DEPENDENCY_NAMES[dependency] : 'ไม่มีข้อมูลกลุ่ม';

/** A row of a year that was synced before the source rows were kept: the file's address is not known. */
const isWithoutSource = ({ houseNumber }: Person) => houseNumber === null;

/**
 * The house number of a screened person, or `null` for nothing to say. The source writes `-` where it
 * has none (#186).
 */
export function describeHouse(person: Person): string | null {
  const { results, houseNumber, villageNo } = person;
  if (!results) return null;
  if (isWithoutSource(person)) {
    return `${villageNo === null ? 'บ้านเลขที่และหมู่ที่' : 'บ้านเลขที่'} ${NO_DATA_LABEL}`;
  }
  // An apostrophe marks text in the source, as in its หมู่ที่
  const written = houseNumber?.replace(/^'+/, '') ?? '';
  return /[1-9๑-๙]/.test(written) ? `บ้านเลขที่ ${written}` : null;
}

/** Columns of the two source lists, which the Excel files have always carried. */
const SOURCE_COLUMNS = [
  'คำนำหน้า',
  'ชื่อ-นามสกุล',
  'อายุ (ปี)',
  'ปีเกิด (พ.ศ.)',
  'บ้านเลขที่',
  'หมู่ที่',
  'ชื่อหมู่บ้าน',
  'ตำบล',
  'อำเภอ',
  'จังหวัด',
  'หน่วยบริการ',
  'อสม.รับผิดชอบ',
  'ผู้คัดกรอง',
];
const PAGE_COLUMNS = ['กลุ่มศักยภาพ', 'ผลของปีก่อน', 'ผลการคัดกรองปีนี้'];
const DIMENSION_COLUMNS = ELDERLY_DIMENSIONS.map((name, i) => `ด้านที่ ${i + 1} ${name}`);
/** Not for people: the code of the service unit. */
const INTERNAL_COLUMN = 'unit_code';

const RESULT_NAMES = { risk: 'พบความเสี่ยง', normal: 'ปกติ' };

/** The columns of the list a person is on. */
function toSourceCells(person: ExportedPerson): Record<string, Cell> {
  // A village number means little without its tambon
  if (person.source) return { ตำบล: person.tambon, ...person.source };
  return {
    คำนำหน้า: person.prefix,
    'ชื่อ-นามสกุล': person.name,
    'อายุ (ปี)': person.age,
    'ปีเกิด (พ.ศ.)': person.birthYear,
    บ้านเลขที่: person.houseNumber ?? NO_DATA_LABEL,
    หมู่ที่: person.villageNo ?? (isWithoutSource(person) ? NO_DATA_LABEL : null),
    ชื่อหมู่บ้าน: person.villageName,
    ตำบล: person.tambon,
    หน่วยบริการ: person.unitName,
    ผู้คัดกรอง: person.volunteer,
  };
}

/**
 * The rows of the Excel file: what the page shows, with every column that the waiting and the
 * screened list have at their source. A column that belongs to neither list on view is left out.
 */
export function buildPeopleRows(
  { records, hasLastYear }: Pick<ElderlyPeopleExportResponse, 'records' | 'hasLastYear'>,
  isRunning: boolean,
): Array<Record<string, Cell>> {
  const nameResult = ({ group, results }: ExportedPerson) =>
    group
      ? getGroupName(group, isRunning)
      : `คัดกรองแล้ว แต่${NO_RESULT}${results?.some((result) => result !== null) ? 'บางด้าน' : 'ทุกด้าน'}`;
  const rows = records.map((person): Record<string, Cell> => {
    const { results } = person;
    return {
      ...toSourceCells(person),
      กลุ่มศักยภาพ: describeDependency(person),
      ผลของปีก่อน: describeLastYear(person, hasLastYear),
      ผลการคัดกรองปีนี้: nameResult(person),
      ...(results &&
        Object.fromEntries(
          DIMENSION_COLUMNS.map((column, i) => {
            const result = results[i];
            return [column, result ? RESULT_NAMES[result] : NO_RESULT];
          }),
        )),
    };
  });
  const present = new Set(rows.flatMap((row) => Object.keys(row)));
  present.delete(INTERNAL_COLUMN);
  const known = [...SOURCE_COLUMNS, ...PAGE_COLUMNS, ...DIMENSION_COLUMNS];
  const added = [...present].filter((column) => !known.includes(column));
  const columns = [...SOURCE_COLUMNS, ...added, ...PAGE_COLUMNS, ...DIMENSION_COLUMNS].filter(
    (column) => present.has(column),
  );
  return rows.map((row) =>
    Object.fromEntries(columns.map((column) => [column, row[column] ?? ''])),
  );
}

/** Start of the file name, and the sheet inside: the two that existed before keep theirs. */
export const getPeopleFile = (group: ElderlyGroupChoice): { name: string; sheet: string } =>
  group === 'waiting'
    ? { name: 'elderly_wait', sheet: 'รอคัดกรอง' }
    : group === 'screened'
      ? { name: 'elderly_screened', sheet: 'คัดกรองแล้ว' }
      : { name: 'elderly_list', sheet: 'รายชื่อผู้สูงอายุ' };
