// ============================================================
//  Setup.gs — Phase 2 step 2.10 (extracted from code.gs)
//  One-time setup functions (run from Apps Script Editor)
//  - setCredentials: UI prompt → store PID/Password in ScriptProperties
//  - setupTrigger: install time-driven trigger (every 6h) for fetchAll
// ============================================================

// ─────────────────────────────────────────────
//  Setup — รันครั้งแรกเท่านั้น
// ─────────────────────────────────────────────

/**
 * setCredentials()
 * บันทึก PID + Password ลง Script Properties (เข้ารหัสโดย Google)
 * รันครั้งเดียว — ไม่มีวันหมดอายุ ไม่ต้องทำซ้ำ
 *
 * ✅ ใช้ UI prompt รับ input ไม่ใส่ใน code → ป้องกัน leak ถ้า push git
 */
function setCredentials() {
  const ui = SpreadsheetApp.getUi();

  const pidRes = ui.prompt(
    'ตั้งค่า Credentials (1/2)',
    'กรอก PID สำหรับ 3doctor.hss.moph.go.th:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pidRes.getSelectedButton() !== ui.Button.OK) {
    console.log('⚠️ ยกเลิกการตั้งค่า credentials');
    return;
  }
  const pwdRes = ui.prompt(
    'ตั้งค่า Credentials (2/2)',
    'กรอก Password:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pwdRes.getSelectedButton() !== ui.Button.OK) {
    console.log('⚠️ ยกเลิกการตั้งค่า credentials');
    return;
  }

  const pid = (pidRes.getResponseText() || '').trim();
  const password = (pwdRes.getResponseText() || '').trim();
  if (!pid || !password) {
    ui.alert('❌ PID หรือ Password ว่าง — ไม่บันทึก');
    return;
  }

  PropertiesService.getScriptProperties().setProperties({
    [CONFIG.PROP_PID]:      pid,
    [CONFIG.PROP_PASSWORD]: password,
  });
  ui.alert('✅ บันทึก Credentials แล้ว\nรัน setupTrigger() เพื่อตั้ง auto-fetch');
  console.log('✅ บันทึก Credentials แล้ว (PID: ' + pid.substring(0, 3) + '...)');
}

/**
 * setupTrigger()
 * ตั้ง Time-driven Trigger ทุก 6 ชั่วโมง — รันแค่ครั้งเดียว
 */
function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => ["fetchAndStore","fetchAll","retryFetch"].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("fetchAll").timeBased().everyHours(6).create();
  PropertiesService.getScriptProperties().deleteProperty(CONFIG.RETRY_COUNT_KEY);
  console.log("✅ ตั้ง Trigger ทุก 6 ชั่วโมงแล้ว + reset retry count");
}
