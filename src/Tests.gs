// ============================================================
//  Tests.gs — unit + integration tests
//  Manual: Apps Script Editor → Run > any test* function
//  Auto:   setupTestTrigger() runs runAllTests daily at 07:00 Bangkok
//  Pre-deploy: deploy.ps1 / deploy.sh runs offline verification gate (`npm run verify`)
//
//  Test functions (manual integration):
//  - testLogin, testGetElderlyScreened, testGetElderlyJson, testApi
//
//  Test functions (pure — included in runAllTests):
//  - testResolveModules, testDeepFreeze, testMaskPII, testMaskName
//  - testFormatBirthYear, testExtractCookies, testBuildCookieHeader
//  - testValidateModuleRegistry, testLogEntry, testAggregateScreened
//  - testNormalizeEmail, testHasRole, testFilterByTambon, testComputeUserScope
//  - testBase64UrlEncodeBytes, testGenerateCodeVerifier, testComputeCodeChallenge
//  - testGetCurrentBudgetYear, testNormalizeBudgetYear, testGetSheetNameForYear
//  - testGetMetaKeyForYear, testBuildModulePayload, testGetSessionCookieValue
//  - testExtractLoginCsrfFields, testUpdateSessionCookies
//  - testExtractCsrfFromRefreshBody, testAppendCsrfToPayload
// ============================================================

// ─────────────────────────────────────────────
//  Test aggregator + assertion helpers (§4.1)
// ─────────────────────────────────────────────

/**
 * runAllTests — runs every pure test function + reports results.
 * Throws on first failure AFTER running all tests (so you see all failures).
 *
 * Usage:
 *   - Manual: Apps Script Editor → Run > runAllTests
 *   - Time trigger: setupTestTrigger() runs this daily at 07:00 Bangkok
 *   - Pre-deploy: deploy.ps1 / deploy.sh runs offline verification gate (`npm run verify`)
 *
 * @return {{passed: number, failed: number, total: number, failures: Array.<string>}}
 */
function runAllTests() {
  console.log("=== runAllTests start ===");

  // Use direct function refs (NOT this[name]()) — strict mode breaks this lookup.
  const tests = [
    { name: 'testResolveModules',         fn: testResolveModules },
    { name: 'testDeepFreeze',             fn: testDeepFreeze },
    { name: 'testMaskPII',                fn: testMaskPII },
    { name: 'testMaskName',               fn: testMaskName },
    { name: 'testFormatBirthYear',        fn: testFormatBirthYear },
    { name: 'testExtractCookies',         fn: testExtractCookies },
    { name: 'testBuildCookieHeader',      fn: testBuildCookieHeader },
    { name: 'testValidateModuleRegistry', fn: testValidateModuleRegistry },
    { name: 'testLogEntry',               fn: testLogEntry },
    { name: 'testAggregateScreened',      fn: testAggregateScreened },
    { name: 'testNormalizeEmail',         fn: testNormalizeEmail },
    { name: 'testHasRole',                fn: testHasRole },
    { name: 'testFilterByTambon',         fn: testFilterByTambon },
    { name: 'testComputeUserScope',       fn: testComputeUserScope },
    { name: 'testBase64UrlEncodeBytes',    fn: testBase64UrlEncodeBytes },
    { name: 'testGenerateCodeVerifier',    fn: testGenerateCodeVerifier },
    { name: 'testComputeCodeChallenge',    fn: testComputeCodeChallenge },
    { name: 'testGetCurrentBudgetYear',    fn: testGetCurrentBudgetYear },
    { name: 'testNormalizeBudgetYear',     fn: testNormalizeBudgetYear },
    { name: 'testGetSheetNameForYear',     fn: testGetSheetNameForYear },
    { name: 'testGetMetaKeyForYear',       fn: testGetMetaKeyForYear },
    { name: 'testBuildModulePayload',      fn: testBuildModulePayload },
    { name: 'testGetSessionCookieValue',   fn: testGetSessionCookieValue },
    { name: 'testExtractLoginCsrfFields',  fn: testExtractLoginCsrfFields },
    { name: 'testUpdateSessionCookies',    fn: testUpdateSessionCookies },
    { name: 'testExtractCsrfFromRefreshBody', fn: testExtractCsrfFromRefreshBody },
    { name: 'testAppendCsrfToPayload',     fn: testAppendCsrfToPayload },
  ];

  const results = [];
  tests.forEach(function(t) {
    try {
      t.fn();
      results.push({ name: t.name, pass: true });
      console.log("✅ " + t.name);
    } catch (e) {
      results.push({ name: t.name, pass: false, error: e.message });
      console.error("❌ " + t.name + ": " + e.message);
    }
  });

  const passed = results.filter(function(r) { return r.pass; }).length;
  const failed = results.length - passed;
  const failures = results.filter(function(r) { return !r.pass; })
                          .map(function(r) { return r.name + " — " + r.error; });

  console.log({step: "runAllTests summary", passed: passed, failed: failed, total: results.length});
  if (failed > 0) {
    throw new Error(failed + "/" + results.length + " tests failed: " + failures.join("; "));
  }
  return { passed: passed, failed: failed, total: results.length, failures: failures };
}

/**
 * coverageReport — print test coverage stats.
 * Counts pure functions vs test functions to verify coverage ratio.
 */
function coverageReport() {
  // Pure functions (no Apps Script service deps)
  const pureFuncs = [
    'extractCookies', 'buildCookieHeader',         // Auth
    'getSessionCookieValue', 'extractLoginCsrfFields', 'updateSessionCookies', // Auth (CI4)
    'validateModuleRegistry', 'resolveModules',    // Config
    'getCurrentBudgetYear', 'normalizeBudgetYear', // Config (multi-year)
    'getSheetNameForYear', 'getMetaKeyForYear',    // Config (multi-year)
    'buildModulePayload',                          // Config (multi-year)
    'extractCsrfFromRefreshBody', 'appendCsrfToPayload', // Excel (CI4 CSRF)
    'logEntry',                                    // SyncApi
    'deepFreeze', 'maskPII', 'maskName',           // Utils
    'aggregateScreened',                           // ClientApi (§4.3)
    'formatBirthYear',                             // ClientApi (quasi-pure — Date only)
    'normalizeEmail', 'hasRole', 'filterByTambon', // UserAuth (tambon scoping)
    'computeUserScope',                            // UserAuth (tambon scoping)
    'base64UrlEncodeBytes', 'generateCodeVerifier',// UserAuth PKCE (Phase 2+)
    'computeCodeChallenge',                        // UserAuth PKCE
  ];

  // Test functions for pure helpers (excludes integration tests)
  const testFuncs = [
    'testExtractCookies', 'testBuildCookieHeader',
    'testGetSessionCookieValue', 'testExtractLoginCsrfFields', 'testUpdateSessionCookies',
    'testValidateModuleRegistry', 'testResolveModules',
    'testGetCurrentBudgetYear', 'testNormalizeBudgetYear',
    'testGetSheetNameForYear', 'testGetMetaKeyForYear',
    'testBuildModulePayload',
    'testExtractCsrfFromRefreshBody', 'testAppendCsrfToPayload',
    'testLogEntry', 'testDeepFreeze', 'testMaskPII', 'testMaskName',
    'testAggregateScreened', 'testFormatBirthYear',
    'testNormalizeEmail', 'testHasRole', 'testFilterByTambon', 'testComputeUserScope',
    'testBase64UrlEncodeBytes', 'testGenerateCodeVerifier', 'testComputeCodeChallenge',
  ];

  // Integration tests (manual — not in runAllTests)
  const integrationTests = [
    'testLogin', 'testApi', 'testGetElderlyJson', 'testGetElderlyScreened',
  ];

  const coverage = (testFuncs.length / pureFuncs.length * 100).toFixed(0);
  console.log("=== Coverage Report ===");
  console.log("Pure functions:    " + pureFuncs.length);
  console.log("Pure tests:        " + testFuncs.length);
  console.log("Coverage ratio:    " + coverage + "%");
  console.log("Integration tests: " + integrationTests.length + " (manual only)");
  console.log("");
  console.log("Pure functions covered:");
  pureFuncs.forEach(function(fn) {
    const hasTest = testFuncs.some(function(t) {
      return t.toLowerCase() === ('test' + fn.toLowerCase()).toLowerCase();
    });
    console.log("  " + (hasTest ? "✓" : "✗") + " " + fn);
  });
}

// ─── Assertion helpers (pure JS, no Apps Script services) ───

/** Throws if expected !== actual (deep equality via JSON.stringify). */
function assertEquals(expected, actual, label) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    throw new Error((label || "assertEquals") +
      " — expected: " + JSON.stringify(expected) +
      ", actual: " + JSON.stringify(actual));
  }
}

/** Throws if unexpected === actual (deep equality). */
function assertNotEquals(unexpected, actual, label) {
  if (JSON.stringify(unexpected) === JSON.stringify(actual)) {
    throw new Error((label || "assertNotEquals") +
      " — values should differ but both: " + JSON.stringify(actual));
  }
}

/** Throws if value !== true. */
function assertTrue(value, label) {
  if (value !== true) {
    throw new Error((label || "assertTrue") + " — expected true, got: " + JSON.stringify(value));
  }
}

/** Throws if value !== null. */
function assertNull(value, label) {
  if (value !== null) {
    throw new Error((label || "assertNull") + " — expected null, got: " + JSON.stringify(value));
  }
}

/** Throws if fn() does not throw. */
function assertThrows(fn, label) {
  try { fn(); }
  catch (e) { return; }
  throw new Error((label || "assertThrows") + " — expected exception but none thrown");
}

// ─────────────────────────────────────────────
//  Test functions (manual integration)
// ─────────────────────────────────────────────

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
  assertEquals(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'], all ? all.map(function(m){return m.key;}) : null, 'ALL modules');
  console.log("ALL:     " + all.map(function(m){return m.key;}).join(","));
  const elderly = resolveModules("ELDERLY");
  assertEquals(['ELDERLY_WAIT', 'ELDERLY_OK'], elderly ? elderly.map(function(m){return m.key;}) : null, 'ELDERLY modules');
  console.log("ELDERLY: " + elderly.map(function(m){return m.key;}).join(","));
  const ncds = resolveModules("NCDS");
  assertEquals(['NCDS'], ncds ? ncds.map(function(m){return m.key;}) : null, 'NCDS module');
  console.log("NCDS:    " + ncds.map(function(m){return m.key;}).join(","));
  const invalid = resolveModules("XXX");
  assertNull(invalid, 'INVALID module returns null');
  console.log("INVALID: null ✓");

  // Multi-year partitioning via budgetYear argument
  const fy2569 = resolveModules("NCDS", "2569");
  assertEquals('NCDS_DATA', fy2569[0].sheet, '2569 legacy sheet');
  assertEquals('NCDS', fy2569[0].metaKey, '2569 legacy metaKey');
  const fy2570 = resolveModules("CARB", "2570");
  assertEquals('CARB_DATA_2570', fy2570[0].sheet, '2570 suffixed sheet');
  assertEquals('CARB_2570', fy2570[0].metaKey, '2570 suffixed metaKey');
  assertTrue(fy2570[0].payload.indexOf('report_budget=2570') !== -1, '2570 CARB payload');
  assertThrows(function() { resolveModules("NCDS", "USERS"); }, 'invalid budgetYear throws');

  assertEquals(4, Object.keys(MODULE_REGISTRY).length, 'total modules in registry');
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
  assertEquals(0, fail, 'all frozen mutation attempts must throw');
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
  assertTrue(pass, 'All PII patterns must be redacted');
  console.log("✅ All PII patterns redacted (including edge cases)");
}

// ─────────────────────────────────────────────
//  Pure function tests (§4.2 — included in runAllTests)
// ─────────────────────────────────────────────

/**
 * testFormatBirthYear — verify CE↔BE conversion + format handling.
 * Note: Bangkok TZ (UTC+7) — getFullYear returns Bangkok year.
 */
function testFormatBirthYear() {
  // Date object (CE 1949 → พ.ศ. 2492)
  assertEquals('2492', formatBirthYear(new Date('1949-11-30T00:00:00.000Z')), 'Date CE');
  // Date object (พ.ศ. 2492 stored as CE 2492 → no +543)
  assertEquals('2492', formatBirthYear(new Date('2492-11-30')), 'Date BE');
  // ISO string
  assertEquals('2492', formatBirthYear('1949-11-30T00:00:00.000Z'), 'ISO CE');
  assertEquals('2492', formatBirthYear('2492-11-30'), 'ISO BE');
  // dd-mm-yyyy
  assertEquals('2492', formatBirthYear('30-11-2492'), 'dd-mm-yyyy');
  // dd/mm/yyyy
  assertEquals('2492', formatBirthYear('30/11/2492'), 'dd/mm/yyyy');
  // Edge cases
  assertEquals('', formatBirthYear(null), 'null input');
  assertEquals('', formatBirthYear(''), 'empty input');
  assertEquals('abc', formatBirthYear('abc'), 'non-date passthrough');
}

/**
 * testExtractCookies — verify cookie parsing from HTTPResponse-like objects.
 */
function testExtractCookies() {
  // Multiple Set-Cookie headers (array)
  const mockMulti = {
    getAllHeaders: function() {
      return { 'Set-Cookie': ['session=abc; Path=/', 'csrf=xyz; HttpOnly'] };
    }
  };
  const cookies1 = extractCookies(mockMulti);
  assertEquals('abc', cookies1.session, 'session cookie');
  assertEquals('xyz', cookies1.csrf, 'csrf cookie');

  // Single string (not array)
  const mockSingle = {
    getAllHeaders: function() { return { 'Set-Cookie': 'single=val' }; }
  };
  assertEquals('val', extractCookies(mockSingle).single, 'single cookie string');

  // Lowercase header
  const mockLower = {
    getAllHeaders: function() { return { 'set-cookie': ['low=case'] }; }
  };
  assertEquals('case', extractCookies(mockLower).low, 'lowercase header');

  // No cookies
  const mockNone = { getAllHeaders: function() { return {}; } };
  assertEquals({}, extractCookies(mockNone), 'no cookies — empty obj');
}

/**
 * testBuildCookieHeader — verify serialization of cookie object → header string.
 */
function testBuildCookieHeader() {
  assertEquals('k1=v1; k2=v2', buildCookieHeader({k1: 'v1', k2: 'v2'}), 'basic 2 cookies');
  assertEquals('single=val', buildCookieHeader({single: 'val'}), 'single cookie');
  assertEquals('', buildCookieHeader({}), 'empty obj');
  // Special chars in value (should pass through)
  assertEquals('tok=abc%3Ddef', buildCookieHeader({tok: 'abc%3Ddef'}), 'encoded value');
}

/**
 * testValidateModuleRegistry — verify required fields exist on every module.
 */
function testValidateModuleRegistry() {
  // validateModuleRegistry() reads global MODULE_REGISTRY — should return [] (no errors)
  const errs = validateModuleRegistry();
  assertEquals(0, errs.length, 'default registry valid: ' + errs.join('; '));

  // Verify required fields exist on every module
  const requiredFields = ['key', 'url', 'payload', 'referer', 'sheet', 'headerRows'];
  Object.keys(MODULE_REGISTRY).forEach(function(name) {
    requiredFields.forEach(function(field) {
      assertTrue(MODULE_REGISTRY[name][field] !== undefined,
        'MODULE_REGISTRY.' + name + '.' + field + ' exists');
    });
  });
}

/**
 * testLogEntry — verify logEntry returns properly formatted timestamp.
 */
function testLogEntry() {
  const entry = logEntry("test message");
  assertTrue(typeof entry.time === 'string', 'time is string');
  assertEquals('test message', entry.msg, 'msg preserved');
  // Time format should be HH:MM:SS
  assertTrue(/^\d{2}:\d{2}:\d{2}$/.test(entry.time),
    'time format HH:MM:SS — got: ' + entry.time);
}

/**
 * testAggregateScreened — verify aggregation logic extracted from getElderlyJson (§4.3).
 */
function testAggregateScreened() {
  // Test 1: Basic aggregation (tambon + summary)
  const headers1 = ['ตำบล', 'สรุปผล'];
  const rows1 = [
    ['ตูม', 'ปกติ'],
    ['ตูม', 'เสี่ยง'],
    ['ป่าแดด', 'เสี่ยง'],
    ['', 'ไม่สนใจ'],  // empty tambon falls into '' bucket
  ];
  const result1 = aggregateScreened(rows1, headers1);
  assertEquals(1, result1.normalCount, 'normalCount');
  assertEquals(2, result1.riskCount, 'riskCount');  // '' + 'ไม่สนใจ' not counted as risk
  assertEquals(1, result1.tambons['ตูม'].normal, 'ตูม normal');
  assertEquals(1, result1.tambons['ตูม'].risk, 'ตูม risk');
  assertEquals(1, result1.tambons['ป่าแดด'].risk, 'ป่าแดด risk');

  // Test 2: Dim columns (column index 10-18 + /ด้านที่ N/ header pattern)
  const headers2 = [];
  for (let i = 0; i < 15; i++) headers2.push('col' + i);
  headers2[10] = 'ด้านที่ 1';  // dim column at index 10
  headers2[0] = 'ตำบล';
  headers2[1] = 'สรุปผล';
  const rows2 = [
    ['ตูม', 'เสี่ยง', '', '', '', '', '', '', '', '', 'เสี่ยง', '', '', '', ''],  // row[10]='เสี่ยง'
    ['ตูม', 'ปกติ',   '', '', '', '', '', '', '', '', 'ปกติ',   '', '', '', ''],  // row[10]='ปกติ'
  ];
  const result2 = aggregateScreened(rows2, headers2);
  assertEquals(2, result2.dimCounts['ด้านที่ 1'].total, 'dim total');
  assertEquals(1, result2.dimCounts['ด้านที่ 1'].risk, 'dim risk');

  // Test 2b: Real schema with all 9 dims (regression for dim 9 = 0% bug).
  // Bug was: `ci >= 10 && ci <= 18` excluded dim 9 at ci=19.
  // Fix: identify dims by header regex alone, no position gate.
  const headers2b = ['unit_code','ลำดับ','เลขบัตรประชาชน','คำนำหน้า','ชื่อ-นามสกุล',
                     'วัน/เดือน/ปี(เกิด)','บ้านเลขที่','หมู่ที่','ตำบล','อำเภอ','จังหวัด',
                     'ผลการคัดกรอง_ด้านที่ 1','ด้านที่ 2','ด้านที่ 3','ด้านที่ 4','ด้านที่ 5',
                     'ด้านที่ 6','ด้านที่ 7','ด้านที่ 8','ด้านที่ 9','สรุปผล','ผู้คัดกรอง'];
  // 2 rows: dim 9 has 1 risk + 1 normal → should aggregate to {total:2, risk:1}
  const row2b1 = ['06421','1','x','นาย','ก','d','-','9','หัวเมือง','สอง','แพร่',
                  'ปกติ','เสี่ยง','ปกติ','ปกติ','ปกติ','ปกติ','ปกติ','ปกติ','เสี่ยง','เสี่ยง','อสม.ก'];
  const row2b2 = ['06421','2','y','นาง','ข','d','-','9','หัวเมือง','สอง','แพร่',
                  'ปกติ','เสี่ยง','ปกติ','ปกติ','ปกติ','ปกติ','ปกติ','เสี่ยง','เสี่ยง','อสม.ก'];
  const result2b = aggregateScreened([row2b1, row2b2], headers2b);
  // All 9 dims must be present
  assertEquals(9, Object.keys(result2b.dimCounts).length, 'all 9 dims detected');
  // Dim 9 specifically (was 0% before fix)
  assertEquals(2, result2b.dimCounts['ด้านที่ 9'].total, 'dim 9 total (regression)');
  assertEquals(2, result2b.dimCounts['ด้านที่ 9'].risk, 'dim 9 risk (regression)');
  // Dim 1 uses prefixed header
  assertEquals(2, result2b.dimCounts['ผลการคัดกรอง_ด้านที่ 1'].total, 'dim 1 (prefixed header)');

  // Test 3: Empty rows input
  const result3 = aggregateScreened([], ['ตำบล', 'สรุปผล']);
  assertEquals(0, result3.normalCount, 'empty normalCount');
  assertEquals(0, result3.riskCount, 'empty riskCount');
  assertEquals({}, result3.tambons, 'empty tambons');
}

// ─────────────────────────────────────────────
//  Phase 1 tests - UserAuth + Utils (pure, no Apps Script services)
// ─────────────────────────────────────────────

/**
 * testNormalizeEmail — verify Gmail alias normalization.
 * Covers: lowercase, trim, +tag stripping, @googlemail.com → @gmail.com,
 * non-Gmail passthrough, empty/null input.
 */
function testNormalizeEmail() {
  // Basic lowercase + trim
  assertEquals('user@example.com', normalizeEmail('  User@Example.com  '), 'lowercase + trim');
  // Gmail +tag stripping
  assertEquals('user@gmail.com', normalizeEmail('user+vip@gmail.com'), 'gmail +tag stripped');
  assertEquals('user@gmail.com', normalizeEmail('User+Tag@Gmail.com'), 'mixed-case +tag');
  // googlemail.com → gmail.com
  assertEquals('user@gmail.com', normalizeEmail('user@googlemail.com'), 'googlemail normalized');
  assertEquals('user@gmail.com', normalizeEmail('user+news@googlemail.com'), 'googlemail +tag');
  // Non-Gmail: no alias stripping
  assertEquals('user+vip@yahoo.com', normalizeEmail('user+vip@yahoo.com'), 'yahoo +tag preserved');
  assertEquals('user@hss.moph.go.th', normalizeEmail('User@HSS.moph.go.th'), 'moph domain lowercase');
  // Edge cases
  assertEquals('', normalizeEmail(''), 'empty string');
  assertEquals('', normalizeEmail(null), 'null');
  assertEquals('', normalizeEmail(undefined), 'undefined');
  assertEquals('not-an-email', normalizeEmail('not-an-email'), 'non-email passthrough');
}


/**
 * testMaskName — verify PDPA-compliant name masking (length-based adaptive).
 *
 * Algorithm: short names get more proportional masking (prevent 2-3 char
 * identification), long names get more visible chars (for recognition).
 */
function testMaskName() {
  // Length 1: unchanged
  assertEquals('A', maskName('A'), 'single char unchanged');
  assertEquals('ก', maskName('ก'), 'single Thai char unchanged');

  // Length 2-3: keep first + 1 star
  assertEquals('ส*', maskName('สม'), 'length 2 → first + 1 star');
  assertEquals('ส*', maskName('สมป'), 'length 3 → first + 1 star');
  assertEquals('ส*', maskName('สม '), 'length 2 with trailing space');

  // Length 4-6: keep first 2 + 2 stars (JS UTF-16 code-unit length)
  assertEquals('ใจ**', maskName('ใจดี'), 'length 4 → first 2 + 2 stars');
  assertEquals('สม**', maskName('สมชาย'), 'length 5 → first 2 + 2 stars');
  assertEquals('สม**', maskName('สมหญิง'), 'length 6 → first 2 + 2 stars');
  assertEquals('จั**', maskName('จันทร์'), 'length 6 with combining marks → first 2 + 2 stars');

  // Length 7+: keep first 3 + (len - 3) stars
  assertEquals('นาย*****', maskName('นายสมชาย'), 'length 8 → first 3 + 5 stars');
  assertEquals('สมช******', maskName('สมชายดีใจ'), 'length 9 → first 3 + 6 stars');

  // Multi-word names — each word masked independently
  assertEquals('สม** ใจ**', maskName('สมชาย ใจดี'), 'first + last name');
  assertEquals('นาย***** ใจ**', maskName('นายสมชาย ใจดี'), 'title + first + last');

  // Whitespace preservation
  assertEquals('สม** ใจ**', maskName('  สมชาย   ใจดี  '), 'multi-space collapse + trim');

  // Edge cases
  assertEquals('', maskName(''), 'empty → empty');
  assertEquals('', maskName(null), 'null → empty');
  assertEquals('', maskName(undefined), 'undefined → empty');
  assertEquals('', maskName('   '), 'whitespace-only → empty');

  // PDPA sanity check — original name should NOT appear in masked output
  // (when length > 1, at least one char must be masked)
  const samples = ['สมชาย', 'นายสมชาย ใจดี', 'ประเสริฐ ศรีสกุลทอง', 'นางสาวสมหญิง'];
  samples.forEach(function(s) {
    const masked = maskName(s);
    assertNotEquals(s, masked, 'PDPA: "' + s + '" must differ from masked');
  });
}


/**
 * testHasRole — verify role rank comparisons.
 */
function testHasRole() {
  const superAdmin = { role: ROLES.SUPER_ADMIN };
  const unitAdmin = { role: ROLES.UNIT_ADMIN };
  const staff     = { role: ROLES.STAFF };

  // Equal role passes
  assertTrue(hasRole(staff, ROLES.STAFF), 'STAFF passes STAFF');
  assertTrue(hasRole(unitAdmin, ROLES.UNIT_ADMIN), 'UNIT_ADMIN passes UNIT_ADMIN');
  assertTrue(hasRole(superAdmin, ROLES.SUPER_ADMIN), 'SUPER_ADMIN passes SUPER_ADMIN');

  // Higher role passes lower requirement
  assertTrue(hasRole(unitAdmin, ROLES.STAFF), 'UNIT_ADMIN passes STAFF');
  assertTrue(hasRole(superAdmin, ROLES.STAFF), 'SUPER_ADMIN passes STAFF');
  assertTrue(hasRole(superAdmin, ROLES.UNIT_ADMIN), 'SUPER_ADMIN passes UNIT_ADMIN');

  // Lower role fails higher requirement
  assertTrue(!hasRole(staff, ROLES.UNIT_ADMIN), 'STAFF fails UNIT_ADMIN');
  assertTrue(!hasRole(staff, ROLES.SUPER_ADMIN), 'STAFF fails SUPER_ADMIN');
  assertTrue(!hasRole(unitAdmin, ROLES.SUPER_ADMIN), 'UNIT_ADMIN fails SUPER_ADMIN');

  // Edge cases
  assertTrue(!hasRole(null, ROLES.STAFF), 'null user fails');
  assertTrue(!hasRole({}, ROLES.STAFF), 'missing role field fails');
  assertTrue(!hasRole({role: 'UNKNOWN'}, ROLES.STAFF), 'unknown role fails');
  assertTrue(!hasRole({role: ROLES.STAFF}, 'UNKNOWN_ROLE'), 'unknown minRole fails');
}

/**
 * testFilterByTambon — verify row filtering by visible tambon names.
 */
function testFilterByTambon() {
  const headers = ['name', 'ตำบล', 'value'];
  const rows = [
    ['Alice', 'ตูม',    10],
    ['Bob',   'ป่าแดด',  20],
    ['Carol', 'ตูม',    30],
    ['Dave',  'หัวเมือง', 40],
    ['Eve',   '',        50],   // empty tambon
  ];

  // Single tambon scope
  const r1 = filterByTambon(rows, headers, ['ตูม']);
  assertEquals(2, r1.length, 'single-tambon filter keeps 2 rows');
  assertEquals('Alice', r1[0][0], 'first match');
  assertEquals('Carol', r1[1][0], 'second match');

  // Multi-tambon scope
  const r2 = filterByTambon(rows, headers, ['ตูม', 'ป่าแดด']);
  assertEquals(3, r2.length, 'multi-tambon filter keeps 3 rows');

  // Empty scope → no filter applied (SUPER_ADMIN)
  const r3 = filterByTambon(rows, headers, []);
  assertEquals(5, r3.length, 'empty scope returns all rows');
  const r4 = filterByTambon(rows, headers, null);
  assertEquals(5, r4.length, 'null scope returns all rows');

  // No ตำบล column → return unchanged
  const noTambonHeaders = ['name', 'value'];
  const r5 = filterByTambon(rows, noTambonHeaders, ['ตูม']);
  assertEquals(5, r5.length, 'no ตำบล col → unfiltered');

  // Scope matches no rows
  const r6 = filterByTambon(rows, headers, ['ไม่มีตำบลนี้']);
  assertEquals(0, r6.length, 'no matching tambon → empty');
}

/**
 * testComputeUserScope — verify tambon-based scope resolver.
 *
 * Tests path 1 (direct user.tambon field). Path 2 (unit_code → UNITS lookup)
 * requires Sheet access, not unit-testable here — verified via integration test.
 */
function testComputeUserScope() {
  // SUPER_ADMIN → empty (sees all, no filter)
  const sa = computeUserScope({ role: ROLES.SUPER_ADMIN, tambon: '' });
  assertEquals([], sa, 'SUPER_ADMIN → empty (all)');

  // UNIT_ADMIN → own tambon (path 1: direct field)
  const ua = computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: 'ตูม' });
  assertEquals(['ตูม'], ua, 'UNIT_ADMIN sees own tambon');

  // Multi-tambon (comma-separated)
  const multi = computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: 'ตูม,ป่าแดด' });
  assertEquals(['ตูม', 'ป่าแดด'], multi, 'multi-tambon via comma');

  // Null user → sentinel (sees nothing)
  var nullResult = computeUserScope(null);
  assertEquals(1, nullResult.length, 'null user → sentinel');
  assertEquals('__NO_TAMBON__', nullResult[0], 'null user sentinel value');

  // Non-admin without tambon + without unit_code → sentinel (no data leak)
  var noAccess = computeUserScope({ role: ROLES.STAFF, tambon: '', unit_code: '' });
  assertEquals(1, noAccess.length, 'no tambon + no unit_code → sentinel');
  assertEquals('__NO_TAMBON__', noAccess[0], 'sentinel for no-access user');
}

// ─────────────────────────────────────────────
//  Phase 2+ PKCE tests — OAuth defense in depth
// ─────────────────────────────────────────────

/**
 * testBase64UrlEncodeBytes — verify RFC 4648 §5 base64url encoding.
 * Known vectors from RFC 4648 (modified for URL-safe alphabet + no padding).
 */
function testBase64UrlEncodeBytes() {
  // Empty bytes → empty string
  assertEquals('', base64UrlEncodeBytes([]), 'empty bytes');

  // Single byte 0x66 ('f') → "Zg" (standard base64 "Zg==" → strip padding)
  assertEquals('Zg', base64UrlEncodeBytes([0x66]), 'single byte f');

  // 3 bytes "foo" → "Zm9v" (no special chars)
  assertEquals('Zm9v', base64UrlEncodeBytes([0x66, 0x6f, 0x6f]), 'foo');

  // Bytes that produce + and / in standard base64 → must become - and _
  // 0xFB, 0xFF → standard base64 "+/8=" → base64url "_-8" (no padding)
  // Verify no + or / appears in any output
  const allBytes = [];
  for (let i = 0; i < 256; i++) allBytes.push(i);
  const encoded = base64UrlEncodeBytes(allBytes);
  assertTrue(encoded.indexOf('+') === -1, 'no + in URL-safe encoding');
  assertTrue(encoded.indexOf('/') === -1, 'no / in URL-safe encoding');
  assertTrue(encoded.indexOf('=') === -1, 'no padding =');
}

/**
 * testGenerateCodeVerifier — RFC 7636: 43-128 chars from [A-Z][a-z][0-9]-._~
 */
function testGenerateCodeVerifier() {
  const v = generateCodeVerifier();
  assertTrue(typeof v === 'string', 'verifier is string');
  assertTrue(v.length >= 43 && v.length <= 128, 'verifier length 43-128 (got ' + v.length + ')');
  // Allowed charset only
  assertTrue(/^[A-Za-z0-9\-._~]+$/.test(v), 'verifier uses only unreserved chars');
  // Two calls should produce different values (random)
  const v2 = generateCodeVerifier();
  assertNotEquals(v, v2, 'two verifiers differ');
}

/**
 * testComputeCodeChallenge — S256 method: deterministic for given verifier.
 * Uses known vector: verifier "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
 * → challenge "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM" (RFC 7636 Appendix B)
 */
function testComputeCodeChallenge() {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expected = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const actual = computeCodeChallenge(verifier);
  assertEquals(expected, actual, 'RFC 7636 Appendix B test vector');

  // Deterministic — same input, same output
  assertEquals(actual, computeCodeChallenge(verifier), 'deterministic');

  // Different input → different output
  const other = computeCodeChallenge('different-verifier-string-1234567890');
  assertNotEquals(actual, other, 'different verifiers → different challenges');

  // Output is base64url (no +, /, =)
  assertTrue(actual.indexOf('+') === -1, 'no + in challenge');
  assertTrue(actual.indexOf('/') === -1, 'no / in challenge');
  assertTrue(actual.indexOf('=') === -1, 'no padding in challenge');
}

// ─────────────────────────────────────────────
//  Multi-Year Fiscal Year + CI4 CSRF pure tests (#8)
// ─────────────────────────────────────────────

/**
 * testGetCurrentBudgetYear — pure UTC+7 (Asia/Bangkok) Oct-1 rollover.
 */
function testGetCurrentBudgetYear() {
  // 2026-09-30 23:59:59 ICT (16:59:59 UTC) -> still FY 2569
  assertEquals('2569', getCurrentBudgetYear(new Date('2026-09-30T16:59:59.000Z')), 'before Oct 1 ICT');
  // 2026-10-01 00:00:00 ICT (17:00:00 UTC on Sep 30) -> rolls to FY 2570
  assertEquals('2570', getCurrentBudgetYear(new Date('2026-09-30T17:00:00.000Z')), 'at Oct 1 00:00 ICT');
  // Mid fiscal year (Jan 1, 2027 ICT -> still FY 2570)
  assertEquals('2570', getCurrentBudgetYear(new Date('2026-12-31T17:00:00.000Z')), 'Jan 1 2027 ICT');
  // Dec 31, 2026 ICT -> FY 2570
  assertEquals('2570', getCurrentBudgetYear(new Date('2026-12-31T16:59:59.000Z')), 'Dec 31 2026 ICT');
  // Invalid date throws fail-closed
  assertThrows(function() { getCurrentBudgetYear(new Date('not-a-date')); }, 'invalid Date throws');
}

/**
 * testNormalizeBudgetYear — strict 4-digit [2565, 2650], fail-closed null.
 */
function testNormalizeBudgetYear() {
  assertEquals('2565', normalizeBudgetYear('2565'), 'min bound string');
  assertEquals('2569', normalizeBudgetYear(2569), 'numeric year');
  assertEquals('2570', normalizeBudgetYear(' 2570 '), 'trimmed string');
  assertEquals('2650', normalizeBudgetYear('2650'), 'max bound string');

  // Out of bounds / CE year / invalid / injection -> null
  assertNull(normalizeBudgetYear('2564'), 'below min');
  assertNull(normalizeBudgetYear('2651'), 'above max');
  assertNull(normalizeBudgetYear('2026'), 'CE year rejected');
  assertNull(normalizeBudgetYear('USERS'), 'sheet-name injection rejected');
  assertNull(normalizeBudgetYear('../META'), 'path-like injection rejected');
  assertNull(normalizeBudgetYear('2570_EXTRA'), 'trailing suffix rejected');
  assertNull(normalizeBudgetYear(2569.5), 'float rejected');
  assertNull(normalizeBudgetYear(''), 'empty string');
  assertNull(normalizeBudgetYear(null), 'null');
  assertNull(normalizeBudgetYear(undefined), 'undefined');
  assertNull(normalizeBudgetYear({}), 'object rejected');
}

/**
 * testGetSheetNameForYear — legacy 2569 un-suffixed; other years _<YEAR>.
 */
function testGetSheetNameForYear() {
  assertEquals('NCDS_DATA', getSheetNameForYear('NCDS_DATA', '2569'), 'legacy 2569 un-suffixed');
  assertEquals('NCDS_DATA', getSheetNameForYear('NCDS_DATA', 2569), 'legacy 2569 numeric');
  assertEquals('NCDS_DATA_2570', getSheetNameForYear('NCDS_DATA', '2570'), '2570 suffixed');
  assertEquals('ELDERLY_OK_2568', getSheetNameForYear('ELDERLY_OK', '2568'), '2568 suffixed');
  assertThrows(function() { getSheetNameForYear('NCDS_DATA', 'USERS'); }, 'injection year throws');
  assertThrows(function() { getSheetNameForYear('', '2570'); }, 'empty baseSheetName throws');
}

/**
 * testGetMetaKeyForYear — legacy 2569 un-suffixed; other years _<YEAR>.
 */
function testGetMetaKeyForYear() {
  assertEquals('NCDS', getMetaKeyForYear('NCDS', '2569'), 'legacy 2569 un-suffixed');
  assertEquals('NCDS_2570', getMetaKeyForYear('NCDS', '2570'), '2570 suffixed');
  assertEquals('ELDERLY_WAIT_2571', getMetaKeyForYear('ELDERLY_WAIT', 2571), '2571 suffixed');
  assertThrows(function() { getMetaKeyForYear('NCDS', 'META'); }, 'invalid year throws');
  assertThrows(function() { getMetaKeyForYear('', '2570'); }, 'empty baseMetaKey throws');
}

/**
 * testBuildModulePayload — dynamic report_budget (NCDS/CARB) & bgYear (ELDERLY).
 */
function testBuildModulePayload() {
  const ncds2570 = buildModulePayload(MODULE_REGISTRY.NCDS, '2570');
  assertTrue(ncds2570.indexOf('report_budget=2570') !== -1, 'NCDS uses report_budget=2570');
  assertTrue(ncds2570.indexOf('report_budget=2569') === -1, 'NCDS replaced 2569');

  const carb2570 = buildModulePayload(MODULE_REGISTRY.CARB, '2570');
  assertTrue(carb2570.indexOf('report_budget=2570') !== -1, 'CARB appends report_budget=2570');
  // Idempotent replacement on already-built CARB payload
  const carb2571 = buildModulePayload({ key: 'CARB', payload: carb2570, budgetYearParam: 'report_budget' }, '2571');
  assertEquals(1, (carb2571.match(/report_budget=/g) || []).length, 'no duplicate report_budget');
  assertTrue(carb2571.indexOf('report_budget=2571') !== -1, 'CARB updated to 2571');

  const ew2570 = buildModulePayload(MODULE_REGISTRY.ELDERLY_WAIT, '2570');
  assertTrue(ew2570.indexOf('bgYear=2570') !== -1, 'ELDERLY_WAIT uses bgYear=2570');
  assertTrue(ew2570.indexOf('bgYear=2569') === -1, 'ELDERLY_WAIT replaced 2569');

  const eo2568 = buildModulePayload(MODULE_REGISTRY.ELDERLY_OK, '2568');
  assertTrue(eo2568.indexOf('bgYear=2568') !== -1, 'ELDERLY_OK uses bgYear=2568');

  assertThrows(function() { buildModulePayload(MODULE_REGISTRY.NCDS, 'USERS'); }, 'invalid budgetYear throws');
}

/**
 * testGetSessionCookieValue — CI4 3doctor_ci4_session > ci_session > *session*.
 */
function testGetSessionCookieValue() {
  assertEquals('synth_ci4_01', getSessionCookieValue({
    '3doctor_ci4_session': 'synth_ci4_01',
    'ci_session': 'synth_ci3_01',
    'app_session': 'synth_gen_01',
  }), 'prefers 3doctor_ci4_session');

  assertEquals('synth_ci3_01', getSessionCookieValue({
    'ci_session': 'synth_ci3_01',
    'app_session': 'synth_gen_01',
  }), 'falls back to legacy ci_session');

  assertEquals('synth_gen_01', getSessionCookieValue({
    'csrf_cookie_name': 'synth_csrf_01',
    'custom_Session_id': 'synth_gen_01',
  }), 'falls back to *session* case-insensitive');

  assertEquals('', getSessionCookieValue({ 'csrf_cookie_name': 'synth_csrf_01' }), 'no session cookie');
  assertEquals('', getSessionCookieValue(null), 'null cookies');
}

/**
 * testExtractLoginCsrfFields — csrf_token, csrf_test_name, hybrid forms, cookie fallback.
 */
function testExtractLoginCsrfFields() {
  const htmlLegacy = '<form><input type="hidden" name="csrf_token" value="synth-tok-a"></form>';
  assertEquals({ csrf_token: 'synth-tok-a' }, extractLoginCsrfFields(htmlLegacy, {}), 'legacy csrf_token');

  const htmlCi4 = '<form><input value="synth-tok-b" name="csrf_test_name" type="hidden"></form>';
  assertEquals({ csrf_test_name: 'synth-tok-b' }, extractLoginCsrfFields(htmlCi4, {}), 'CI4 csrf_test_name reversed attrs');

  const htmlHybrid =
    '<form><input type="hidden" name="csrf_token" value="synth-tok-a">' +
    '<input type="hidden" name="csrf_test_name" value="synth-tok-b"></form>';
  assertEquals(
    { csrf_token: 'synth-tok-a', csrf_test_name: 'synth-tok-b' },
    extractLoginCsrfFields(htmlHybrid, { csrf_cookie_name: 'synth-cookie-c' }),
    'hybrid form prefers HTML inputs over cookie',
  );

  // Cookie fallback when HTML lacks csrf_test_name
  assertEquals(
    { csrf_token: 'synth-tok-a', csrf_test_name: 'synth-cookie-c' },
    extractLoginCsrfFields(htmlLegacy, { csrf_cookie_name: 'synth-cookie-c' }),
    'cookie fallback fills csrf_test_name alongside csrf_token',
  );
  assertEquals(
    { csrf_test_name: 'synth-cookie-c' },
    extractLoginCsrfFields('<html>no inputs</html>', { csrf_cookie_name: 'synth-cookie-c' }),
    'cookie-only fallback',
  );
  assertEquals({}, extractLoginCsrfFields('<html>empty</html>', {}), 'no csrf anywhere');
}

/**
 * testUpdateSessionCookies — rotates Set-Cookie headers into session state.
 */
function testUpdateSessionCookies() {
  const session = {
    ciSession: 'synth-sess-1',
    csrfCookie: 'synth-csrf-1',
    allCookies: {
      '3doctor_ci4_session': 'synth-sess-1',
      'csrf_cookie_name': 'synth-csrf-1',
    },
  };
  const mockRes = {
    getAllHeaders: function() {
      return {
        'Set-Cookie': [
          'csrf_cookie_name=synth-csrf-2; Path=/; SameSite=Lax',
          '3doctor_ci4_session=synth-sess-2; Path=/; HttpOnly',
        ],
      };
    },
  };
  const updated = updateSessionCookies(session, mockRes);
  assertEquals('synth-sess-2', updated.ciSession, 'ciSession rotated');
  assertEquals('synth-csrf-2', updated.csrfCookie, 'csrfCookie rotated');
  assertEquals('synth-csrf-2', updated.allCookies.csrf_cookie_name, 'allCookies updated');
}

/**
 * testExtractCsrfFromRefreshBody — parses CI4 /main/csrf/refresh response shapes.
 */
function testExtractCsrfFromRefreshBody() {
  assertEquals('synth-r1', extractCsrfFromRefreshBody('{"csrf_test_name":"synth-r1"}'), 'csrf_test_name key');
  assertEquals('synth-r2', extractCsrfFromRefreshBody('{"csrf_hash":"synth-r2"}'), 'csrf_hash key');
  assertEquals('synth-r3', extractCsrfFromRefreshBody('{"csrfToken":"synth-r3"}'), 'csrfToken key');
  assertEquals('synth-r4', extractCsrfFromRefreshBody('{"token":"synth-r4"}'), 'token key');
  assertEquals('synth-r5', extractCsrfFromRefreshBody('{"data":{"hash":"synth-r5"}}'), 'nested data.hash');
  assertEquals('', extractCsrfFromRefreshBody('<html><body>403 Forbidden</body></html>'), 'HTML rejected');
  assertEquals('', extractCsrfFromRefreshBody(''), 'empty string');
  assertEquals('', extractCsrfFromRefreshBody(null), 'null');
}

/**
 * testAppendCsrfToPayload — appends or replaces CSRF field in form payload.
 */
function testAppendCsrfToPayload() {
  assertEquals(
    'report_pv=54&csrf_test_name=synth-tok-1',
    appendCsrfToPayload('report_pv=54', 'synth-tok-1'),
    'appends default csrf_test_name',
  );
  assertEquals(
    'report_pv=54&csrf_test_name=synth-tok-2&report_budget=2570',
    appendCsrfToPayload('report_pv=54&csrf_test_name=synth-tok-1&report_budget=2570', 'synth-tok-2'),
    'replaces existing csrf_test_name in place',
  );
  assertEquals(
    'custom_csrf=a%2Bb',
    appendCsrfToPayload('', 'a+b', 'custom_csrf'),
    'custom fieldName + URL encoding on empty payload',
  );
  assertEquals('report_pv=54', appendCsrfToPayload('report_pv=54', ''), 'empty token leaves payload unchanged');
}
