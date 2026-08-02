// ============================================================
//  Setup.gs โ€” one-time setup functions (run from Apps Script Editor)
//  - setCredentials: UI prompt โ’ store PID/Password in ScriptProperties
//  - setupTrigger: install time-driven trigger (every 6h) for fetchAll
//  - setupTestTrigger: install daily test trigger (07:00 Bangkok) for runAllTests
//  - removeTestTrigger: uninstall test trigger
// ============================================================

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Setup โ€” เธฃเธฑเธเธเธฃเธฑเนเธเนเธฃเธเน€เธ—เนเธฒเธเธฑเนเธ
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * Prompts user for PID + Password and stores them in Script Properties.
 * Encrypted by Google at rest. Run once โ€” values persist indefinitely.
 *
 * Security: uses UI.prompt (not hardcoded) โ’ no leak if code is pushed to git.
 *
 * @return {void}
 */
function setCredentials() {
  const ui = SpreadsheetApp.getUi();

  const pidRes = ui.prompt(
    'เธ•เธฑเนเธเธเนเธฒ Credentials (1/2)',
    'เธเธฃเธญเธ PID เธชเธณเธซเธฃเธฑเธ 3doctor.hss.moph.go.th:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pidRes.getSelectedButton() !== ui.Button.OK) {
    console.log('โ ๏ธ เธขเธเน€เธฅเธดเธเธเธฒเธฃเธ•เธฑเนเธเธเนเธฒ credentials');
    return;
  }
  const pwdRes = ui.prompt(
    'เธ•เธฑเนเธเธเนเธฒ Credentials (2/2)',
    'เธเธฃเธญเธ Password:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pwdRes.getSelectedButton() !== ui.Button.OK) {
    console.log('โ ๏ธ เธขเธเน€เธฅเธดเธเธเธฒเธฃเธ•เธฑเนเธเธเนเธฒ credentials');
    return;
  }

  const pid = (pidRes.getResponseText() || '').trim();
  const password = (pwdRes.getResponseText() || '').trim();
  if (!pid || !password) {
    ui.alert('โ PID เธซเธฃเธทเธญ Password เธงเนเธฒเธ โ€” เนเธกเนเธเธฑเธเธ—เธถเธ');
    return;
  }

  PropertiesService.getScriptProperties().setProperties({
    [CONFIG.PROP_PID]:      pid,
    [CONFIG.PROP_PASSWORD]: password,
  });
  ui.alert('โ… เธเธฑเธเธ—เธถเธ Credentials เนเธฅเนเธง\nเธฃเธฑเธ setupTrigger() เน€เธเธทเนเธญเธ•เธฑเนเธ auto-fetch');
  console.log('โ… เธเธฑเธเธ—เธถเธ Credentials เนเธฅเนเธง (PID: ' + pid.substring(0, 3) + '...)');
}

/**
 * setOAuthClientSecret โ€” store Google OAuth Client Secret in ScriptProperties.
 *
 * Required for server-side OAuth code exchange. Get the secret from
 * Google Cloud Console โ’ Credentials โ’ OAuth Client ID (the secret shows
 * once at creation, or via "Client secret" field).
 *
 * Two modes:
 *   - With arg: `setOAuthClientSecret('GOCSPX-xxx')` โ€” works from any context
 *   - Without arg: prompts via UI (Sheets-bound editor only)
 *
 * @param {string} [secretArg] - OAuth client secret (GOCSPX-...)
 * @return {{set: boolean, error?: string}}
 */
function setOAuthClientSecret(secretArg) {
  if (secretArg) {
    PropertiesService.getScriptProperties().setProperty(OAUTH_CLIENT_SECRET_PROP, secretArg);
    console.log('โ… OAUTH_CLIENT_SECRET stored in ScriptProperties');
    return { set: true };
  }
  let ui;
  try {
    ui = SpreadsheetApp.getUi();
  } catch (e) {
    const msg =
      'โ setOAuthClientSecret requires secret argument.\n\n' +
      'Option A โ€” Apps Script Editor wrapper:\n' +
      '  function _setSecret() {\n' +
      '    setOAuthClientSecret("GOCSPX-your-secret-here");\n' +
      '  }\n\n' +
      'Option B โ€” Edit ScriptProperties directly via Apps Script Editor โ’\n' +
      '  Project Settings โ’ Script properties โ’ Add key OAUTH_CLIENT_SECRET';
    console.error(msg);
    return { set: false, error: 'secret argument required' };
  }
  const res = ui.prompt(
    'OAuth Client Secret',
    'เธงเธฒเธ Client Secret (เน€เธฃเธดเนเธกเธ•เนเธเธ”เนเธงเธข GOCSPX-):',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return { set: false, error: 'cancelled' };
  const secret = (res.getResponseText() || '').trim();
  if (!secret) {
    ui.alert('โ Secret เธงเนเธฒเธ โ€” เนเธกเนเธเธฑเธเธ—เธถเธ');
    return { set: false, error: 'empty' };
  }
  PropertiesService.getScriptProperties().setProperty(OAUTH_CLIENT_SECRET_PROP, secret);
  ui.alert('โ… เธเธฑเธเธ—เธถเธ OAuth Client Secret เนเธฅเนเธง');
  console.log('โ… OAUTH_CLIENT_SECRET stored');
  return { set: true };
}

/**
 * Installs a time-driven trigger to run fetchAll every 6 hours.
 * Cleans up old triggers (fetchAndStore/fetchAll/retryFetch) before creating.
 * Resets RETRY_COUNT property. Run once โ€” trigger persists.
 *
 * @return {void}
 */
function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => ["fetchAndStore","fetchAll","retryFetch"].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("fetchAll").timeBased().everyHours(6).create();
  PropertiesService.getScriptProperties().deleteProperty(CONFIG.RETRY_COUNT_KEY);
  console.log("โ… เธ•เธฑเนเธ Trigger เธ—เธธเธ 6 เธเธฑเนเธงเนเธกเธเนเธฅเนเธง + reset retry count");
}

/**
 * setupTestTrigger โ€” install daily trigger for runAllTests at 07:00 Bangkok.
 * Removes existing test trigger first (idempotent โ€” safe to call multiple times).
 *
 * Once installed: tests run automatically every day โ’ if test fails,
 * Stackdriver Error Reporting auto-notifies (ยง3.2 pattern).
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

  console.log("โ… Test trigger installed: runAllTests daily at 07:00 Bangkok");
}

/**
 * removeTestTrigger โ€” uninstall test trigger (cleanup).
 * Useful when disabling auto-test or before re-installing with different schedule.
 *
 * @return {void}
 */
function removeTestTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function(t) { return t.getHandlerFunction() === 'runAllTests'; })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });
  console.log("โ… Test trigger removed");
}

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Phase 1 โ€” Sheet schema + admin utilities (run once after deploy)
//  See plan jiggly-leaping-pinwheel.md
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * withRetry โ€” wrap an Apps Script operation with timeout-aware retry.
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
 * setupSheetsV2 โ€” idempotent schema migration:
 *   1. Create USERS, UNITS, AUDIT_LOG sheets (if missing) with header row
 *   2. Add 'unit_code' leading column to all 4 data sheets (shifts existing
 *      columns right) + tag existing rows as 'LEGACY'
 *
 * Safe to run multiple times โ€” each step checks current state before mutating.
 * Each operation is wrapped in `withRetry` to survive transient Spreadsheet
 * service timeouts. Partial success is reported (does not abort remaining
 * sheets on one failure).
 *
 * Works from any context (clasp run OR Sheets-bound Apps Script Editor) โ€”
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
        console.log('โ ๏ธ Sheet already exists: ' + spec.name);
        return;
      }
      withRetry(function() {
        sheet = ss.insertSheet(spec.name);
        sheet.appendRow(spec.header);
        sheet.getRange(1, 1, 1, spec.header.length)
             .setFontWeight('bold').setBackground('#1a5276').setFontColor('#ffffff');
      }, 'create sheet ' + spec.name);
      console.log('โ… Created sheet: ' + spec.name);
      result.created.push(spec.name);
    } catch (e) {
      console.error({step: 'setupSheetsV2', op: 'create', sheet: spec.name, error: e.message});
      result.failed.push(spec.name);
    }
  });

  // 2. Add 'unit_code' leading column to data sheets (shift existing right)
  //    This is the heaviest operation โ€” insertColumns on sheets with 1000+ rows
  //    can timeout under load. Retry logic + pacing mitigates this.
  const dataSheets = [
    CONFIG.NCDS_SHEET_NAME,
    CONFIG.CARB_SHEET_NAME,
    CONFIG.ELDERLY_WAIT_SHEET,
    CONFIG.ELDERLY_OK_SHEET,
  ];
  dataSheets.forEach(function(name, idx) {
    if (idx > 0) Utilities.sleep(1500);  // heavier pacing โ€” insertColumns is expensive
    try {
      const sheet = ss.getSheetByName(name);
      if (!sheet) {
        console.log('โ ๏ธ Data sheet not found, skip: ' + name);
        return;
      }
      const a1 = sheet.getRange(1, 1).getValue();
      if (a1 === UNIT_CODE_COL) {
        console.log('โ ๏ธ unit_code col already exists: ' + name);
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
      console.log('โ… unit_code column added to: ' + name + ' (' + tagged + ' rows tagged LEGACY)');
      result.columnsAdded.push(name);
    } catch (e) {
      console.error({step: 'setupSheetsV2', op: 'addColumn', sheet: name, error: e.message});
      result.failed.push(name);
    }
  });

  console.log('โ… setupSheetsV2 done: ' + result.created.length + ' sheets created, ' +
              result.columnsAdded.length + ' columns added, ' +
              result.failed.length + ' failed');
  if (result.failed.length > 0) {
    console.warn('โ ๏ธ Failed operations โ€” re-run setupSheetsV2() to retry (idempotent): ' +
                 result.failed.join(', '));
  }
  return result;
}

/**
 * setupFirstAdmin โ€” bootstrap first SUPER_ADMIN in USERS sheet.
 *
 * โ  Requires email as argument โ€” UI prompt removed (flaky across editor contexts).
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
      'โ setupFirstAdmin requires email argument.\n\n' +
      'Option A โ€” In Apps Script Editor, add this temp function then Run:\n' +
      '  function _setupMyAdmin() {\n' +
      '    setupFirstAdmin("your.email@gmail.com");\n' +
      '  }\n\n' +
      'Option B โ€” Via clasp:\n' +
      '  clasp run setupFirstAdmin \'"your.email@gmail.com"\'\n\n' +
      'Option C โ€” Edit USERS sheet directly (no code):\n' +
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
    return { added: false, error: 'USERS sheet missing โ€” run setupSheetsV2() first' };
  }
  sheet.appendRow([
    email,
    '',                  // unit_code blank for SUPER_ADMIN (district-wide)
    ROLES.SUPER_ADMIN,
    true,
    new Date(),
    'Bootstrapped via setupFirstAdmin()',
  ]);
  console.log('โ… SUPER_ADMIN added: ' + email);
  return { added: true, email: email };
}

/**
 * seedUnits โ€” bulk-add เธฃเธ.เธชเธ•. list to UNITS sheet.
 *
 * โ  Requires text argument โ€” UI prompt removed (flaky across editor contexts).
 *
 * Usage:
 *   - **Apps Script Editor**: add temp wrapper, then Run:
 *       function _seedMyUnits() {
 *         seedUnits('10954|เธฃเธ.เธชเธ•.เธเนเธฒเนเธ”เธ”|เธเนเธฒเนเธ”เธ”\\n10955|เธฃเธ.เธชเธ•.เธ•เธนเธก|เธ•เธนเธก');
 *       }
 *   - **Edit UNITS sheet directly**: code | name | tambon | active
 *
 * @param {string} textArg - Multi-line string, one unit per line, format `code|name|tambon`
 * @return {{added: number, skipped: number, error?: string}}
 */
function seedUnits(textArg) {
  if (textArg === undefined || textArg === null) {
    const msg =
      'โ seedUnits requires text argument.\n\n' +
      'Format: one unit per line, pipe-separated: code|name|tambon\n\n' +
      'Option A โ€” Apps Script Editor wrapper:\n' +
      '  function _seedMyUnits() {\n' +
      '    seedUnits("10954|เธฃเธ.เธชเธ•.เธเนเธฒเนเธ”เธ”|เธเนเธฒเนเธ”เธ”\\n10955|เธฃเธ.เธชเธ•.เธ•เธนเธก|เธ•เธนเธก");\n' +
      '  }\n\n' +
      'Option B โ€” Edit UNITS sheet directly: code | name | tambon | active';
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
    return { added: 0, skipped: 0, error: 'UNITS sheet missing โ€” run setupSheetsV2() first' };
  }
  let added = 0, skipped = 0;
  lines.forEach(function(line) {
    const parts = line.split('|').map(function(s) { return s.trim(); });
    if (parts.length < 2) { skipped++; return; }
    sheet.appendRow([parts[0], parts[1], parts[2] || '', true]);
    added++;
  });
  console.log('โ… seedUnits: added=' + added + ', skipped=' + skipped);
  return { added: added, skipped: skipped };
}

/**
 * migrateLegacyData โ€” backfill 'unit_code' = 'LEGACY' for data rows with empty
 * unit_code (e.g., rows added by legacy fetch before Phase 5).
 *
 * Works from any context โ€” no UI calls.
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
  console.log('โ… migrateLegacyData done โ€” backfilled ' + totalFilled + ' row(s)');
  return { totalFilled: totalFilled, perSheet: perSheet };
}

/**
 * populateUnitTambons - read NCDS_DATA, build unit_code -> tambon mapping
 * from actual records, write tambon to UNITS sheet.
 *
 * Why needed: autoPopulateUnits created UNITS entries with code + name but
 * LEFT tambon column empty. computeUserScope Path 2 (unit_code -> UNITS -> tambon)
 * needs UNITS.tambon populated for tambon-based scoping to work.
 *
 * Idempotent - skips units that already have tambon. Safe to re-run.
 *
 * @return {{updated: number, skipped: number, missing: number}}
 */
function populateUnitTambons() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ncdsSheet = ss.getSheetByName(CONFIG.NCDS_SHEET_NAME);
  var unitSheet = ss.getSheetByName(UNIT_SHEET);
  if (!ncdsSheet || !unitSheet) {
    console.error('NCDS_DATA or UNITS sheet not found');
    return { error: 'sheet not found' };
  }

  // 1. Build unit_code -> tambon mapping from NCDS_DATA records
  var ncdsData = ncdsSheet.getDataRange().getValues();
  var ncdsHeaders = ncdsData[0];
  var nUnitCode = ncdsHeaders.indexOf(UNIT_CODE_COL);
  var nTambon = ncdsHeaders.indexOf('\u0E15\u0E33\u0E1A\u0E25');
  if (nUnitCode === -1 || nTambon === -1) {
    console.error('NCDS_DATA missing unit_code or tambon column');
    return { error: 'NCDS_DATA missing columns' };
  }

  var codeToTambon = {};
  for (var i = 1; i < ncdsData.length; i++) {
    var code = String(ncdsData[i][nUnitCode] || '').trim();
    var tambon = String(ncdsData[i][nTambon] || '').trim();
    if (code && tambon && !codeToTambon[code]) {
      codeToTambon[code] = tambon;
    }
  }
  console.log('Built unit_code->tambon mapping: ' + Object.keys(codeToTambon).length + ' entries');

  // 2. Write tambon to UNITS sheet (skip if already populated)
  var unitData = unitSheet.getDataRange().getDisplayValues();
  var unitHeaders = unitData[0];
  var uCodeIdx = unitHeaders.indexOf('code');
  var uTambonIdx = unitHeaders.indexOf('tambon');
  if (uCodeIdx === -1 || uTambonIdx === -1) {
    console.error('UNITS sheet missing code or tambon column');
    return { error: 'UNITS missing columns' };
  }

  var updated = 0, skipped = 0, missing = 0;
  for (var j = 1; j < unitData.length; j++) {
    var existing = String(unitData[j][uTambonIdx] || '').trim();
    if (existing) { skipped++; continue; }

    var uCode = String(unitData[j][uCodeIdx] || '').trim();
    var tambon = codeToTambon[uCode];
    if (tambon) {
      unitSheet.getRange(j + 1, uTambonIdx + 1).setValue(tambon);
      console.log('  Updated unit ' + uCode + ' -> tambon=' + tambon);
      updated++;
    } else {
      console.warn('  No tambon found for unit_code=' + uCode);
      missing++;
    }
  }

  console.log('=== populateUnitTambons done: ' + updated + ' updated, ' + skipped + ' skipped, ' + missing + ' missing ===');
  return { updated: updated, skipped: skipped, missing: missing };
}
