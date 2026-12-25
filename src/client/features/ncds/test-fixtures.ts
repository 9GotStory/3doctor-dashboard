import { NCDS_STATUS_COLUMNS, TOP_CITIZENS_BIN, type VolunteerCare } from '@shared/index';
import type { CitizenCounts } from './citizens';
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

/** `{ 0: 2, 10: 3 }` = two อสม. screened nobody and three screened 10 citizens each. */
export function makeCitizens(counts: Record<number, number>, unstated = 0): CitizenCounts {
  return {
    bins: Array.from({ length: TOP_CITIZENS_BIN + 1 }, (_, n) => counts[n] ?? 0),
    unstated,
  };
}

/** Counts of the people whom one อสม. looks after. */
export function makeCare(overrides: Partial<VolunteerCare> = {}): VolunteerCare {
  return {
    village: { tambon: 'บ้านกลาง', villageNo: 3, villageName: 'บ้านต้นผึ้ง' },
    people: 20,
    aged35To59: 6,
    aged60Plus: 4,
    chronicDisease: 0,
    homebound: 0,
    oskMembers: 0,
    ...overrides,
  };
}
