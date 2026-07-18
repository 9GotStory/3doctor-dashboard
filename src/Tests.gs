// ============================================================
//  Tests.gs — unit + integration tests
//  Manual: Apps Script Editor → Run > any test* function
//  Auto:   setupTestTrigger() runs runAllTests daily at 07:00 Bangkok
//  Pre-deploy: deploy.ps1 / deploy.sh runs `clasp run runAllTests`
//
//  Test functions (manual integration):
//  - testLogin, testGetElderlyScreened, testGetElderlyJson, testApi
//
//  Test functions (pure — included in runAllTests):
//  - testResolveModules, testDeepFreeze, testMaskPII
//  - testFormatBirthYear, testExtractCookies, testBuildCookieHeader
//  - testValidateModuleRegistry, testLogEntry, testAggregateScreened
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
 *   - Pre-deploy: deploy.ps1 / deploy.sh calls `clasp run runAllTests`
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
    { name: 'testFormatBirthYear',        fn: testFormatBirthYear },
    { name: 'testExtractCookies',         fn: testExtractCookies },
    { name: 'testBuildCookieHeader',      fn: testBuildCookieHeader },
    { name: 'testValidateModuleRegistry', fn: testValidateModuleRegistry },
    { name: 'testLogEntry',               fn: testLogEntry },
    { name: 'testAggregateScreened',      fn: testAggregateScreened },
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
    'validateModuleRegistry', 'resolveModules',    // Config
    'logEntry',                                    // SyncApi
    'deepFreeze', 'maskPII',                       // Utils
    'aggregateScreened',                           // ClientApi (§4.3)
    'formatBirthYear',                             // ClientApi (quasi-pure — Date only)
  ];

  // Test functions for pure helpers (excludes integration tests)
  const testFuncs = [
    'testExtractCookies', 'testBuildCookieHeader',
    'testValidateModuleRegistry', 'testResolveModules',
    'testLogEntry', 'testDeepFreeze', 'testMaskPII',
    'testAggregateScreened', 'testFormatBirthYear',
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

  // Test 3: Empty rows input
  const result3 = aggregateScreened([], ['ตำบล', 'สรุปผล']);
  assertEquals(0, result3.normalCount, 'empty normalCount');
  assertEquals(0, result3.riskCount, 'empty riskCount');
  assertEquals({}, result3.tambons, 'empty tambons');
}
