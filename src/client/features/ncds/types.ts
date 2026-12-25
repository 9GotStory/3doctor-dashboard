/**
 * NCDs module types: the record shape.
 *
 * These types model the data returned by Apps Script's getNcdsJson endpoint.
 * Column names are Thai (matching the Google Sheet headers from 3doctor).
 */

/**
 * NcdsRecord — one row of NCDS_DATA sheet.
 *
 * Named properties are the columns we know about. Index signature allows
 * access to any column (including unknown ones added by 3doctor later).
 * Values can be string, number, or null (Sheet empty cells).
 */
export interface NcdsRecord {
  unit_code?: string; // legacy
  คำนำหน้า?: string;
  'ชื่อ-นามสกุล': string;
  ตำบล: string;
  สังกัดหน่วยบริการ?: string;
  [key: string]: string | number | null | undefined;
}
