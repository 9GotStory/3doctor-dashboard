/**
 * Elderly module types — rows and sorting of the two lists.
 */

/** One row of ELDERLY_WAIT sheet (ผู้สูงอายุที่รอคัดกรอง). */
export interface ElderlyWaitRecord {
  unit_code?: string;
  หน่วยบริการ?: string;
  ชื่อหมู่บ้าน?: string;
  ลำดับ?: number;
  เลขบัตรประชาชน?: string;
  คำนำหน้า?: string;
  'ชื่อ-นามสกุล': string;
  'อายุ (ปี)'?: string | number;
  บ้านเลขที่?: string;
  หมู่ที่?: string;
  ตำบล: string;
  อำเภอ?: string;
  จังหวัด?: string;
  'อสม.รับผิดชอบ'?: string;
  [key: string]: string | number | boolean | null | undefined;
}

/** One row of screened elderly (from getElderlyScreened API). */
export interface ElderlyScreenedRecord {
  prefix: string;
  name: string;
  birth: string;
  tambon: string;
  screener: string;
  unitCode?: string;
  unitName?: string;
}

export type ElderlySortColumn = 'ชื่อ-นามสกุล' | 'ตำบล';
export interface ElderlySort {
  column: ElderlySortColumn;
  direction: 'asc' | 'desc';
}

export const ELDERLY_PAGE_SIZE = 50;
