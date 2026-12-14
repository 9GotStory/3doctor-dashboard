/**
 * 100% synthetic test fixtures for offline GAS Seam C tests.
 *
 * PDPA Guardrail:
 *   - All emails use RFC 6761 `.example.test` synthetic domains.
 *   - All citizen / screener names, addresses, and records are purely fabricated.
 *   - Zero real citizen PII, zero real national IDs, zero live Sheet exports.
 */

export const SYNTHETIC_TAMBON_A = 'ตำบลทดสอบ-ก';
export const SYNTHETIC_TAMBON_B = 'ตำบลทดสอบ-ข';
export const SYNTHETIC_TAMBON_C = 'ตำบลทดสอบ-ค';

export const SYNTHETIC_USERS = Object.freeze({
  superAdmin: {
    email: 'super.admin@example.test',
    tambon: '',
    role: 'SUPER_ADMIN',
    active: true,
  },
  unitAdminA: {
    email: 'unit.alpha@example.test',
    tambon: SYNTHETIC_TAMBON_A,
    role: 'UNIT_ADMIN',
    active: true,
  },
  staffB: {
    email: 'staff.beta@example.test',
    tambon: SYNTHETIC_TAMBON_B,
    role: 'STAFF',
    active: true,
  },
  multiTambonUnit: {
    email: 'unit.multi@example.test',
    tambon: `${SYNTHETIC_TAMBON_A},${SYNTHETIC_TAMBON_B}`,
    role: 'UNIT_ADMIN',
    active: true,
  },
  noTambonStaff: {
    email: 'noscope.staff@example.test',
    tambon: '',
    role: 'STAFF',
    active: true,
  },
  inactiveUser: {
    email: 'inactive.user@example.test',
    tambon: SYNTHETIC_TAMBON_A,
    role: 'STAFF',
    active: false,
  },
});

export function createSyntheticSheets() {
  return {
    USERS: [
      ['email', 'unit_code', 'tambon', 'role', 'active', 'added_at', 'notes'],
      [SYNTHETIC_USERS.superAdmin.email, '', '', 'SUPER_ADMIN', 'TRUE', '2026-01-01', 'synthetic'],
      [SYNTHETIC_USERS.unitAdminA.email, '00001', SYNTHETIC_TAMBON_A, 'UNIT_ADMIN', 'TRUE', '2026-01-01', 'synthetic'],
      [SYNTHETIC_USERS.staffB.email, '00002', SYNTHETIC_TAMBON_B, 'STAFF', 'TRUE', '2026-01-01', 'synthetic'],
      [SYNTHETIC_USERS.multiTambonUnit.email, '00003', `${SYNTHETIC_TAMBON_A},${SYNTHETIC_TAMBON_B}`, 'UNIT_ADMIN', 'TRUE', '2026-01-01', 'synthetic'],
      [SYNTHETIC_USERS.noTambonStaff.email, '', '', 'STAFF', 'TRUE', '2026-01-01', 'synthetic'],
      [SYNTHETIC_USERS.inactiveUser.email, '00004', SYNTHETIC_TAMBON_A, 'STAFF', 'FALSE', '2026-01-01', 'synthetic'],
    ],
    UNITS: [
      ['code', 'name', 'tambon', 'active'],
      ['00001', 'รพ.สต.ทดสอบ ก', SYNTHETIC_TAMBON_A, 'TRUE'],
      ['00002', 'รพ.สต.ทดสอบ ข', SYNTHETIC_TAMBON_B, 'TRUE'],
      ['00099', 'รพ.สต.ปิดใช้งาน', SYNTHETIC_TAMBON_C, 'FALSE'],
    ],
    META: [
      ['key', 'value'],
      ['NCDS_updatedAt', '01/01/2569 08:00'],
      ['NCDS_lastStatus', '✅ สำเร็จ — 3 แถว'],
      ['NCDS_lastRun', '01/01/2569 08:00:05'],
      ['CARB_updatedAt', '01/01/2569 08:01'],
      ['CARB_lastStatus', '✅ สำเร็จ — 2 แถว'],
      ['CARB_lastRun', '01/01/2569 08:01:05'],
      ['ELDERLY_WAIT_updatedAt', '01/01/2569 08:02'],
      ['ELDERLY_WAIT_lastStatus', '✅ สำเร็จ — 2 แถว'],
      ['ELDERLY_WAIT_lastRun', '01/01/2569 08:02:05'],
      ['ELDERLY_OK_updatedAt', '01/01/2569 08:03'],
      ['ELDERLY_OK_lastStatus', '✅ สำเร็จ — 3 แถว'],
      ['ELDERLY_OK_lastRun', '01/01/2569 08:03:05'],
    ],
    NCDS_DATA: [
      ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ', 'ผลการคัดกรอง'],
      ['1', 'ผู้ทดสอบ หนึ่ง', SYNTHETIC_TAMBON_A, 'อสม.ทดสอบ หนึ่ง', 'ปกติ'],
      ['2', 'ผู้ทดสอบ สอง', SYNTHETIC_TAMBON_B, 'อสม.ทดสอบ สอง', 'เสี่ยง'],
      ['3', 'ผู้ทดสอบ สาม', SYNTHETIC_TAMBON_C, 'อสม.ทดสอบ สาม', 'ปกติ'],
    ],
    CARB_DATA: [
      ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ', 'นับคาร์บ'],
      ['1', 'ผู้ทดสอบ สี่', SYNTHETIC_TAMBON_A, 'อสม.ทดสอบ หนึ่ง', 'ผ่าน'],
      ['2', 'ผู้ทดสอบ ห้า', SYNTHETIC_TAMBON_B, 'อสม.ทดสอบ สอง', 'รอติดตาม'],
    ],
    ELDERLY_WAIT: [
      ['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'หมู่ที่'],
      ['1', 'นาย', 'ผู้สูงอายุ รอหนึ่ง', SYNTHETIC_TAMBON_A, '1'],
      ['2', 'นาง', 'ผู้สูงอายุ รอสอง', SYNTHETIC_TAMBON_B, '2'],
    ],
    ELDERLY_OK: [
      [
        'ลำดับ',
        'คำนำหน้า',
        'ชื่อ-นามสกุล',
        'วัน/เดือน/ปี(เกิด)',
        'ตำบล',
        'ผลการคัดกรอง_ด้านที่ 1',
        'ด้านที่ 2',
        'ด้านที่ 9',
        'สรุปผล',
        'ผู้คัดกรอง',
      ],
      ['1', 'นาย', 'ผู้สูงอายุ คัดหนึ่ง', '1950-05-10', SYNTHETIC_TAMBON_A, 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'เจ้าหน้าที่ ทดสอบก'],
      ['2', 'นาง', 'ผู้สูงอายุ คัดสอง', '1952-08-20', SYNTHETIC_TAMBON_A, 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'เสี่ยง', 'เจ้าหน้าที่ ทดสอบก'],
      ['3', 'นาย', 'ผู้สูงอายุ คัดสาม', '1948-11-01', SYNTHETIC_TAMBON_B, 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'เจ้าหน้าที่ ทดสอบข'],
    ],
  };
}

export const SYNTHETIC_PROPERTIES = Object.freeze({
  OAUTH_CLIENT_ID: 'synthetic-client-id.apps.example.test',
  FRONTEND_URL: 'https://offline.invalid',
  OAUTH_REDIRECT_URI: 'https://offline.invalid/exec',
});
