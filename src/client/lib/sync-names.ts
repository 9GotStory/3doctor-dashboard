import type { ModuleKey } from '@/types/api';

/** What a reader calls the datasets and the groups of them that a sync fetches. */
export const SYNC_NAMES: Record<ModuleKey, string> = {
  NCDS: '5 บทบาท NCDs',
  CARB: 'นับคาร์บ',
  ELDERLY_WAIT: 'ผู้สูงอายุที่รอคัดกรอง',
  ELDERLY_OK: 'ผลการคัดกรองผู้สูงอายุ',
  ELDERLY: 'คัดกรองผู้สูงอายุ',
  ALL: 'ทุกงาน',
};

/** `ซิงก์นับคาร์บ ปีงบประมาณ 2570`; a digit needs a space before it. */
export const describeSync = (key: ModuleKey, budgetYear: string) =>
  `ซิงก์${/^\d/.test(SYNC_NAMES[key]) ? ' ' : ''}${SYNC_NAMES[key]} ปีงบประมาณ ${budgetYear}`;
