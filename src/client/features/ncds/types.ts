/**
 * NCDs module types — status definitions, record shape, KPI/filter/sort types.
 *
 * These types model the data returned by Apps Script's getNcdsJson endpoint.
 * Column names are Thai (matching the Google Sheet headers from 3doctor).
 */

/** 6 NCDs status columns tracked for each อสม. (volunteer). */
export const NCDS_STATUSES = [
  {
    key: 'สถานะการคัดกรองตนเอง',
    short: 'คัดกรองตนเอง',
    description: 'อสม. คัดกรองความเสี่ยง NCDs ของตนเองตามแบบประเมินที่กำหนด',
    color: '#0d9488',
  },
  {
    key: 'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป',
    short: 'คัดกรองปชช.',
    description: 'อสม. คัดกรองประชาชนกลุ่มเป้าหมายอายุ 35 ปีขึ้นไปในพื้นที่รับผิดชอบ',
    color: '#0284c7',
  },
  {
    key: 'สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ',
    short: 'ให้คำแนะนำ',
    description: 'อสม. ให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ 3อ 2ส',
    color: '#7c3aed',
  },
  {
    key: 'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)',
    short: 'สร้าง อสค.',
    description: 'อสม. จัดตั้งและพัฒนาอาสาสมัครประจำครอบครัว (อสค.) ในชุมชน',
    color: '#db2777',
  },
  {
    key: 'สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่',
    short: 'เยี่ยมบ้าน',
    description: 'อสม. ติดตามเยี่ยมบ้านผู้ป่วย/กลุ่มเสี่ยงร่วมกับเจ้าหน้าที่สาธารณสุข',
    color: '#ea580c',
  },
  {
    key: 'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน',
    short: 'รณรงค์ NCDs',
    description: 'อสม. เข้าร่วมกิจกรรมรณรงค์แก้ไขปัญหาโรคไม่ติดต่อเรื้อรังในชุมชน',
    color: '#65a30d',
  },
] as const;

export type NcdsStatusKey = (typeof NCDS_STATUSES)[number]['key'];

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

/** Computed KPI for one status column. */
export interface NcdsKpi {
  key: string;
  short: string;
  description: string;
  color: string;
  done: number;
  pending: number;
  total: number;
  percent: number;
}

/** Data point for Recharts BarChart. */
export interface NcdsChartDatum {
  short: string;
  percent: number;
  done: number;
  pending: number;
  color: string;
}

/** Filter state for the dashboard. */
export interface NcdsFilters {
  search: string;
  tambon: string;
  statusFilter: 'all' | 'complete' | 'pending';
}

/** Sort state. null = no sort (preserve server order). */
export type NcdsSortColumn = 'ชื่อ-นามสกุล' | 'ตำบล';
export interface NcdsSort {
  column: NcdsSortColumn;
  direction: 'asc' | 'desc';
}

/** Page size for table pagination. */
export const NCDS_PAGE_SIZE = 50;
