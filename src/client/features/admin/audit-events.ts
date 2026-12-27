/** What a reader calls the events of the audit log. */
const EVENT_NAMES: Record<string, string> = {
  LOGIN_SUCCESS: 'เข้าสู่ระบบ',
  LOGIN_DENIED: 'เข้าสู่ระบบไม่ได้',
  VIEW_PERSONAL_DETAIL: 'ดูรายละเอียดประชากร',
  VIEW_SYNC_STATUS: 'ดูสถานะการซิงก์',
  RUN_FETCH: 'ซิงก์ข้อมูล',
  SYNC_REFUSED: 'ไม่รับไฟล์ที่ข้อมูลไม่ครบ',
  SYNC_COLUMNS_CHANGED: 'คอลัมน์ในไฟล์ต้นทางเปลี่ยนไป',
  ADMIN_USER_CREATE: 'เพิ่มบัญชี',
  ADMIN_USER_UPDATE: 'แก้ไขบัญชี',
  TEST_SESSION_CREATE: 'เปิดบัญชีทดสอบ',
  TEST_SESSION_REVOKE: 'ปิดบัญชีทดสอบ',
};

/** An event of an older version keeps its code. */
export const nameEvent = (action: string) => EVENT_NAMES[action] ?? action;
