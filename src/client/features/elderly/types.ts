/**
 * Elderly module types — screening dimensions, wait records, chart data.
 */

/** 9 ด้าน (elderly screening dimensions) */
export const ELDERLY_DIMS = [
  'ด้านที่ 1',
  'ด้านที่ 2',
  'ด้านที่ 3',
  'ด้านที่ 4',
  'ด้านที่ 5',
  'ด้านที่ 6',
  'ด้านที่ 7',
  'ด้านที่ 8',
  'ด้านที่ 9',
] as const;

import type { ElderlyScreenedUnitStat } from '@/types/api';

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

/** Pre-aggregated screened summary from server (aggregateScreened). */
export interface ElderlyScreenedSummary {
  normal: number;
  risk: number;
  tambons: Array<{ name: string; normal: number; risk: number }>;
  units?: ElderlyScreenedUnitStat[];
  dimCounts: Record<string, { total: number; risk: number }>;
}

/** Filter state for wait table (server-side, ADR-0011). */
export interface ElderlyWaitFilters {
  search: string;
  tambon: string;
}

/** Filter state for screened table (server-side). */
export interface ElderlyScreenedFilters {
  tambon: string;
  resultFilter: string; // '' | 'ปกติ' | 'เสี่ยง'
}

export type ElderlySortColumn = 'ชื่อ-นามสกุล' | 'ตำบล';
export interface ElderlySort {
  column: ElderlySortColumn;
  direction: 'asc' | 'desc';
}

// ─── Chart data types ───

export interface DimChartDatum {
  dim: string;
  percent: number;
  risk: number;
  total: number;
}

export interface TambonChartDatum {
  name: string;
  normal: number;
  risk: number;
}

export interface ResultChartDatum {
  name: string;
  value: number;
  color: string;
}

export const ELDERLY_PAGE_SIZE = 50;
