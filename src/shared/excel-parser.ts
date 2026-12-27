/**
 * Shared SheetJS `.xlsx` parser, birth-year converter, canonical JSON serializer,
 * and deterministic SHA-256 `content_hash` computer.
 *
 * ADR-0007 Guardrail:
 *   This module runs strictly OUTSIDE the Cloudflare Worker Free (`10ms` CPU)
 *   request path — used by the `SUPER_ADMIN` browser Sync Console (`src/client/`)
 *   and Node.js CLI scripts (`scripts/th-sync-runner.mjs`, `scripts/import-legacy-sheets.mjs`).
 *
 * National ID (ADR-0027, decisions 4 and 5):
 *   The form that the source masks (8 digits and 5 X) is kept as sent. A full number is cut to that
 *   form in every cell before anything else reads the file, so it never leaves this module.
 */

import * as XLSX from 'xlsx';
import { MODULE_CONFIG, type DatasetModuleKey } from './budget-year';
import { cutNationalIds } from './pdpa';

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type RecordCellValue = string | number | boolean;
export type GenericModuleKey = Exclude<DatasetModuleKey, 'ELDERLY_OK'>;

export interface GenericDatasetRow {
  rowIndex: number;
  tambon: string;
  record: Record<string, RecordCellValue>;
}

export interface ElderlyOkDatasetRow {
  rowIndex: number;
  tambon: string;
  prefix: string;
  full_name: string;
  birth_year_be: string;
  summary_result: string;
  screener: string;
  dim1: string;
  dim2: string;
  dim3: string;
  dim4: string;
  dim5: string;
  dim6: string;
  dim7: string;
  dim8: string;
  dim9: string;
  /** The whole source row, by the same header names as `headers`. */
  record: Record<string, RecordCellValue>;
}

export interface ParsedGenericExcelResult {
  moduleKey: GenericModuleKey;
  /** The rows above the header row, one text per row. */
  titleLines: string[];
  /** The name of every stored column, in the order of the file. */
  headers: string[];
  /** How many cells held a full national ID, which was cut to its first 8 digits. */
  cutIdCount: number;
  rowCount: number;
  rows: GenericDatasetRow[];
  contentHash: string;
}

export interface ParsedElderlyOkResult {
  moduleKey: 'ELDERLY_OK';
  /** The rows above the header row, one text per row. */
  titleLines: string[];
  /** The name of every stored column, in the order of the file. */
  headers: string[];
  /** How many cells held a full national ID, which was cut to its first 8 digits. */
  cutIdCount: number;
  rowCount: number;
  rows: ElderlyOkDatasetRow[];
  contentHash: string;
}

export type ParsedExcelResult = ParsedGenericExcelResult | ParsedElderlyOkResult;

/**
 * Converts a birth-date value (JS `Date`, ISO string, `dd-mm-yyyy`, `dd/mm/yyyy`,
 * or 4-digit year) to a 4-digit Buddhist Era (`พ.ศ.`) year string.
 * Years already `>= 2400` are preserved without adding `543`.
 */
export function formatBirthYear(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const bangkokYear = new Date(value.getTime() + ICT_OFFSET_MS).getUTCFullYear();
    return String(bangkokYear < 2400 ? bangkokYear + 543 : bangkokYear);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    if (Number.isInteger(value) && value >= 1800 && value <= 2650) {
      return String(value < 2400 ? value + 543 : value);
    }
    return String(value);
  }

  const s = String(value).trim();
  if (!s) return '';

  // ISO: "2492-11-30T..." or "1949-11-30"
  const iso = s.match(/^(\d{4})-\d{1,2}-\d{1,2}/);
  if (iso?.[1]) {
    const y = Number.parseInt(iso[1], 10);
    return String(y < 2400 ? y + 543 : y);
  }

  // dd-mm-yyyy or dd/mm/yyyy
  const dmy = s.match(/^\d{1,2}[-/]\d{1,2}[-/](\d{4})$/);
  if (dmy?.[1]) {
    const y = Number.parseInt(dmy[1], 10);
    return String(y < 2400 ? y + 543 : y);
  }

  // Bare 4-digit year
  const bareYear = s.match(/^(\d{4})$/);
  if (bareYear?.[1]) {
    const y = Number.parseInt(bareYear[1], 10);
    if (y >= 1800 && y <= 2650) {
      return String(y < 2400 ? y + 543 : y);
    }
  }

  return s;
}

/**
 * Deterministic canonical JSON serialization with recursively sorted object keys.
 * Omits object properties whose value is `undefined` (matching `JSON.stringify`).
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'null' : JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => (item === undefined ? 'null' : canonicalJson(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const entries: string[] = [];
    for (const key of keys) {
      const propVal = record[key];
      if (propVal === undefined) continue;
      entries.push(`${JSON.stringify(key)}:${canonicalJson(propVal)}`);
    }
    return `{${entries.join(',')}}`;
  }
  return 'null';
}

/**
 * Computes a deterministic 64-character lowercase SHA-256 hex digest of the
 * canonical JSON representation of `value` using Web Crypto (`crypto.subtle`).
 */
export async function computeContentHash(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeHeaderCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  return String(cell).trim();
}

function isEmptyCell(cell: unknown): boolean {
  if (cell === null || cell === undefined || cell === '') return true;
  if (typeof cell === 'string' && cell.trim() === '') return true;
  return false;
}

function normalizeCellValue(cell: unknown): RecordCellValue {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString();
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : '';
  }
  if (typeof cell === 'boolean' || typeof cell === 'string') {
    return cell;
  }
  return String(cell);
}

function asTrimmedString(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  return String(cell).trim();
}

/** A stored column: its place in a row of the file, and its name in `headers` and in a record. */
interface SourceColumn {
  index: number;
  name: string;
}

interface SourceSheet {
  titleLines: string[];
  cutIdCount: number;
  columns: SourceColumn[];
  dataRows: readonly (readonly unknown[])[];
}

const TITLE_ROWS = 2;

/** The header of a column, or `null` for a column that is never stored. */
function readHeader(
  headerRows: readonly (readonly unknown[] | undefined)[],
  index: number,
): string | null {
  const [top = '', sub = ''] = headerRows.map((row) => normalizeHeaderCell(row?.[index]));
  if (PROTOTYPE_POLLUTION_KEYS.has(top) || PROTOTYPE_POLLUTION_KEYS.has(sub)) return null;
  if (sub && sub !== top) return `${top}${top ? '_' : ''}${sub}`;
  return top;
}

/** The first column of a name keeps it. The next ones get a number: `หมายเหตุ (2)`. */
function uniqueName(name: string, taken: ReadonlySet<string>): string {
  let unique = name;
  for (let n = 2; taken.has(unique); n++) unique = `${name} (${n})`;
  return unique;
}

/**
 * Rounds a decimal with 13 decimals or more (an average, a time) to 10. It is no national ID, but
 * the Worker and D1 refuse 13 digits in a row wherever they stand (ADR-0027).
 */
function roundLongDecimals(text: string): string {
  return text.replace(
    /(^|[^\d.])(\d{1,12}\.\d{13,})(?![\d.])/g,
    (_, before: string, decimal: string) => `${before}${Number(Number(decimal).toFixed(10))}`,
  );
}

/** The file with every full national ID cut, and the number of cells that held one. */
export function cutSheet(allValues: readonly (readonly unknown[])[]): {
  values: unknown[][];
  cutIdCount: number;
} {
  let cutIdCount = 0;
  const values = allValues.map((row) =>
    row.map((cell) => {
      if (typeof cell !== 'string' && typeof cell !== 'number') return cell;
      const text = roundLongDecimals(String(cell));
      const cut = cutNationalIds(text);
      if (cut === text) return typeof cell === 'number' ? Number(text) : text;
      cutIdCount += 1;
      return cut;
    }),
  );
  return { values, cutIdCount };
}

/**
 * Every column that has a header or holds a value (ADR-0027), except one with a reserved name. A
 * column with a blank header is named by its position in the file, from 1.
 */
function readColumns(
  headerRows: readonly (readonly unknown[] | undefined)[],
  dataRows: readonly (readonly unknown[])[],
): SourceColumn[] {
  const width = [...headerRows, ...dataRows].reduce(
    (widest, row) => Math.max(widest, row?.length ?? 0),
    0,
  );
  const columns: SourceColumn[] = [];
  const taken = new Set<string>();

  for (let index = 0; index < width; index++) {
    const header = readHeader(headerRows, index);
    if (header === null) continue;
    if (!header && dataRows.every((row) => isEmptyCell(row[index]))) continue;
    const name = uniqueName(header || `คอลัมน์ที่ ${index + 1}`, taken);
    taken.add(name);
    columns.push({ index, name });
  }
  return columns;
}

function readSheet(source: readonly (readonly unknown[])[], headerRowCount: 1 | 2): SourceSheet {
  const dataStart = TITLE_ROWS + headerRowCount;
  if (source.length < dataStart) {
    throw new Error(
      `Excel worksheet has ${source.length} row(s); expected at least ${dataStart} rows for headerRows=${headerRowCount}`,
    );
  }

  const { values, cutIdCount } = cutSheet(source);
  const titleLines = values.slice(0, TITLE_ROWS).map((row) =>
    row
      .filter((cell) => !isEmptyCell(cell))
      .map((cell) => String(normalizeCellValue(cell)).trim())
      .join(' '),
  );
  const dataRows = values.slice(dataStart).filter((row) => !row.every(isEmptyCell));
  const columns = readColumns(values.slice(TITLE_ROWS, dataStart), dataRows);

  return { titleLines, cutIdCount, columns, dataRows };
}

/** Reads a row as an object of every stored column. */
function readSourceRecord(
  columns: readonly SourceColumn[],
  row: readonly unknown[],
): Record<string, RecordCellValue> {
  const record: Record<string, RecordCellValue> = {};
  for (const { index, name } of columns) {
    record[name] = normalizeCellValue(row[index]);
  }
  return record;
}

function buildElderlyOkRows({ columns, dataRows }: SourceSheet): ElderlyOkDatasetRow[] {
  const colIdx = new Map(columns.map(({ name, index }) => [name, index]));
  const dimIdx = new Map<number, number>();

  for (const { name, index } of columns) {
    const dimMatch = name.match(/^(?:ผลการคัดกรอง_)?ด้านที่\s*([1-9])$/);
    if (dimMatch?.[1]) {
      const dimNum = Number.parseInt(dimMatch[1], 10);
      if (!dimIdx.has(dimNum)) dimIdx.set(dimNum, index);
    }
  }

  const getCell = (row: readonly unknown[], headerName: string): unknown => {
    const idx = colIdx.get(headerName);
    return idx === undefined ? '' : row[idx];
  };

  const getDim = (row: readonly unknown[], dimNum: number): string => {
    const idx = dimIdx.get(dimNum);
    return idx === undefined ? '' : asTrimmedString(row[idx]);
  };

  return dataRows.map((row, rowIndex) => ({
    rowIndex,
    tambon: asTrimmedString(getCell(row, 'ตำบล')),
    prefix: asTrimmedString(getCell(row, 'คำนำหน้า')),
    full_name: asTrimmedString(getCell(row, 'ชื่อ-นามสกุล')),
    birth_year_be: formatBirthYear(getCell(row, 'วัน/เดือน/ปี(เกิด)')),
    summary_result: asTrimmedString(getCell(row, 'สรุปผล')),
    screener: asTrimmedString(getCell(row, 'ผู้คัดกรอง')),
    dim1: getDim(row, 1),
    dim2: getDim(row, 2),
    dim3: getDim(row, 3),
    dim4: getDim(row, 4),
    dim5: getDim(row, 5),
    dim6: getDim(row, 6),
    dim7: getDim(row, 7),
    dim8: getDim(row, 8),
    dim9: getDim(row, 9),
    record: readSourceRecord(columns, row),
  }));
}

function buildGenericRows({ columns, dataRows }: SourceSheet): GenericDatasetRow[] {
  const tambonIdx = columns.find(({ name }) => name === 'ตำบล')?.index;

  return dataRows.map((row, rowIndex) => ({
    rowIndex,
    tambon: tambonIdx === undefined ? '' : asTrimmedString(row[tambonIdx]),
    record: readSourceRecord(columns, row),
  }));
}

/**
 * The hash of everything that is stored, but for the date and time of the export that the source
 * writes into a title line. With it, no file would ever count as unchanged.
 *
 * The number of cut national IDs is part of it when there is one. The cells are the same after the
 * cut, so without it a source that starts to send full numbers would look unchanged and go unreported.
 */
function hashSheet(
  moduleKey: DatasetModuleKey,
  { titleLines, cutIdCount }: SourceSheet,
  headers: readonly string[],
  rows: readonly unknown[],
): Promise<string> {
  const timelessTitleLines = titleLines.map((line) => line.replace(/(ข้อมูล ณ วันที่)[\d\s:/-]+/, '$1'));
  return computeContentHash({
    moduleKey,
    titleLines: timelessTitleLines,
    headers,
    rows,
    cutIdCount: cutIdCount || undefined,
  });
}

export async function parseWorksheetMatrix(
  allValues: readonly (readonly unknown[])[],
  moduleKey: 'ELDERLY_OK',
): Promise<ParsedElderlyOkResult>;
export async function parseWorksheetMatrix(
  allValues: readonly (readonly unknown[])[],
  moduleKey: GenericModuleKey,
): Promise<ParsedGenericExcelResult>;
export async function parseWorksheetMatrix(
  allValues: readonly (readonly unknown[])[],
  moduleKey: DatasetModuleKey,
): Promise<ParsedExcelResult>;
export async function parseWorksheetMatrix(
  allValues: readonly (readonly unknown[])[],
  moduleKey: DatasetModuleKey,
): Promise<ParsedExcelResult> {
  if (!Object.hasOwn(MODULE_CONFIG, moduleKey)) {
    throw new Error(`Invalid moduleKey for Excel parser: ${String(moduleKey).slice(0, 50)}`);
  }
  const cfg = MODULE_CONFIG[moduleKey];
  const sheet = readSheet(allValues, cfg.headerRows);
  const { titleLines, cutIdCount } = sheet;
  const headers = sheet.columns.map(({ name }) => name);

  if (moduleKey === 'ELDERLY_OK') {
    const rows = buildElderlyOkRows(sheet);
    const contentHash = await hashSheet(moduleKey, sheet, headers, rows);
    return { moduleKey, titleLines, headers, cutIdCount, rowCount: rows.length, rows, contentHash };
  }

  const rows = buildGenericRows(sheet);
  const contentHash = await hashSheet(moduleKey, sheet, headers, rows);
  return { moduleKey, titleLines, headers, cutIdCount, rowCount: rows.length, rows, contentHash };
}

export async function parseExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  moduleKey: 'ELDERLY_OK',
): Promise<ParsedElderlyOkResult>;
export async function parseExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  moduleKey: GenericModuleKey,
): Promise<ParsedGenericExcelResult>;
export async function parseExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  moduleKey: DatasetModuleKey,
): Promise<ParsedExcelResult>;
export async function parseExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  moduleKey: DatasetModuleKey,
): Promise<ParsedExcelResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Excel workbook contains no worksheets');
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${firstSheetName}" could not be loaded`);
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
    raw: true,
    // Without this a date cell is midnight of the computer's own time zone, so that a birth date
    // read in Thailand would be stored as the day before
    UTC: true,
  });

  return parseWorksheetMatrix(matrix, moduleKey);
}
