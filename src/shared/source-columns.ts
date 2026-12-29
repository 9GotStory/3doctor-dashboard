import type { DatasetModuleKey } from './budget-year';
import { CARB_STATUS_COLUMNS } from './carb-stage';
import { ELDERLY_DIMENSIONS } from './elderly-screening';
import { NCDS_STATUS_COLUMNS } from './ncds-stage';
import { maskPII } from './pdpa';
import type { ColumnChanges } from './schemas';

const dimensionColumn = (dimension: number) => `ด้านที่ ${dimension}`;

/**
 * The dimension, 1 to 9, whose result a column of the screened list holds, or `null` for any other
 * column. The parser joins the first one with the merged header above it.
 */
export function readDimension(column: string): number | null {
  const match = /^(?:ผลการคัดกรอง_)?ด้านที่\s*([1-9])$/.exec(column);
  return match?.[1] ? Number(match[1]) : null;
}

/** An อสม. is told apart by the first three, also across datasets. The last one gives the unit. */
const VOLUNTEER_COLUMNS = ['ตำบล', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'สังกัดหน่วยบริการ'] as const;

/**
 * The columns that figures are computed from (ADR-0027, decision 7), by the name that `readDimension`
 * leaves as it is. A file that lost one of them is refused. Add a column here when a figure starts to
 * use it. `เลขบัตรประชาชน` stays out: people are matched without it too (ADR-0029).
 */
export const COMPUTED_COLUMNS: Readonly<Record<DatasetModuleKey, readonly string[]>> = {
  NCDS: [...VOLUNTEER_COLUMNS, ...NCDS_STATUS_COLUMNS],
  CARB: [...VOLUNTEER_COLUMNS, ...CARB_STATUS_COLUMNS],
  ELDERLY_WAIT: ['ตำบล', 'หมู่ที่', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'อายุ (ปี)', 'อสม.รับผิดชอบ'],
  ELDERLY_OK: [
    'ตำบล',
    'หมู่ที่',
    'คำนำหน้า',
    'ชื่อ-นามสกุล',
    'วัน/เดือน/ปี(เกิด)',
    ...ELDERLY_DIMENSIONS.map((_, i) => dimensionColumn(i + 1)),
    'สรุปผล',
    'ผู้คัดกรอง',
  ],
};

/**
 * The columns of `COMPUTED_COLUMNS` that the file in use has and the new file does not. Where nobody
 * knows the columns of the file in use (`null`), it counts as having them all.
 */
export function findLostColumns(
  moduleKey: DatasetModuleKey,
  inUse: readonly string[] | null,
  headers: readonly string[],
): string[] {
  const names = (columns: readonly string[]) =>
    new Set(
      columns.map((column) => {
        const dimension = readDimension(column);
        return dimension === null ? column : dimensionColumn(dimension);
      }),
    );
  const before = inUse && names(inUse);
  const now = names(headers);
  return COMPUTED_COLUMNS[moduleKey].filter(
    (column) => !now.has(column) && (before?.has(column) ?? true),
  );
}

/**
 * What differs between the columns of the file in use and those of the new file, or `null` for no
 * difference. A header can hold a national ID that the parser cut, so the names are redacted.
 */
export function compareColumns(
  inUse: readonly string[],
  headers: readonly string[],
): ColumnChanges | null {
  const missingFrom = (others: readonly string[], columns: readonly string[]) =>
    columns.filter((column) => !others.includes(column)).map(maskPII);
  const added = missingFrom(inUse, headers);
  const removed = missingFrom(headers, inUse);
  return added.length + removed.length > 0 ? { added, removed } : null;
}

/** `“ก”`, or `“ก” “ข” และ “ค”`. */
export function quoteColumns(columns: readonly string[]): string {
  const quoted = columns.map((column) => `“${column}”`);
  return quoted.length > 1
    ? `${quoted.slice(0, -1).join(' ')} และ ${quoted.at(-1)}`
    : quoted.join('');
}

/** The end of a sentence about columns: `คือ “ก”`, or `ได้แก่ “ก” และ “ข”`. */
export const listColumns = (columns: readonly string[]) =>
  `${columns.length > 1 ? 'ได้แก่' : 'คือ'} ${quoteColumns(columns)}`;

/** The first column or field of a name keeps it. The next ones get a number: `หมายเหตุ (2)`. */
export function uniqueName(name: string, taken: Pick<ReadonlySet<string>, 'has'>): string {
  let unique = name;
  for (let n = 2; taken.has(unique); n++) unique = `${name} (${n})`;
  return unique;
}

/** Names a column that has no header of its own. */
export function nameByPosition(index: number): string {
  return `คอลัมน์ที่ ${index + 1}`;
}
