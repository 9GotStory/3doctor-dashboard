/**
 * NCDs module types — status definitions, record shape, KPI/filter/sort types.
 *
 * These types model the data returned by Apps Script's getNcdsJson endpoint.
 * Column names are Thai (matching the Google Sheet headers from 3doctor).
 */

import { NCDS_STATUS_COLUMNS, type NcdsStage } from '@shared/index';

/** 6 NCDs status columns tracked for each อสม. (volunteer). */
export const NCDS_STATUSES = [
  {
    key: NCDS_STATUS_COLUMNS[0],
    short: 'คัดกรองตนเอง',
    description: 'อสม. คัดกรองความเสี่ยง NCDs ของตนเองตามแบบประเมินที่กำหนด',
    color: '#0d9488',
  },
  {
    key: NCDS_STATUS_COLUMNS[1],
    short: 'คัดกรองปชช.',
    description: 'อสม. คัดกรองประชาชนกลุ่มเป้าหมายอายุ 35 ปีขึ้นไปในพื้นที่รับผิดชอบ',
    color: '#0284c7',
  },
  {
    key: NCDS_STATUS_COLUMNS[2],
    short: 'ให้คำแนะนำ',
    description: 'อสม. ให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ 3อ 2ส',
    color: '#7c3aed',
  },
  {
    key: NCDS_STATUS_COLUMNS[3],
    short: 'สร้าง อสค.',
    description: 'อสม. จัดตั้งและพัฒนาอาสาสมัครประจำครอบครัว (อสค.) ในชุมชน',
    color: '#db2777',
  },
  {
    key: NCDS_STATUS_COLUMNS[4],
    short: 'เยี่ยมบ้าน',
    description: 'อสม. ติดตามเยี่ยมบ้านผู้ป่วย/กลุ่มเสี่ยงร่วมกับเจ้าหน้าที่สาธารณสุข',
    color: '#ea580c',
  },
  {
    key: NCDS_STATUS_COLUMNS[5],
    short: 'รณรงค์ NCDs',
    description: 'อสม. เข้าร่วมกิจกรรมรณรงค์แก้ไขปัญหาโรคไม่ติดต่อเรื้อรังในชุมชน',
    color: '#65a30d',
  },
] as const;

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

/** Filter state for the dashboard. */
export interface NcdsFilters {
  search: string;
  tambon: string;
  stage: NcdsStage | null;
}

/** Sort state. null = no sort (preserve server order). */
export type NcdsSortColumn = 'ชื่อ-นามสกุล' | 'ตำบล';
export interface NcdsSort {
  column: NcdsSortColumn;
  direction: 'asc' | 'desc';
}

/** Page size for table pagination. */
export const NCDS_PAGE_SIZE = 50;
