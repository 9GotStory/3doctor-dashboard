export const CARB_STATUSES = [
  {
    key: 'สถานะนับคาร์บตนเอง',
    short: 'นับคาร์บตนเอง',
    description: 'อสม. นับคาร์บอาหารของตนเองตามแบบประเมินที่กำหนด',
    color: '#ea580c',
  },
  {
    key: 'สถานะนับคาร์บประชาชน',
    short: 'นับคาร์บประชาชน',
    description: 'อสม. ช่วยนับคาร์บอาหารให้ประชาชนในพื้นที่รับผิดชอบ',
    color: '#f59e0b',
  },
] as const;

export interface CarbRecord {
  unit_code?: string; // legacy
  คำนำหน้า?: string;
  'ชื่อ-นามสกุล': string;
  ตำบล: string;
  สังกัดหน่วยบริการ?: string;
  [key: string]: string | number | null | undefined;
}

export interface CarbKpi {
  key: string;
  short: string;
  description: string;
  color: string;
  done: number;
  pending: number;
  total: number;
  percent: number;
}

export interface CarbChartDatum {
  short: string;
  percent: number;
  done: number;
  pending: number;
  color: string;
}

export interface CarbFilters {
  search: string;
  tambon: string;
  statusFilter: 'all' | 'complete' | 'pending';
}

export type CarbSortColumn = 'ชื่อ-นามสกุล' | 'ตำบล';
export interface CarbSort {
  column: CarbSortColumn;
  direction: 'asc' | 'desc';
}

export const CARB_PAGE_SIZE = 50;
