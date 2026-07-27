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
 * setOAuthClientSecret — store Google OAuth Client Secret in ScriptProperties.
 *
 * Required for server-side OAuth code exchange. Get the secret from
 * Google Cloud Console → Credentials → OAuth Client ID (the secret shows
 * once at creation, or via "Client secret" field).
 *
 * Two modes:
 *   - With arg: `setOAuthClientSecret('GOCSPX-xxx')` — works from any context
 *   - Without arg: prompts via UI (Sheets-bound editor only)
 *
 * @param {string} [secretArg] - OAuth client secret (GOCSPX-...)
 * @return {{set: boolean, error?: string}}
 */
function setOAuthClientSecret(secretArg) {
  if (secretArg) {
    PropertiesService.getScriptProperties().setProperty(OAUTH_CLIENT_SECRET_PROP, secretArg);
    console.log('✅ OAUTH_CLIENT_SECRET stored in ScriptProperties');
    return { set: true };
  }
  let ui;
  try {
    ui = SpreadsheetApp.getUi();
  } catch (e) {
    const msg =
      '❌ setOAuthClientSecret requires secret argument.\n\n' +
      'Option A — Apps Script Editor wrapper:\n' +
      '  function _setSecret() {\n' +
      '    setOAuthClientSecret("GOCSPX-your-secret-here");\n' +
      '  }\n\n' +
      'Option B — Edit ScriptProperties directly via Apps Script Editor →\n' +
      '  Project Settings → Script properties → Add key OAUTH_CLIENT_SECRET';
    console.error(msg);
    return { set: false, error: 'secret argument required' };
  }
  const res = ui.prompt(
    'OAuth Client Secret',
    'วาง Client Secret (เริ่มต้นด้วย GOCSPX-):',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return { set: false, error: 'cancelled' };
  const secret = (res.getResponseText() || '').trim();
  if (!secret) {
    ui.alert('❌ Secret ว่าง — ไม่บันทึก');
    return { set: false, error: 'empty' };
  }
  PropertiesService.getScriptProperties().setProperty(OAUTH_CLIENT_SECRET_PROP, secret);
  ui.alert('✅ บันทึก OAuth Client Secret แล้ว');
  console.log('✅ OAUTH_CLIENT_SECRET stored');
  return { set: true };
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

// ─────────────────────────────────────────────
//  Phase 1 — Sheet schema + admin utilities (run once after deploy)
//  See plan jiggly-leaping-pinwheel.md
// ─────────────────────────────────────────────

/**
 * withRetry — wrap an Apps Script operation with timeout-aware retry.
 *
 * The Spreadsheet service occasionally throws transient timeouts under load
 * (typically on heavy operations like insertColumns or large batch writes).
 * This helper retries up to `maxAttempts` times with exponential backoff.
 *
 * @param {function} fn - Operation to attempt (no args)
 * @param {string} label - Description for logging
 * @param {number} [maxAttempts=3] - Max retry attempts
 * @return {*} Result of fn() on success
 * @throws {Error} Last error after all attempts fail
 */
function withRetry(fn, label, maxAttempts) {
  const attempts = maxAttempts || 3;
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return fn();
    } catch (e) {
      lastErr = e;
      const isTimeout = /timed?\s*out/i.test(e.message || '');
      if (i === attempts || !isTimeout) throw e;
      const backoffMs = 2000 * i;  // 2s, 4s, 6s
      console.warn({step: 'withRetry', label: label, attempt: i + '/' + attempts,
                    error: e.message, retryInMs: backoffMs});
      Utilities.sleep(backoffMs);
    }
  }
  throw lastErr;
}

/**
 * setupSheetsV2 — idempotent schema migration:
 *   1. Create USERS, UNITS, AUDIT_LOG sheets (if missing) with header row
 *   2. Add 'unit_code' leading column to all 4 data sheets (shifts existing
 *      columns right) + tag existing rows as 'LEGACY'
 *
 * Safe to run multiple times — each step checks current state before mutating.
 * Each operation is wrapped in `withRetry` to survive transient Spreadsheet
 * service timeouts. Partial success is reported (does not abort remaining
 * sheets on one failure).
 *
 * Works from any context (clasp run OR Sheets-bound Apps Script Editor) —
 * no UI calls, all output via console.log.
 *
 * @return {{created: Array.<string>, columnsAdded: Array.<string>, failed: Array.<string>}}
 */
function setupSheetsV2() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const result = { created: [], columnsAdded: [], failed: [] };

  // 1. Create directory sheets
  const sheetsToCreate = [
    { name: USER_SHEET,  header: ['email', 'unit_code', 'role', 'active', 'added_at', 'notes'] },
    { name: UNIT_SHEET,  header: ['code', 'name', 'tambon', 'active'] },
    { name: AUDIT_SHEET, header: ['timestamp', 'email', 'unit_code', 'action', 'details'] },
  ];
  sheetsToCreate.forEach(function(spec, idx) {
    if (idx > 0) Utilities.sleep(800);  // gentle pacing between sheet ops
    try {
      let sheet = ss.getSheetByName(spec.name);
      if (sheet) {
        console.log('⚠️ Sheet already exists: ' + spec.name);
        return;
      }
      withRetry(function() {
        sheet = ss.insertSheet(spec.name);
        sheet.appendRow(spec.header);
        sheet.getRange(1, 1, 1, spec.header.length)
             .setFontWeight('bold').setBackground('#1a5276').setFontColor('#ffffff');
      }, 'create sheet ' + spec.name);
      console.log('✅ Created sheet: ' + spec.name);
      result.created.push(spec.name);
    } catch (e) {
      console.error({step: 'setupSheetsV2', op: 'create', sheet: spec.name, error: e.message});
      result.failed.push(spec.name);
    }
  });

  // 2. Add 'unit_code' leading column to data sheets (shift existing right)
  //    This is the heaviest operation — insertColumns on sheets with 1000+ rows
  //    can timeout under load. Retry logic + pacing mitigates this.
  const dataSheets = [
    CONFIG.NCDS_SHEET_NAME,
    CONFIG.CARB_SHEET_NAME,
    CONFIG.ELDERLY_WAIT_SHEET,
    CONFIG.ELDERLY_OK_SHEET,
  ];
  dataSheets.forEach(function(name, idx) {
    if (idx > 0) Utilities.sleep(1500);  // heavier pacing — insertColumns is expensive
    try {
      const sheet = ss.getSheetByName(name);
      if (!sheet) {
        console.log('⚠️ Data sheet not found, skip: ' + name);
        return;
      }
      const a1 = sheet.getRange(1, 1).getValue();
      if (a1 === UNIT_CODE_COL) {
        console.log('⚠️ unit_code col already exists: ' + name);
        return;
      }
      withRetry(function() {
        sheet.insertColumns(1);  // shifts existing columns right (Apps Script API)
        sheet.getRange(1, 1).setValue(UNIT_CODE_COL).setFontWeight('bold');
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) {
          sheet.getRange(2, 1, lastRow - 1, 1).setValue('LEGACY');
        }
      }, 'add unit_code to ' + name);
      const tagged = Math.max(0, sheet.getLastRow() - 1);
      console.log('✅ unit_code column added to: ' + name + ' (' + tagged + ' rows tagged LEGACY)');
      result.columnsAdded.push(name);
    } catch (e) {
      console.error({step: 'setupSheetsV2', op: 'addColumn', sheet: name, error: e.message});
      result.failed.push(name);
    }
  });

  console.log('✅ setupSheetsV2 done: ' + result.created.length + ' sheets created, ' +
              result.columnsAdded.length + ' columns added, ' +
              result.failed.length + ' failed');
  if (result.failed.length > 0) {
    console.warn('⚠️ Failed operations — re-run setupSheetsV2() to retry (idempotent): ' +
                 result.failed.join(', '));
  }
  return result;
}

/**
 * setupFirstAdmin — bootstrap first SUPER_ADMIN in USERS sheet.
 *
 * ⚠ Requires email as argument — UI prompt removed (flaky across editor contexts).
 *
 * Usage:
 *   - **Apps Script Editor**: create a temporary wrapper, then Run it:
 *       function _setupMyAdmin() { setupFirstAdmin('your.email@gmail.com'); }
 *   - **clasp run** (requires API executable deployment):
 *       clasp run setupFirstAdmin '"your.email@gmail.com"'
 *   - **Edit USERS sheet directly** (no code):
 *       email | (blank unit_code) | SUPER_ADMIN | true | 2026-07-19 | manual
 *
 * @param {string} emailArg - Gmail address to add as SUPER_ADMIN
 * @return {{added: boolean, email?: string, error?: string}}
 */
function setupFirstAdmin(emailArg) {
  if (!emailArg || typeof emailArg !== 'string') {
    const msg =
      '❌ setupFirstAdmin requires email argument.\n\n' +
      'Option A — In Apps Script Editor, add this temp function then Run:\n' +
      '  function _setupMyAdmin() {\n' +
      '    setupFirstAdmin("your.email@gmail.com");\n' +
      '  }\n\n' +
      'Option B — Via clasp:\n' +
      '  clasp run setupFirstAdmin \'"your.email@gmail.com"\'\n\n' +
      'Option C — Edit USERS sheet directly (no code):\n' +
      '  email              | unit_code | role         | active | added_at  | notes\n' +
      '  your.email@gmail.com | (blank) | SUPER_ADMIN  | true   | 2026-07-19 | manual';
    console.error(msg);
    return { added: false, error: 'email argument required' };
  }

  const email = normalizeEmail(emailArg);
  if (!email || !/^[^@]+@[^.]+\./.test(email)) {
    return { added: false, error: 'invalid email: ' + emailArg };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(USER_SHEET);
  if (!sheet) {
    return { added: false, error: 'USERS sheet missing — run setupSheetsV2() first' };
  }
  sheet.appendRow([
    email,
    '',                  // unit_code blank for SUPER_ADMIN (district-wide)
    ROLES.SUPER_ADMIN,
    true,
    new Date(),
    'Bootstrapped via setupFirstAdmin()',
  ]);
  console.log('✅ SUPER_ADMIN added: ' + email);
  return { added: true, email: email };
}

/**
 * seedUnits — bulk-add รพ.สต. list to UNITS sheet.
 *
 * ⚠ Requires text argument — UI prompt removed (flaky across editor contexts).
 *
 * Usage:
 *   - **Apps Script Editor**: add temp wrapper, then Run:
 *       function _seedMyUnits() {
 *         seedUnits('10954|รพ.สต.ป่าแดด|ป่าแดด\\n10955|รพ.สต.ตูม|ตูม');
 *       }
 *   - **Edit UNITS sheet directly**: code | name | tambon | active
 *
 * @param {string} textArg - Multi-line string, one unit per line, format `code|name|tambon`
 * @return {{added: number, skipped: number, error?: string}}
 */
function seedUnits(textArg) {
  if (textArg === undefined || textArg === null) {
    const msg =
      '❌ seedUnits requires text argument.\n\n' +
      'Format: one unit per line, pipe-separated: code|name|tambon\n\n' +
      'Option A — Apps Script Editor wrapper:\n' +
      '  function _seedMyUnits() {\n' +
      '    seedUnits("10954|รพ.สต.ป่าแดด|ป่าแดด\\n10955|รพ.สต.ตูม|ตูม");\n' +
      '  }\n\n' +
      'Option B — Edit UNITS sheet directly: code | name | tambon | active';
    console.error(msg);
    return { added: 0, skipped: 0, error: 'text argument required' };
  }

  const text = String(textArg);
  const lines = text.split(/\r?\n/).map(function(s) { return s.trim(); })
                    .filter(function(s) { return s.length > 0; });
  if (lines.length === 0) {
    return { added: 0, skipped: 0, error: 'empty input' };
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(UNIT_SHEET);
  if (!sheet) {
    return { added: 0, skipped: 0, error: 'UNITS sheet missing — run setupSheetsV2() first' };
  }
  let added = 0, skipped = 0;
  lines.forEach(function(line) {
    const parts = line.split('|').map(function(s) { return s.trim(); });
    if (parts.length < 2) { skipped++; return; }
    sheet.appendRow([parts[0], parts[1], parts[2] || '', true]);
    added++;
  });
  console.log('✅ seedUnits: added=' + added + ', skipped=' + skipped);
  return { added: added, skipped: skipped };
}

/**
 * migrateLegacyData — backfill 'unit_code' = 'LEGACY' for data rows with empty
 * unit_code (e.g., rows added by legacy fetch before Phase 5).
 *
 * Works from any context — no UI calls.
 *
 * @return {{totalFilled: number, perSheet: Object}}
 */
function migrateLegacyData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dataSheets = [
    CONFIG.NCDS_SHEET_NAME,
    CONFIG.CARB_SHEET_NAME,
    CONFIG.ELDERLY_WAIT_SHEET,
    CONFIG.ELDERLY_OK_SHEET,
  ];
  let totalFilled = 0;
  const perSheet = {};
  dataSheets.forEach(function(name) {
    const sheet = ss.getSheetByName(name);
    if (!sheet) { perSheet[name] = -1; return; }
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) { perSheet[name] = 0; return; }
    const colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    let filled = 0;
    for (let i = 0; i < colA.length; i++) {
      if (!colA[i][0]) { colA[i][0] = 'LEGACY'; filled++; }
    }
    if (filled > 0) {
      sheet.getRange(2, 1, lastRow - 1, 1).setValues(colA);
    }
    totalFilled += filled;
    perSheet[name] = filled;
    console.log('  ' + name + ': ' + filled + ' rows backfilled');
  });
  console.log('✅ migrateLegacyData done — backfilled ' + totalFilled + ' row(s)');
  return { totalFilled: totalFilled, perSheet: perSheet };
}

/**
 * fixUnitCodeFormat — Phase 5 hotfix: repair unit_code column across all sheets
 * where Apps Script's setValues/appendRow auto-coercion stripped leading zeros.
 *
 * Background: writeToSheet() + appendAudit() wrote values via setValues/appendRow
 * without first setting text format, so "06413" was auto-coerced to 6413. Root
 * cause fixed (setNumberFormat('@') before write), but existing rows need repair.
 *
 * What this does:
 *   1. UNITS sheet column A (code) → format '@' + pad to 5 digits
 *   2. USERS sheet column B (unit_code) → format '@' + pad to 5 digits
 *   3. AUDIT_LOG column C (unit_code) → format '@' + pad to 5 digits
 *   4. Each of 4 data sheets column A (unit_code) → format '@' + pad to 5 digits
 *
 * Idempotent — safe to run multiple times. Skips sheets that don't exist.
 *
 * @return {{summary: Object}}
 */
function fixUnitCodeFormat() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const CODE_LEN = 5;
  const summary = {};

  // padColumn(sheet, colIdx): set text format + zero-pad numeric codes to CODE_LEN.
  // Returns count of values padded. Idempotent: codes already at CODE_LEN are skipped.
  // setNumberFormat('@') MUST be called before getValues()/setValues() so Sheets
  // doesn't re-coerce "06413" back to 6413 on write. See Sheet.gs writeToSheet.
  function padColumn(sheet, colIdx) {
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return 0;
    const range = sheet.getRange(2, colIdx, lastRow - 1, 1);
    range.setNumberFormat('@');
    const vals = range.getValues();
    let padded = 0;
    for (let i = 0; i < vals.length; i++) {
      const str = String(vals[i][0] == null ? '' : vals[i][0]).trim();
      // Match pure-digit strings shorter than CODE_LEN. String(6413) === '6413'
      // so this handles both number and string-typed cells uniformly.
      if (/^\d+$/.test(str) && str.length < CODE_LEN) {
        vals[i][0] = str.padStart(CODE_LEN, '0');
        padded++;
      }
    }
    range.setValues(vals);
    return padded;
  }

  const targets = [
    { name: UNIT_SHEET,                 col: 1 },  // code
    { name: USER_SHEET,                 col: 2 },  // unit_code
    { name: AUDIT_SHEET,                col: 3 },  // unit_code
    { name: CONFIG.NCDS_SHEET_NAME,     col: 1 },  // unit_code (Phase 5 injected)
    { name: CONFIG.CARB_SHEET_NAME,     col: 1 },
    { name: CONFIG.ELDERLY_WAIT_SHEET,  col: 1 },
    { name: CONFIG.ELDERLY_OK_SHEET,    col: 1 },
  ];

  targets.forEach(function(t) {
    const sheet = ss.getSheetByName(t.name);
    if (!sheet) { summary[t.name] = 'missing'; return; }
    const padded = padColumn(sheet, t.col);
    summary[t.name] = padded + ' padded (col ' + t.col + ')';
    console.log('  ' + t.name + ' col ' + t.col + ': ' + padded + ' codes padded');
  });

  console.log('✅ fixUnitCodeFormat done: ' + JSON.stringify(summary));
  return { summary: summary };
}

/**
 * debugUserUnitCode — inspect raw USERS sheet state for a given email.
 *
 * Prints 3 views of the unit_code cell:
 *   - getValues()        → underlying typed value (number vs string)
 *   - getDisplayValues() → formatted display string
 *   - getNumberFormat()  → cell format (e.g. '@' text, '0' number, 'General')
 *
 * Use to diagnose why readUsers() returns "6413" instead of "06413":
 *   - If raw value is Number 6413 → USERS sheet column B needs fixUnitCodeFormat()
 *   - If raw value is String "06413" but getDisplayValues shows "6413" → format issue
 *   - If both show "06413" → bug is elsewhere (readUsers, session cache, etc.)
 *
 * @param {string} email - Email to look up (case-insensitive)
 * @return {{email: string, raw: *, display: string, format: string}}
 */
function debugUserUnitCode(email) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(USER_SHEET);
  if (!sheet) {
    console.error('USERS sheet not found');
    return null;
  }
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    console.error('USERS sheet empty');
    return null;
  }

  // Read raw typed values + display values + cell format
  const rawValues = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const dispValues = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
  const colBFormats = sheet.getRange(2, 2, lastRow - 1, 1).getNumberFormats();

  const target = (email || '').toLowerCase().trim();
  for (let i = 0; i < rawValues.length; i++) {
    if (String(rawValues[i][0]).toLowerCase().trim() === target) {
      const raw = rawValues[i][1];
      const result = {
        email:   rawValues[i][0],
        raw_value: raw,
        raw_type: typeof raw,
        raw_asString: String(raw),
        display_value: dispValues[i][1],
        cell_format: colBFormats[i][0],
        diagnosis: '',
      };
      if (typeof raw === 'number') {
        result.diagnosis = '❌ USERS column B has NUMBER value — run fixUnitCodeFormat() to convert to padded text';
      } else if (typeof raw === 'string' && /^\d+$/.test(raw) && raw.length < 5) {
        result.diagnosis = '❌ USERS column B has SHORT string — run fixUnitCodeFormat() to pad to 5 digits';
      } else if (typeof raw === 'string' && raw.length === 5 && /^0\d+$/.test(raw)) {
        result.diagnosis = '✅ USERS column B is correct padded text — bug is elsewhere';
      } else {
        result.diagnosis = '⚠️ Unexpected value — inspect manually';
      }
      console.log('debugUserUnitCode result:', JSON.stringify(result, null, 2));
      return result;
    }
  }
  console.error('Email not found in USERS sheet:', email);
  return null;
}

/**
 * debugAllUsersUnitCode — no-arg diagnostic that dumps ALL USERS rows.
 *
 * Apps Script Editor doesn't let you pass args when clicking "Run", so this
 * wrapper takes no parameters — just dumps every row's raw value + display
 * value + cell format for unit_code (column B). Run from the editor, then
 * read the console output.
 *
 * @return {Array.<Object>}
 */
function debugAllUsersUnitCode() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(USER_SHEET);
  if (!sheet) {
    console.error('USERS sheet not found');
    return [];
  }
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    console.error('USERS sheet empty');
    return [];
  }

  const rawValues = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  const dispValues = sheet.getRange(2, 1, lastRow - 1, 4).getDisplayValues();
  const colBFormats = sheet.getRange(2, 2, lastRow - 1, 1).getNumberFormats();

  const report = rawValues.map(function(row, i) {
    const raw = row[1];
    let diagnosis = '';
    if (typeof raw === 'number') {
      diagnosis = 'NUMBER (run fixUnitCodeFormat)';
    } else if (typeof raw === 'string' && /^\d+$/.test(raw) && raw.length < 5) {
      diagnosis = 'SHORT STRING (run fixUnitCodeFormat)';
    } else if (typeof raw === 'string' && raw.length === 5 && /^0\d+$/.test(raw)) {
      diagnosis = 'OK';
    } else {
      diagnosis = 'OTHER';
    }
    return {
      email: row[0],
      raw: raw,
      type: typeof raw,
      display: dispValues[i][1],
      format: colBFormats[i][0] || '(default)',
      status: diagnosis,
    };
  });

  console.log('=== USERS column B diagnostic ===');
  report.forEach(function(r) {
    console.log(JSON.stringify(r));
  });
  console.log('=== Total: ' + report.length + ' users ===');
  return report;
}

// ─────────────────────────────────────────────
// Phase 5 — Data analysis + unit mapping helpers
// ─────────────────────────────────────────────

/**
 * analyzeUnitData — Phase 5 Step 0: analyze existing Sheets to find unit identifiers.
 *
 * Reads NCDS_DATA, CARB_DATA (สังกัดหน่วยบริการ column) + ELDERLY_WAIT (อสม.รับผิดชอบ)
 * + ELDERLY_OK (ผู้คัดกรอง) → reports:
 *   - Unique unit names from NCDS/CARB
 *   - Screener→unit mapping coverage (% of elderly records mappable)
 *   - Unmappable names (พยาบาล/เจ้าหน้าที่ not in NCDS_DATA)
 *
 * Run BEFORE implementing Phase 5 cutover to assess data quality.
 */
function analyzeUnitData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  console.log('=== Phase 5 Data Analysis ===\n');

  // 1. Build screener→unit map from NCDS_DATA
  var ncdsSheet = ss.getSheetByName(CONFIG.NCDS_SHEET_NAME);
  var screenerMap = {};
  var ncdsUnits = {};
  if (ncdsSheet && ncdsSheet.getLastRow() > 1) {
    var ncdsData = ncdsSheet.getDataRange().getValues();
    var ncdsHeaders = ncdsData[0];
    var nameIdx = ncdsHeaders.indexOf('ชื่อ-นามสกุล');
    var unitIdx = ncdsHeaders.indexOf('สังกัดหน่วยบริการ');
    console.log('NCDS_DATA: ' + (ncdsData.length - 1) + ' rows, name col=' + nameIdx + ', unit col=' + unitIdx);
    if (nameIdx >= 0 && unitIdx >= 0) {
      for (var i = 1; i < ncdsData.length; i++) {
        var name = normalizeName(ncdsData[i][nameIdx]);
        var unit = ncdsData[i][unitIdx];
        if (name && unit) {
          screenerMap[name] = unit;
          ncdsUnits[unit] = (ncdsUnits[unit] || 0) + 1;
        }
      }
    }
  }
  console.log('\n--- Unique units from NCDS_DATA ---');
  Object.keys(ncdsUnits).sort().forEach(function(u) {
    console.log('  ' + u + ': ' + ncdsUnits[u] + ' อสม.');
  });

  // 2. Check CARB_DATA
  var carbSheet = ss.getSheetByName(CONFIG.CARB_SHEET_NAME);
  if (carbSheet && carbSheet.getLastRow() > 1) {
    var carbData = carbSheet.getDataRange().getValues();
    var carbHeaders = carbData[0];
    var carbUnitIdx = carbHeaders.indexOf('สังกัดหน่วยบริการ');
    console.log('\nCARB_DATA: ' + (carbData.length - 1) + ' rows, unit col=' + carbUnitIdx);
  }

  // 3. Check ELDERLY_WAIT mapping coverage
  var ewSheet = ss.getSheetByName(CONFIG.ELDERLY_WAIT_SHEET);
  if (ewSheet && ewSheet.getLastRow() > 1) {
    var ewData = ewSheet.getDataRange().getValues();
    var ewHeaders = ewData[0];
    var ewScreenerIdx = ewHeaders.indexOf('อสม.รับผิดชอบ');
    var ewTotal = ewData.length - 1;
    var ewMapped = 0;
    var ewUnmapped = {};
    if (ewScreenerIdx >= 0) {
      for (var j = 1; j < ewData.length; j++) {
        var ewName = normalizeName(ewData[j][ewScreenerIdx]);
        if (ewName && screenerMap[ewName]) ewMapped++;
        else if (ewName) ewUnmapped[ewData[j][ewScreenerIdx]] = (ewUnmapped[ewData[j][ewScreenerIdx]] || 0) + 1;
      }
    }
    console.log('\n--- ELDERLY_WAIT mapping ---');
    console.log('  Total: ' + ewTotal + ' | Mapped: ' + ewMapped + ' (' + Math.round(ewMapped/ewTotal*100) + '%)');
    var unmappedKeys = Object.keys(ewUnmapped).sort(function(a,b){ return ewUnmapped[b] - ewUnmapped[a]; });
    console.log('  Top 10 unmapped screeners:');
    unmappedKeys.slice(0, 10).forEach(function(n) { console.log('    ' + n + ' (' + ewUnmapped[n] + ' rows)'); });
  }

  // 4. Check ELDERLY_OK mapping coverage
  var eoSheet = ss.getSheetByName(CONFIG.ELDERLY_OK_SHEET);
  if (eoSheet && eoSheet.getLastRow() > 1) {
    var eoData = eoSheet.getDataRange().getValues();
    var eoHeaders = eoData[0];
    var eoScreenerIdx = eoHeaders.indexOf('ผู้คัดกรอง');
    var eoTotal = eoData.length - 1;
    var eoMapped = 0;
    var eoUnmapped = {};
    if (eoScreenerIdx >= 0) {
      for (var k = 1; k < eoData.length; k++) {
        var eoName = normalizeName(eoData[k][eoScreenerIdx]);
        if (eoName && screenerMap[eoName]) eoMapped++;
        else if (eoName) eoUnmapped[eoData[k][eoScreenerIdx]] = (eoUnmapped[eoData[k][eoScreenerIdx]] || 0) + 1;
      }
    }
    console.log('\n--- ELDERLY_OK mapping ---');
    console.log('  Total: ' + eoTotal + ' | Mapped: ' + eoMapped + ' (' + (eoTotal > 0 ? Math.round(eoMapped/eoTotal*100) : 0) + '%)');
    var eoUnmappedKeys = Object.keys(eoUnmapped).sort(function(a,b){ return eoUnmapped[b] - eoUnmapped[a]; });
    console.log('  Top 10 unmapped screeners:');
    eoUnmappedKeys.slice(0, 10).forEach(function(n) { console.log('    ' + n + ' (' + eoUnmapped[n] + ' rows)'); });
  }

  console.log('\n=== Analysis complete ===');
  console.log('Screener map size: ' + Object.keys(screenerMap).length);
  console.log('Unique units: ' + Object.keys(ncdsUnits).length);
}

/**
 * autoPopulateUnits — Phase 5 Step 2: read unique สังกัดหน่วยบริการ from
 * NCDS_DATA + CARB_DATA → write to UNITS sheet automatically.
 *
 * Idempotent — checks for existing entries before adding.
 * Run after analyzeUnitData() to verify coverage.
 */
function autoPopulateUnits() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ncdsSheet = ss.getSheetByName(CONFIG.NCDS_SHEET_NAME);
  var unitSheet = ss.getSheetByName(UNIT_SHEET);
  if (!ncdsSheet || !unitSheet) {
    console.error('NCDS_DATA or UNITS sheet not found');
    return;
  }

  // 1. Collect unique units from NCDS_DATA
  var ncdsData = ncdsSheet.getDataRange().getValues();
  var ncdsHeaders = ncdsData[0];
  var unitIdx = ncdsHeaders.indexOf('สังกัดหน่วยบริการ');
  if (unitIdx < 0) {
    console.error('Column สังกัดหน่วยบริการ not found in NCDS_DATA');
    return;
  }

  var unitCounts = {};
  for (var i = 1; i < ncdsData.length; i++) {
    var unit = ncdsData[i][unitIdx];
    if (unit) unitCounts[unit] = (unitCounts[unit] || 0) + 1;
  }

  // 2. Read existing UNITS sheet entries
  var existing = {};
  var existingData = unitSheet.getDataRange().getValues();
  for (var j = 1; j < existingData.length; j++) {
    if (existingData[j][1]) existing[existingData[j][1]] = true;
  }

  // 3. Add new units
  var added = 0;
  var code = existingData.length;
  Object.keys(unitCounts).sort().forEach(function(unitName) {
    if (!existing[unitName]) {
      code++;
      unitSheet.appendRow([code, unitName, '', true]);
      added++;
      console.log('✅ Added: ' + unitName + ' (code=' + code + ', ' + unitCounts[unitName] + ' อสม.)');
    } else {
      console.log('⚠️ Already exists: ' + unitName);
    }
  });

  console.log('=== autoPopulateUnits done: ' + added + ' new units added ===');
  return { added: added, total: Object.keys(unitCounts).length };
}
