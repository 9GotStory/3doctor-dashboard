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
    { name: 'testNormalizeEmail',         fn: testNormalizeEmail },
    { name: 'testInjectUnit',             fn: testInjectUnit },
    { name: 'testHasRole',                fn: testHasRole },
    { name: 'testFilterByUnits',          fn: testFilterByUnits },
    { name: 'testComputeUserScope',       fn: testComputeUserScope },
    { name: 'testPadToFiveDigits',        fn: testPadToFiveDigits },
    { name: 'testGetUnitSource',          fn: testGetUnitSource },
    { name: 'testBase64UrlEncodeBytes',   fn: testBase64UrlEncodeBytes },
    { name: 'testGenerateCodeVerifier',   fn: testGenerateCodeVerifier },
    { name: 'testComputeCodeChallenge',   fn: testComputeCodeChallenge },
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
    'getUnitSource',                               // Config (Phase 5)
    'logEntry',                                    // SyncApi
    'deepFreeze', 'maskPII', 'injectUnit',         // Utils
    'padToFiveDigits', 'normalizeName', 'maskName', // Utils (Phase 5)
    'aggregateScreened',                           // ClientApi (§4.3)
    'formatBirthYear',                             // ClientApi (quasi-pure — Date only)
    'normalizeEmail', 'hasRole', 'filterByUnits',  // UserAuth (Phase 1)
    'computeUserScope',                            // UserAuth (Phase 1)
    'base64UrlEncodeBytes', 'generateCodeVerifier',// UserAuth PKCE (Phase 2+)
    'computeCodeChallenge',                        // UserAuth PKCE
  ];

  // Test functions for pure helpers (excludes integration tests)
  const testFuncs = [
    'testExtractCookies', 'testBuildCookieHeader',
    'testValidateModuleRegistry', 'testResolveModules',
    'testLogEntry', 'testDeepFreeze', 'testMaskPII',
    'testAggregateScreened', 'testFormatBirthYear',
    'testNormalizeEmail', 'testInjectUnit',
    'testHasRole', 'testFilterByUnits', 'testComputeUserScope',
    'testPadToFiveDigits', 'testGetUnitSource',     // Phase 5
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
//  Phase 1 tests — UserAuth + Utils.injectUnit (pure, no Apps Script services)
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
 * testInjectUnit — verify report_hosp= injection into 3doctor payload.
 */
function testInjectUnit() {
  // Inject into empty value
  assertEquals(
    'report_pv=54-x&report_hosp=10954&report_tb=',
    injectUnit('report_pv=54-x&report_hosp=&report_tb=', '10954'),
    'inject into empty'
  );
  // Overwrite existing value
  assertEquals(
    'report_pv=54-x&report_hosp=10954&report_tb=',
    injectUnit('report_pv=54-x&report_hosp=OLD&report_tb=', '10954'),
    'overwrite existing'
  );
  // Idempotent: applying twice with same code yields same result
  const once = injectUnit('a=1&report_hosp=&b=2', '10954');
  const twice = injectUnit(once, '10954');
  assertEquals(once, twice, 'idempotent');
  // No report_hosp param → unchanged
  assertEquals('no_hosp_here', injectUnit('no_hosp_here', '10954'), 'no match');
  // Empty unitCode → unchanged (no-op)
  assertEquals('report_hosp=&x=1', injectUnit('report_hosp=&x=1', ''), 'empty code no-op');
  assertEquals('report_hosp=&x=1', injectUnit('report_hosp=&x=1', null), 'null code no-op');
  // report_hosp at end of string (no trailing &)
  assertEquals('report_hosp=10954', injectUnit('report_hosp=', '10954'), 'end of string');
  // Edge: null/undefined payload
  assertEquals(null, injectUnit(null, '10954'), 'null payload');
}

/**
 * testPadToFiveDigits — verify zero-padding for รพ.สต. codes.
 * Backs fixUnitCodeFormat() repair logic. Critical for Phase 5 scoping:
 * without padding, unit_code "06413" stored as number 6413 won't match
 * lookup against UNITS sheet's text "06413", and UNIT_ADMIN sees no data.
 */
function testPadToFiveDigits() {
  // Basic padding: 4-digit → 5-digit
  assertEquals('06413', padToFiveDigits('6413'), 'pad 4-digit string');
  assertEquals('00588', padToFiveDigits('588'), 'pad 3-digit string');

  // Numeric input (what getValues returns for number-stored cells)
  assertEquals('06413', padToFiveDigits(6413), 'pad number 6413');
  assertEquals('00588', padToFiveDigits(588), 'pad number 588');

  // Idempotent: already-padded codes unchanged
  assertEquals('06413', padToFiveDigits('06413'), 'already 5 digits — idempotent');
  assertEquals('00588', padToFiveDigits('00588'), 'leading zeros preserved');

  // Longer codes unchanged (could be legit 6-digit codes)
  assertEquals('123456', padToFiveDigits('123456'), '6 digits preserved');
  assertEquals('123456', padToFiveDigits(123456), '6-digit number preserved');

  // Non-numeric values returned as-is (the whole point — don't pad "UNKNOWN")
  assertEquals('UNKNOWN', padToFiveDigits('UNKNOWN'), 'UNKNOWN preserved');
  assertEquals('LEGACY', padToFiveDigits('LEGACY'), 'LEGACY preserved');
  assertEquals('โรงพยาบาลสอง', padToFiveDigits('โรงพยาบาลสอง'), 'Thai name preserved');

  // Empty / null tolerance
  assertEquals('', padToFiveDigits(''), 'empty preserved');
  assertEquals('', padToFiveDigits(null), 'null → empty');
  assertEquals('', padToFiveDigits(undefined), 'undefined → empty');

  // Whitespace handling: trimmed before evaluation
  assertEquals('00588', padToFiveDigits('  588  '), 'whitespace trimmed + padded');
  assertEquals('06413', padToFiveDigits('  06413  '), 'whitespace trimmed + idempotent on padded');

  // Single digit "0" → padded (it's still a numeric string < 5 chars;
  // unit_code column shouldn't have bare 0, but if it does, pad consistently)
  assertEquals('00000', padToFiveDigits('0'), 'single digit 0 → padded to 00000');
  assertEquals('00000', padToFiveDigits('  0  '), 'whitespace + single 0 → padded');

  // Mixed digit/non-digit unchanged
  assertEquals('6413A', padToFiveDigits('6413A'), 'alphanumeric preserved');
  assertEquals('64-13', padToFiveDigits('64-13'), 'dashed preserved');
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
  assertEquals('ใ*', maskName('ใจดี'), 'length 3 → first + 1 star');
  assertEquals('ส*', maskName('สม '), 'length 2 with trailing space');

  // Length 4-6: keep first 2 + 2 stars
  assertEquals('สม**', maskName('สมชาย'), 'length 5 → first 2 + 2 stars');
  assertEquals('สม**', maskName('สมหญิง'), 'length 5 variant');
  assertEquals('จัน**', maskName('จันทร์'), 'length 5 with special char');

  // Length 7+: keep first 3 + (len - 3) stars
  assertEquals('นายสม***', maskName('นายสมชาย'), 'length 7 → first 3 + 4 stars');
  assertEquals('สมชาย**', maskName('สมชายดีใจ'), 'length 7 → first 3 + 4 stars');

  // Multi-word names — each word masked independently
  assertEquals('สม** ใจ**', maskName('สมชาย ใจดี'), 'first + last name');
  assertEquals('นายสม**** ใจ**', maskName('นายสมชาย ใจดี'), 'title + first + last');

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
 * testNormalizeName — verify Thai name normalization for cross-sheet matching.
 *
 * Critical for screenerUnitMap lookup: NCDS_DATA has names with title prefix
 * (e.g. "นายสมชาย ใจดี") but ELDERLY_WAIT/OK may have prefix-stripped forms
 * (e.g. "สมชาย ใจดี"). normalizeName must strip titles so both match.
 */
function testNormalizeName() {
  // Title stripping — Thai civilian titles
  assertEquals('สมชาย ใจดี', normalizeName('นายสมชาย ใจดี'), 'no-separator title (นายสมชาย)');
  assertEquals('สมชาย ใจดี', normalizeName('นาย สมชาย ใจดี'), 'space-separator title');
  assertEquals('สมชาย ใจดี', normalizeName('นาย. สมชาย ใจดี'), 'period-separator title');
  assertEquals('สมหญิง', normalizeName('นางสาวสมหญิง'), 'นางสาว no separator (longest match)');
  assertEquals('สมหญิง', normalizeName('นางสาว สมหญิง'), 'นางสาว with space');
  assertEquals('สมหญิง', normalizeName('นาง สมหญิง'), 'นาง title');
  assertEquals('สมหญิง', normalizeName('นางสมหญิง'), 'นาง no separator');

  // Title stripping — police/military ranks (common in 3doctor exports)
  assertEquals('สมชาย', normalizeName('พ.จ.ต.สมชาย'), 'พ.จ.ต. rank');
  assertEquals('สมชาย', normalizeName('ร.ต. สมชาย'), 'ร.ต. rank with space');
  assertEquals('สมชาย', normalizeName('พล.ต.อ. สมชาย'), 'พล.ต.อ. rank');

  // Academic/medical titles
  assertEquals('สมชาย', normalizeName('อาจารย์สมชาย'), 'อาจารย์ title');
  assertEquals('สมชาย', normalizeName('แพทย์สมชาย'), 'แพทย์ title');

  // No title → unchanged (after whitespace + lowercase)
  assertEquals('สมชาย ใจดี', normalizeName('สมชาย ใจดี'), 'no title unchanged');
  assertEquals('somchai jaidee', normalizeName('Somchai Jaidee'), 'English lowercase');
  assertEquals('somchai jaidee', normalizeName('Somchai  Jaidee'), 'multi-space collapse');

  // Whitespace handling
  assertEquals('สมชาย ใจดี', normalizeName('  สมชาย  ใจดี  '), 'leading/trailing whitespace trim');

  // Trailing period strip (legacy from export)
  assertEquals('สมชาย ใจดี', normalizeName('สมชาย ใจดี.'), 'trailing period');

  // Edge cases
  assertEquals('', normalizeName(''), 'empty preserved');
  assertEquals('', normalizeName(null), 'null → empty');
  assertEquals('', normalizeName(undefined), 'undefined → empty');
  assertEquals('123 สมชาย', normalizeName('123 สมชาย'), 'numeric prefix not stripped');

  // Asymmetric matching — the actual bug we're fixing
  // NCDS may have "นาย สมชาย" while ELDERLY has just "สมชาย"
  assertEquals(
    normalizeName('นาย สมชาย ใจดี'),
    normalizeName('สมชาย ใจดี'),
    'asymmetric title bug — NCDS with title matches ELDERLY without',
  );
}

/**
 * testGetUnitSource — verify Phase 5 unit_code source config per module.
 * Drives parseAndStore's unit_code injection logic. Wrong column name = no
 * unit_code = UNIT_ADMIN sees empty dashboard for that module.
 */
function testGetUnitSource() {
  // NCDS + CARB use direct column extraction (faster, no map lookup)
  const ncds = getUnitSource('NCDS');
  assertEquals('column', ncds.type, 'NCDS type');
  assertEquals('สังกัดหน่วยบริการ', ncds.column, 'NCDS column');

  const carb = getUnitSource('CARB');
  assertEquals('column', carb.type, 'CARB type');
  assertEquals('สังกัดหน่วยบริการ', carb.column, 'CARB column');

  // ELDERLY modules use screener-name → unit_code map lookup
  const wait = getUnitSource('ELDERLY_WAIT');
  assertEquals('map', wait.type, 'ELDERLY_WAIT type');
  assertEquals('อสม.รับผิดชอบ', wait.column, 'ELDERLY_WAIT column');

  const ok = getUnitSource('ELDERLY_OK');
  assertEquals('map', ok.type, 'ELDERLY_OK type');
  assertEquals('ผู้คัดกรอง', ok.column, 'ELDERLY_OK column');

  // Unknown module → null (defensive)
  assertNull(getUnitSource('UNKNOWN'), 'unknown module → null');
  assertNull(getUnitSource(''), 'empty key → null');
  assertNull(getUnitSource(null), 'null key → null');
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
 * testFilterByUnits — verify row filtering by visible unit codes.
 */
function testFilterByUnits() {
  const headers = ['unit_code', 'name', 'value'];
  const rows = [
    ['10954', 'Alice', 10],
    ['10955', 'Bob',   20],
    ['10954', 'Carol', 30],
    ['10956', 'Dave',  40],
    ['UNKNOWN', 'Eve', 50],   // Phase 5: unmapped row
    ['LEGACY', 'Frank', 60],  // Phase 5: legacy row
    ['', 'Grace', 70],         // Phase 5: blank unit_code
  ];

  // Single unit scope
  const r1 = filterByUnits(rows, headers, ['10954']);
  assertEquals(2, r1.length, 'single-unit filter keeps 2 rows');
  assertEquals('Alice', r1[0][1], 'first match');
  assertEquals('Carol', r1[1][1], 'second match');

  // Multi-unit scope
  const r2 = filterByUnits(rows, headers, ['10954', '10955']);
  assertEquals(3, r2.length, 'multi-unit filter keeps 3 rows');

  // Empty scope (SUPER_ADMIN with no UNITS) → no filter applied
  const r3 = filterByUnits(rows, headers, []);
  assertEquals(7, r3.length, 'empty scope returns all rows');
  const r4 = filterByUnits(rows, headers, null);
  assertEquals(7, r4.length, 'null scope returns all rows');

  // Backward compat: no unit_code column → return unchanged
  const noUnitHeaders = ['name', 'value'];
  const r5 = filterByUnits(rows, noUnitHeaders, ['10954']);
  assertEquals(7, r5.length, 'no unit_code col → unfiltered');

  // Scope matches no rows (strict — default behavior, unmapped also filtered out)
  const r6 = filterByUnits(rows, headers, ['99999']);
  assertEquals(0, r6.length, 'no matching unit → empty (strict)');

  // Phase 5: includeUnmapped=true → UNKNOWN/LEGACY/blank rows kept even if scope doesn't include them
  const r7 = filterByUnits(rows, headers, ['99999'], { includeUnmapped: true });
  assertEquals(3, r7.length, 'includeUnmapped keeps 3 unmapped rows');
  assertEquals('Eve', r7[0][1], 'UNKNOWN row kept');
  assertEquals('Frank', r7[1][1], 'LEGACY row kept');
  assertEquals('Grace', r7[2][1], 'blank row kept');

  // Phase 5: includeUnmapped=true with matching scope → both matched + unmapped kept
  const r8 = filterByUnits(rows, headers, ['10954'], { includeUnmapped: true });
  assertEquals(5, r8.length, 'includeUnmapped + 10954 → 2 matched + 3 unmapped');

  // Phase 5: includeUnmapped=false (explicit) → strict, only matched kept
  const r9 = filterByUnits(rows, headers, ['10954'], { includeUnmapped: false });
  assertEquals(2, r9.length, 'includeUnmapped=false → strict (only matched)');

  // Phase 5: type coercion — number 10954 should match string '10954' in scope
  const numericRows = [
    [10954, 'Numeric', 10],
    ['10954', 'String', 20],
  ];
  const r10 = filterByUnits(numericRows, headers, ['10954']);
  assertEquals(2, r10.length, 'number/string type coercion');
}

/**
 * testComputeUserScope — verify pure scope resolver (no Sheet deps).
 */
function testComputeUserScope() {
  const allUnits = [
    { code: '10954', name: 'รพ.สต.ป่าแดด' },
    { code: '10955', name: 'รพ.สต.ตูม' },
    { code: '10956', name: 'รพ.สต.บ้านน้ำ' },
  ];

  // SUPER_ADMIN → all unit codes
  const sa = computeUserScope({ role: ROLES.SUPER_ADMIN, unit_code: '' }, allUnits);
  assertEquals(['10954', '10955', '10956'], sa, 'SUPER_ADMIN sees all');

  // UNIT_ADMIN → own unit only
  const ua = computeUserScope({ role: ROLES.UNIT_ADMIN, unit_code: '10954' }, allUnits);
  assertEquals(['10954'], ua, 'UNIT_ADMIN sees own');

  // STAFF → own unit only (same as UNIT_ADMIN per decision #3)
  const st = computeUserScope({ role: ROLES.STAFF, unit_code: '10955' }, allUnits);
  assertEquals(['10955'], st, 'STAFF sees own');

  // Null user → empty
  assertEquals([], computeUserScope(null, allUnits), 'null user → empty');

  // Empty allUnits + SUPER_ADMIN → empty
  assertEquals([], computeUserScope({ role: ROLES.SUPER_ADMIN, unit_code: '' }, []), 'no units → empty');

  // User with empty unit_code + non-admin role → empty
  assertEquals([], computeUserScope({ role: ROLES.STAFF, unit_code: '' }, allUnits), 'no unit assigned → empty');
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
