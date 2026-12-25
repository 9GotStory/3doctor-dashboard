import { NCDS_STATUS_COLUMNS } from '@shared/index';
import type { NcdsRecord } from './types';

/** A synthetic volunteer; `items` holds `1` or `0` for each of the six items. */
export function makeVolunteer(items: string, overrides: Partial<NcdsRecord> = {}): NcdsRecord {
  return {
    unit_code: '90001',
    คำนำหน้า: 'นาย',
    'ชื่อ-นามสกุล': 'สมชาย ตัวอย่าง',
    ตำบล: 'บ้านกลาง',
    สังกัดหน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
    ...Object.fromEntries(
      NCDS_STATUS_COLUMNS.map((column, i) => [
        column,
        items[i] === '1' ? 'ดำเนินการสำเร็จ' : 'ยังไม่ได้ดำเนินการ',
      ]),
    ),
    ...overrides,
  };
}
