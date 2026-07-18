// ============================================================
//  Setup.gs — one-time setup functions (run from Apps Script Editor)
//  - setCredentials: UI prompt → store PID/Password in ScriptProperties
//  - setupTrigger: install time-driven trigger (every 6h) for fetchAll
//  - setupTestTrigger: install daily test trigger (07:00 Bangkok) for runAllTests
//  - removeTestTrigger: uninstall test trigger
// ============================================================

// ─────────────────────────────────────────────
//  Setup — รันครั้งแรกเท่านั้น
// ─────────────────────────────────────────────

/**
 * Prompts user for PID + Password and stores them in Script Properties.
 * Encrypted by Google at rest. Run once — values persist indefinitely.
 *
 * Security: uses UI.prompt (not hardcoded) → no leak if code is pushed to git.
 *
 * @return {void}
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
 * Installs a time-driven trigger to run fetchAll every 6 hours.
 * Cleans up old triggers (fetchAndStore/fetchAll/retryFetch) before creating.
 * Resets RETRY_COUNT property. Run once — trigger persists.
 *
 * @return {void}
 */
function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => ["fetchAndStore","fetchAll","retryFetch"].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("fetchAll").timeBased().everyHours(6).create();
  PropertiesService.getScriptProperties().deleteProperty(CONFIG.RETRY_COUNT_KEY);
  console.log("✅ ตั้ง Trigger ทุก 6 ชั่วโมงแล้ว + reset retry count");
}

/**
 * setupTestTrigger — install daily trigger for runAllTests at 07:00 Bangkok.
 * Removes existing test trigger first (idempotent — safe to call multiple times).
 *
 * Once installed: tests run automatically every day → if test fails,
 * Stackdriver Error Reporting auto-notifies (§3.2 pattern).
 *
 * @return {void}
 */
function setupTestTrigger() {
  const HANDLER = 'runAllTests';

  // Dedup: remove existing test trigger (context7 import-csv pattern)
  ScriptApp.getProjectTriggers()
    .filter(function(t) { return t.getHandlerFunction() === HANDLER; })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });

  // Create daily 07:00 trigger (Bangkok timezone via manifest)
  ScriptApp.newTrigger(HANDLER)
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .create();

  console.log("✅ Test trigger installed: runAllTests daily at 07:00 Bangkok");
}

/**
 * removeTestTrigger — uninstall test trigger (cleanup).
 * Useful when disabling auto-test or before re-installing with different schedule.
 *
 * @return {void}
 */
function removeTestTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function(t) { return t.getHandlerFunction() === 'runAllTests'; })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });
  console.log("✅ Test trigger removed");
}
