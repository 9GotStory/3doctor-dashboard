// ============================================================
//  Tests.gs — Manual test functions (run from Apps Script Editor "Run" panel)
//  - testLogin: verify doLogin() returns ci_session
//  - testGetElderlyScreened: paginated cache + filter sanity
//  - testGetElderlyJson: full elderly payload + summary only (PDPA-safe log)
//  - testApi: NCDs + CARB JSON shape
//  - testResolveModules: MODULE_REGISTRY + MODULE_GROUPS consistency
//  - testDeepFreeze: verify deep immutability of CONFIG / MODULE_GROUPS
//  - testMaskPII: verify PII redaction patterns
// ============================================================

/** testLogin() — ทดสอบ login อย่างเดียว */
function testLogin() {
  const props = PropertiesService.getScriptProperties();
  const session = doLogin(props.getProperty(CONFIG.PROP_PID), props.getProperty(CONFIG.PROP_PASSWORD));
  console.log(session ? "🎉 Login OK: " + session.ciSession.substring(0, 16) + "..." : "❌ Login FAILED");
}

function testGetElderlyScreened() {
  try {
    console.log("=== testGetElderlyScreened ===");
    const raw = getElderlyScreened(1, '', '');
    console.log("raw type: " + typeof raw);
    // getElderlyScreened return string (JSON.stringify) — parse ก่อนเข้าถึง field
    const result = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (result) {
      console.log("total: " + result.total + " | pages: " + result.pages + " | records: " + (result.records||[]).length);
      if (result.error) console.log("⚠️ error: " + result.error);
    } else {
      console.log("result is NULL");
    }
  } catch(e) {
    console.error(e);
    console.error({test: "testGetElderlyScreened"});
  }
}

/** testGetElderlyJson() — รันใน Apps Script Editor เพื่อดู error จริง */
function testGetElderlyJson() {
  try {
    console.log("=== testGetElderlyJson ===");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    console.log("Spreadsheet: " + ss.getName());
    console.log("Sheets: " + ss.getSheets().map(function(s){return s.getName();}).join(", "));

    const waitSheet   = ss.getSheetByName(CONFIG.ELDERLY_WAIT_SHEET);
    const screenSheet = ss.getSheetByName(CONFIG.ELDERLY_OK_SHEET);
    console.log("ELDERLY_WAIT_SHEET (" + CONFIG.ELDERLY_WAIT_SHEET + "): " + (waitSheet ? "FOUND rows=" + waitSheet.getLastRow() : "NOT FOUND"));
    console.log("ELDERLY_OK_SHEET   (" + CONFIG.ELDERLY_OK_SHEET   + "): " + (screenSheet ? "FOUND rows=" + screenSheet.getLastRow() : "NOT FOUND"));

    const result = getElderlyJson();
    console.log("getElderlyJson result type: " + typeof result);
    // Log summary เท่านั้น — ไม่ dump records (PDPA: เลขบัตร + ชื่อ-นามสกุล)
    if (result && typeof result === 'object') {
      const summary = {
        wait: result.wait ? {total: result.wait.total, updatedAt: result.wait.updatedAt} : null,
        screened: result.screened ? {
          total: result.screened.total,
          updatedAt: result.screened.updatedAt,
          normalCount: result.screened.summary && result.screened.summary.normal,
          riskCount: result.screened.summary && result.screened.summary.risk,
        } : null,
      };
      console.log({step: "testGetElderlyJson", summary: summary});
    }
  } catch(e) {
    console.error(e);
    console.error({test: "testGetElderlyJson"});
  }
}
/** testApi() — ทดสอบ JSON output */
function testApi() {
  const ncds = getNcdsJson();
  console.log("NCDs: " + ncds.total + " | " + ncds.updatedAt);
  const carb = getCarbJson();
  console.log("CARB: " + carb.total + " | " + carb.updatedAt);
}

/**
 * testResolveModules() — ตรวจ MODULE_REGISTRY + MODULE_GROUPS
 * รันใน Apps Script Editor → ดู Logger เพื่อยืนยัน resolve ถูกต้อง
 * Expected:
 *   ALL:     NCDS,CARB,ELDERLY_WAIT,ELDERLY_OK
 *   ELDERLY: ELDERLY_WAIT,ELDERLY_OK
 *   NCDS:    NCDS
 *   INVALID: null ✓
 */
function testResolveModules() {
  console.log("=== testResolveModules ===");
  const all = resolveModules("ALL");
  console.log("ALL:     " + (all ? all.map(function(m){return m.key;}).join(",") : "null"));
  const elderly = resolveModules("ELDERLY");
  console.log("ELDERLY: " + (elderly ? elderly.map(function(m){return m.key;}).join(",") : "null"));
  const ncds = resolveModules("NCDS");
  console.log("NCDS:    " + (ncds ? ncds.map(function(m){return m.key;}).join(",") : "null"));
  const invalid = resolveModules("XXX");
  console.log("INVALID: " + (invalid === null ? "null ✓" : "BUG ✗"));
  console.log("=== total modules in registry: " + Object.keys(MODULE_REGISTRY).length + " ===");
}

/**
 * testDeepFreeze — verify CONFIG + MODULE_GROUPS are deeply frozen.
 * Mutation attempts should throw TypeError in V8 strict mode.
 */
function testDeepFreeze() {
  'use strict';
  console.log("=== testDeepFreeze ===");
  let pass = 0, fail = 0;
  function tryMutate(label, fn) {
    try {
      fn();
      console.log("❌ " + label + " — mutate SUCCEEDED (frozen NOT working)");
      fail++;
    } catch (e) {
      console.log("✅ " + label + " — TypeError: " + e.message);
      pass++;
    }
  }
  tryMutate("CONFIG.NCDS_SHEET_NAME = 'HACKED'", function() { CONFIG.NCDS_SHEET_NAME = 'HACKED'; });
  tryMutate("MODULE_REGISTRY.NCDS.url = 'X'",     function() { MODULE_REGISTRY.NCDS.url = 'X'; });
  tryMutate("MODULE_GROUPS.ALL.push('FAKE')",     function() { MODULE_GROUPS.ALL.push('FAKE'); });
  tryMutate("MODULE_GROUPS.ALL[0] = 'HACK'",      function() { MODULE_GROUPS.ALL[0] = 'HACK'; });
  console.log("Result: " + pass + " pass / " + fail + " fail");
}

/**
 * testMaskPII — verify maskPII redacts all PII patterns.
 * Covers: 13-digit IDs, dashed ID format, Thai mobile, +66 country code,
 *         JSON fields (mixed-case keys), escaped quotes in JSON values.
 */
function testMaskPII() {
  console.log("=== testMaskPII ===");
  const sample = JSON.stringify({
    name: "สมชาย ใจดี",
    fullName: "Somchai Jaidee",
    idCard: "1234567890123",
    pid: "9876543210987",
    "เลขบัตรประชาชน": "1111111111111",
    "ชื่อ-นามสกุล": "มานี มีดี",
    phone: "0812345678",
    mobile: "0612345678",
    tel: "021234567",
  });
  const masked = maskPII(sample);
  console.log("Original: " + sample);
  console.log("Masked:   " + masked);

  // Edge case: escaped quotes in JSON
  const escaped = '{"name":"hello \\"world\\""}';
  const maskedEsc = maskPII(escaped);
  console.log("Escaped test: " + maskedEsc);

  // Edge case: dashed ID + country code
  const dashed = "เลข 1-2345-67890-12-3 เบอร์ +66812345678";
  const maskedDashed = maskPII(dashed);
  console.log("Dashed/+66 test: " + maskedDashed);

  let pass = true;
  if (/\d{13}/.test(masked))                                  { console.log("❌ 13-digit ID leaked"); pass = false; }
  if (!/\[REDACTED\]/.test(masked))                            { console.log("❌ name/idCard not redacted"); pass = false; }
  if (/0812345678|0612345678/.test(masked))                    { console.log("❌ phone/mobile leaked"); pass = false; }
  if (/\d-\d{4}-\d{5}-\d{2}-\d/.test(maskedDashed))            { console.log("❌ dashed ID format leaked"); pass = false; }
  if (/\+668\d{8}/.test(maskedDashed))                         { console.log("❌ +66 country code leaked"); pass = false; }
  try { JSON.parse(maskedEsc); } catch (e)                     { console.log("❌ escaped-quotes output invalid JSON: " + e.message); pass = false; }
  if (pass) console.log("✅ All PII patterns redacted (including edge cases)");
}
