// ============================================================
//  Tests.gs โ€” unit + integration tests
//  Manual: Apps Script Editor โ’ Run > any test* function
//  Auto:   setupTestTrigger() runs runAllTests daily at 07:00 Bangkok
//  Pre-deploy: deploy.ps1 / deploy.sh runs `clasp run runAllTests`
//
//  Test functions (manual integration):
//  - testLogin, testGetElderlyScreened, testGetElderlyJson, testApi
//
//  Test functions (pure โ€” included in runAllTests):
//  - testResolveModules, testDeepFreeze, testMaskPII
//  - testFormatBirthYear, testExtractCookies, testBuildCookieHeader
//  - testValidateModuleRegistry, testLogEntry, testAggregateScreened
// ============================================================

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Test aggregator + assertion helpers (ยง4.1)
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * runAllTests โ€” runs every pure test function + reports results.
 * Throws on first failure AFTER running all tests (so you see all failures).
 *
 * Usage:
 *   - Manual: Apps Script Editor โ’ Run > runAllTests
 *   - Time trigger: setupTestTrigger() runs this daily at 07:00 Bangkok
 *   - Pre-deploy: deploy.ps1 / deploy.sh calls `clasp run runAllTests`
 *
 * @return {{passed: number, failed: number, total: number, failures: Array.<string>}}
 */
function runAllTests() {
  console.log("=== runAllTests start ===");

  // Use direct function refs (NOT this[name]()) โ€” strict mode breaks this lookup.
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
      console.log("โ… " + t.name);
    } catch (e) {
      results.push({ name: t.name, pass: false, error: e.message });
      console.error("โ " + t.name + ": " + e.message);
    }
  });

  const passed = results.filter(function(r) { return r.pass; }).length;
  const failed = results.length - passed;
  const failures = results.filter(function(r) { return !r.pass; })
                          .map(function(r) { return r.name + " โ€” " + r.error; });

  console.log({step: "runAllTests summary", passed: passed, failed: failed, total: results.length});
  if (failed > 0) {
    throw new Error(failed + "/" + results.length + " tests failed: " + failures.join("; "));
  }
  return { passed: passed, failed: failed, total: results.length, failures: failures };
}

/**
 * coverageReport โ€” print test coverage stats.
 * Counts pure functions vs test functions to verify coverage ratio.
 */
function coverageReport() {
  // Pure functions (no Apps Script service deps)
  const pureFuncs = [
    'extractCookies', 'buildCookieHeader',         // Auth
    'validateModuleRegistry', 'resolveModules',    // Config
    'logEntry',                                    // SyncApi
    'deepFreeze', 'maskPII', 'maskName',           // Utils
    'aggregateScreened',                           // ClientApi (ยง4.3)
    'formatBirthYear',                             // ClientApi (quasi-pure โ€” Date only)
    'normalizeEmail', 'hasRole', 'filterByTambon', // UserAuth (tambon scoping)
    'computeUserScope',                            // UserAuth (tambon scoping)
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

  // Integration tests (manual โ€” not in runAllTests)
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
    console.log("  " + (hasTest ? "โ“" : "โ—") + " " + fn);
  });
}

// โ”€โ”€โ”€ Assertion helpers (pure JS, no Apps Script services) โ”€โ”€โ”€

/** Throws if expected !== actual (deep equality via JSON.stringify). */
function assertEquals(expected, actual, label) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    throw new Error((label || "assertEquals") +
      " โ€” expected: " + JSON.stringify(expected) +
      ", actual: " + JSON.stringify(actual));
  }
}

/** Throws if unexpected === actual (deep equality). */
function assertNotEquals(unexpected, actual, label) {
  if (JSON.stringify(unexpected) === JSON.stringify(actual)) {
    throw new Error((label || "assertNotEquals") +
      " โ€” values should differ but both: " + JSON.stringify(actual));
  }
}

/** Throws if value !== true. */
function assertTrue(value, label) {
  if (value !== true) {
    throw new Error((label || "assertTrue") + " โ€” expected true, got: " + JSON.stringify(value));
  }
}

/** Throws if value !== null. */
function assertNull(value, label) {
  if (value !== null) {
    throw new Error((label || "assertNull") + " โ€” expected null, got: " + JSON.stringify(value));
  }
}

/** Throws if fn() does not throw. */
function assertThrows(fn, label) {
  try { fn(); }
  catch (e) { return; }
  throw new Error((label || "assertThrows") + " โ€” expected exception but none thrown");
}

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Test functions (manual integration)
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/** testLogin() โ€” เธ—เธ”เธชเธญเธ login เธญเธขเนเธฒเธเน€เธ”เธตเธขเธง */
function testLogin() {
  const props = PropertiesService.getScriptProperties();
  const session = doLogin(props.getProperty(CONFIG.PROP_PID), props.getProperty(CONFIG.PROP_PASSWORD));
  console.log(session ? "๐ Login OK: " + session.ciSession.substring(0, 16) + "..." : "โ Login FAILED");
}

function testGetElderlyScreened() {
  try {
    console.log("=== testGetElderlyScreened ===");
    const raw = getElderlyScreened(1, '', '');
    console.log("raw type: " + typeof raw);
    // getElderlyScreened return string (JSON.stringify) โ€” parse เธเนเธญเธเน€เธเนเธฒเธ–เธถเธ field
    const result = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (result) {
      console.log("total: " + result.total + " | pages: " + result.pages + " | records: " + (result.records||[]).length);
      if (result.error) console.log("โ ๏ธ error: " + result.error);
    } else {
      console.log("result is NULL");
    }
  } catch(e) {
    console.error(e);
    console.error({test: "testGetElderlyScreened"});
  }
}

/** testGetElderlyJson() โ€” เธฃเธฑเธเนเธ Apps Script Editor เน€เธเธทเนเธญเธ”เธน error เธเธฃเธดเธ */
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
    // Log summary เน€เธ—เนเธฒเธเธฑเนเธ โ€” เนเธกเน dump records (PDPA: เน€เธฅเธเธเธฑเธ•เธฃ + เธเธทเนเธญ-เธเธฒเธกเธชเธเธธเธฅ)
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
/** testApi() โ€” เธ—เธ”เธชเธญเธ JSON output */
function testApi() {
  const ncds = getNcdsJson();
  console.log("NCDs: " + ncds.total + " | " + ncds.updatedAt);
  const carb = getCarbJson();
  console.log("CARB: " + carb.total + " | " + carb.updatedAt);
}

/**
 * testResolveModules() โ€” เธ•เธฃเธงเธ MODULE_REGISTRY + MODULE_GROUPS
 * เธฃเธฑเธเนเธ Apps Script Editor โ’ เธ”เธน Logger เน€เธเธทเนเธญเธขเธทเธเธขเธฑเธ resolve เธ–เธนเธเธ•เนเธญเธ
 * Expected:
 *   ALL:     NCDS,CARB,ELDERLY_WAIT,ELDERLY_OK
 *   ELDERLY: ELDERLY_WAIT,ELDERLY_OK
 *   NCDS:    NCDS
 *   INVALID: null โ“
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
  console.log("INVALID: " + (invalid === null ? "null โ“" : "BUG โ—"));
  console.log("=== total modules in registry: " + Object.keys(MODULE_REGISTRY).length + " ===");
}

/**
 * testDeepFreeze โ€” verify CONFIG + MODULE_GROUPS are deeply frozen.
 * Mutation attempts should throw TypeError in V8 strict mode.
 */
function testDeepFreeze() {
  'use strict';
  console.log("=== testDeepFreeze ===");
  let pass = 0, fail = 0;
  function tryMutate(label, fn) {
    try {
      fn();
      console.log("โ " + label + " โ€” mutate SUCCEEDED (frozen NOT working)");
      fail++;
    } catch (e) {
      console.log("โ… " + label + " โ€” TypeError: " + e.message);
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
 * testMaskPII โ€” verify maskPII redacts all PII patterns.
 * Covers: 13-digit IDs, dashed ID format, Thai mobile, +66 country code,
 *         JSON fields (mixed-case keys), escaped quotes in JSON values.
 */
function testMaskPII() {
  console.log("=== testMaskPII ===");
  const sample = JSON.stringify({
    name: "เธชเธกเธเธฒเธข เนเธเธ”เธต",
    fullName: "Somchai Jaidee",
    idCard: "1234567890123",
    pid: "9876543210987",
    "เน€เธฅเธเธเธฑเธ•เธฃเธเธฃเธฐเธเธฒเธเธ": "1111111111111",
    "เธเธทเนเธญ-เธเธฒเธกเธชเธเธธเธฅ": "เธกเธฒเธเธต เธกเธตเธ”เธต",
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
  const dashed = "เน€เธฅเธ 1-2345-67890-12-3 เน€เธเธญเธฃเน +66812345678";
  const maskedDashed = maskPII(dashed);
  console.log("Dashed/+66 test: " + maskedDashed);

  let pass = true;
  if (/\d{13}/.test(masked))                                  { console.log("โ 13-digit ID leaked"); pass = false; }
  if (!/\[REDACTED\]/.test(masked))                            { console.log("โ name/idCard not redacted"); pass = false; }
  if (/0812345678|0612345678/.test(masked))                    { console.log("โ phone/mobile leaked"); pass = false; }
  if (/\d-\d{4}-\d{5}-\d{2}-\d/.test(maskedDashed))            { console.log("โ dashed ID format leaked"); pass = false; }
  if (/\+668\d{8}/.test(maskedDashed))                         { console.log("โ +66 country code leaked"); pass = false; }
  try { JSON.parse(maskedEsc); } catch (e)                     { console.log("โ escaped-quotes output invalid JSON: " + e.message); pass = false; }
  if (pass) console.log("โ… All PII patterns redacted (including edge cases)");
}

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Pure function tests (ยง4.2 โ€” included in runAllTests)
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * testFormatBirthYear โ€” verify CEโ”BE conversion + format handling.
 * Note: Bangkok TZ (UTC+7) โ€” getFullYear returns Bangkok year.
 */
function testFormatBirthYear() {
  // Date object (CE 1949 โ’ เธ.เธจ. 2492)
  assertEquals('2492', formatBirthYear(new Date('1949-11-30T00:00:00.000Z')), 'Date CE');
  // Date object (เธ.เธจ. 2492 stored as CE 2492 โ’ no +543)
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
 * testExtractCookies โ€” verify cookie parsing from HTTPResponse-like objects.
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
  assertEquals({}, extractCookies(mockNone), 'no cookies โ€” empty obj');
}

/**
 * testBuildCookieHeader โ€” verify serialization of cookie object โ’ header string.
 */
function testBuildCookieHeader() {
  assertEquals('k1=v1; k2=v2', buildCookieHeader({k1: 'v1', k2: 'v2'}), 'basic 2 cookies');
  assertEquals('single=val', buildCookieHeader({single: 'val'}), 'single cookie');
  assertEquals('', buildCookieHeader({}), 'empty obj');
  // Special chars in value (should pass through)
  assertEquals('tok=abc%3Ddef', buildCookieHeader({tok: 'abc%3Ddef'}), 'encoded value');
}

/**
 * testValidateModuleRegistry โ€” verify required fields exist on every module.
 */
function testValidateModuleRegistry() {
  // validateModuleRegistry() reads global MODULE_REGISTRY โ€” should return [] (no errors)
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
 * testLogEntry โ€” verify logEntry returns properly formatted timestamp.
 */
function testLogEntry() {
  const entry = logEntry("test message");
  assertTrue(typeof entry.time === 'string', 'time is string');
  assertEquals('test message', entry.msg, 'msg preserved');
  // Time format should be HH:MM:SS
  assertTrue(/^\d{2}:\d{2}:\d{2}$/.test(entry.time),
    'time format HH:MM:SS โ€” got: ' + entry.time);
}

/**
 * testAggregateScreened โ€” verify aggregation logic extracted from getElderlyJson (ยง4.3).
 */
function testAggregateScreened() {
  // Test 1: Basic aggregation (tambon + summary)
  const headers1 = ['เธ•เธณเธเธฅ', 'เธชเธฃเธธเธเธเธฅ'];
  const rows1 = [
    ['เธ•เธนเธก', 'เธเธเธ•เธด'],
    ['เธ•เธนเธก', 'เน€เธชเธตเนเธขเธ'],
    ['เธเนเธฒเนเธ”เธ”', 'เน€เธชเธตเนเธขเธ'],
    ['', 'เนเธกเนเธชเธเนเธ'],  // empty tambon falls into '' bucket
  ];
  const result1 = aggregateScreened(rows1, headers1);
  assertEquals(1, result1.normalCount, 'normalCount');
  assertEquals(2, result1.riskCount, 'riskCount');  // '' + 'เนเธกเนเธชเธเนเธ' not counted as risk
  assertEquals(1, result1.tambons['เธ•เธนเธก'].normal, 'เธ•เธนเธก normal');
  assertEquals(1, result1.tambons['เธ•เธนเธก'].risk, 'เธ•เธนเธก risk');
  assertEquals(1, result1.tambons['เธเนเธฒเนเธ”เธ”'].risk, 'เธเนเธฒเนเธ”เธ” risk');

  // Test 2: Dim columns (column index 10-18 + /เธ”เนเธฒเธเธ—เธตเน N/ header pattern)
  const headers2 = [];
  for (let i = 0; i < 15; i++) headers2.push('col' + i);
  headers2[10] = 'เธ”เนเธฒเธเธ—เธตเน 1';  // dim column at index 10
  headers2[0] = 'เธ•เธณเธเธฅ';
  headers2[1] = 'เธชเธฃเธธเธเธเธฅ';
  const rows2 = [
    ['เธ•เธนเธก', 'เน€เธชเธตเนเธขเธ', '', '', '', '', '', '', '', '', 'เน€เธชเธตเนเธขเธ', '', '', '', ''],  // row[10]='เน€เธชเธตเนเธขเธ'
    ['เธ•เธนเธก', 'เธเธเธ•เธด',   '', '', '', '', '', '', '', '', 'เธเธเธ•เธด',   '', '', '', ''],  // row[10]='เธเธเธ•เธด'
  ];
  const result2 = aggregateScreened(rows2, headers2);
  assertEquals(2, result2.dimCounts['เธ”เนเธฒเธเธ—เธตเน 1'].total, 'dim total');
  assertEquals(1, result2.dimCounts['เธ”เนเธฒเธเธ—เธตเน 1'].risk, 'dim risk');

  // Test 2b: Real schema with all 9 dims (regression for dim 9 = 0% bug).
  // Bug was: `ci >= 10 && ci <= 18` excluded dim 9 at ci=19.
  // Fix: identify dims by header regex alone, no position gate.
  const headers2b = ['unit_code','เธฅเธณเธ”เธฑเธ','เน€เธฅเธเธเธฑเธ•เธฃเธเธฃเธฐเธเธฒเธเธ','เธเธณเธเธณเธซเธเนเธฒ','เธเธทเนเธญ-เธเธฒเธกเธชเธเธธเธฅ',
                     'เธงเธฑเธ/เน€เธ”เธทเธญเธ/เธเธต(เน€เธเธดเธ”)','เธเนเธฒเธเน€เธฅเธเธ—เธตเน','เธซเธกเธนเนเธ—เธตเน','เธ•เธณเธเธฅ','เธญเธณเน€เธ เธญ','เธเธฑเธเธซเธงเธฑเธ”',
                     'เธเธฅเธเธฒเธฃเธเธฑเธ”เธเธฃเธญเธ_เธ”เนเธฒเธเธ—เธตเน 1','เธ”เนเธฒเธเธ—เธตเน 2','เธ”เนเธฒเธเธ—เธตเน 3','เธ”เนเธฒเธเธ—เธตเน 4','เธ”เนเธฒเธเธ—เธตเน 5',
                     'เธ”เนเธฒเธเธ—เธตเน 6','เธ”เนเธฒเธเธ—เธตเน 7','เธ”เนเธฒเธเธ—เธตเน 8','เธ”เนเธฒเธเธ—เธตเน 9','เธชเธฃเธธเธเธเธฅ','เธเธนเนเธเธฑเธ”เธเธฃเธญเธ'];
  // 2 rows: dim 9 has 1 risk + 1 normal โ’ should aggregate to {total:2, risk:1}
  const row2b1 = ['06421','1','x','เธเธฒเธข','เธ','d','-','9','เธซเธฑเธงเน€เธกเธทเธญเธ','เธชเธญเธ','เนเธเธฃเน',
                  'เธเธเธ•เธด','เน€เธชเธตเนเธขเธ','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เน€เธชเธตเนเธขเธ','เน€เธชเธตเนเธขเธ','เธญเธชเธก.เธ'];
  const row2b2 = ['06421','2','y','เธเธฒเธ','เธ','d','-','9','เธซเธฑเธงเน€เธกเธทเธญเธ','เธชเธญเธ','เนเธเธฃเน',
                  'เธเธเธ•เธด','เน€เธชเธตเนเธขเธ','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เธเธเธ•เธด','เน€เธชเธตเนเธขเธ','เน€เธชเธตเนเธขเธ','เธญเธชเธก.เธ'];
  const result2b = aggregateScreened([row2b1, row2b2], headers2b);
  // All 9 dims must be present
  assertEquals(9, Object.keys(result2b.dimCounts).length, 'all 9 dims detected');
  // Dim 9 specifically (was 0% before fix)
  assertEquals(2, result2b.dimCounts['เธ”เนเธฒเธเธ—เธตเน 9'].total, 'dim 9 total (regression)');
  assertEquals(2, result2b.dimCounts['เธ”เนเธฒเธเธ—เธตเน 9'].risk, 'dim 9 risk (regression)');
  // Dim 1 uses prefixed header
  assertEquals(2, result2b.dimCounts['เธเธฅเธเธฒเธฃเธเธฑเธ”เธเธฃเธญเธ_เธ”เนเธฒเธเธ—เธตเน 1'].total, 'dim 1 (prefixed header)');

  // Test 3: Empty rows input
  const result3 = aggregateScreened([], ['เธ•เธณเธเธฅ', 'เธชเธฃเธธเธเธเธฅ']);
  assertEquals(0, result3.normalCount, 'empty normalCount');
  assertEquals(0, result3.riskCount, 'empty riskCount');
  assertEquals({}, result3.tambons, 'empty tambons');
}

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Phase 1 tests - UserAuth + Utils (pure, no Apps Script services)
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * testNormalizeEmail โ€” verify Gmail alias normalization.
 * Covers: lowercase, trim, +tag stripping, @googlemail.com โ’ @gmail.com,
 * non-Gmail passthrough, empty/null input.
 */
function testNormalizeEmail() {
  // Basic lowercase + trim
  assertEquals('user@example.com', normalizeEmail('  User@Example.com  '), 'lowercase + trim');
  // Gmail +tag stripping
  assertEquals('user@gmail.com', normalizeEmail('user+vip@gmail.com'), 'gmail +tag stripped');
  assertEquals('user@gmail.com', normalizeEmail('User+Tag@Gmail.com'), 'mixed-case +tag');
  // googlemail.com โ’ gmail.com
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
 * testMaskName โ€” verify PDPA-compliant name masking (length-based adaptive).
 *
 * Algorithm: short names get more proportional masking (prevent 2-3 char
 * identification), long names get more visible chars (for recognition).
 */
function testMaskName() {
  // Length 1: unchanged
  assertEquals('A', maskName('A'), 'single char unchanged');
  assertEquals('เธ', maskName('เธ'), 'single Thai char unchanged');

  // Length 2-3: keep first + 1 star
  assertEquals('เธช*', maskName('เธชเธก'), 'length 2 โ’ first + 1 star');
  assertEquals('เน*', maskName('เนเธเธ”เธต'), 'length 3 โ’ first + 1 star');
  assertEquals('เธช*', maskName('เธชเธก '), 'length 2 with trailing space');

  // Length 4-6: keep first 2 + 2 stars
  assertEquals('เธชเธก**', maskName('เธชเธกเธเธฒเธข'), 'length 5 โ’ first 2 + 2 stars');
  assertEquals('เธชเธก**', maskName('เธชเธกเธซเธเธดเธ'), 'length 5 variant');
  assertEquals('เธเธฑเธ**', maskName('เธเธฑเธเธ—เธฃเน'), 'length 5 with special char');

  // Length 7+: keep first 3 + (len - 3) stars
  assertEquals('เธเธฒเธขเธชเธก***', maskName('เธเธฒเธขเธชเธกเธเธฒเธข'), 'length 7 โ’ first 3 + 4 stars');
  assertEquals('เธชเธกเธเธฒเธข**', maskName('เธชเธกเธเธฒเธขเธ”เธตเนเธ'), 'length 7 โ’ first 3 + 4 stars');

  // Multi-word names โ€” each word masked independently
  assertEquals('เธชเธก** เนเธ**', maskName('เธชเธกเธเธฒเธข เนเธเธ”เธต'), 'first + last name');
  assertEquals('เธเธฒเธขเธชเธก**** เนเธ**', maskName('เธเธฒเธขเธชเธกเธเธฒเธข เนเธเธ”เธต'), 'title + first + last');

  // Whitespace preservation
  assertEquals('เธชเธก** เนเธ**', maskName('  เธชเธกเธเธฒเธข   เนเธเธ”เธต  '), 'multi-space collapse + trim');

  // Edge cases
  assertEquals('', maskName(''), 'empty โ’ empty');
  assertEquals('', maskName(null), 'null โ’ empty');
  assertEquals('', maskName(undefined), 'undefined โ’ empty');
  assertEquals('', maskName('   '), 'whitespace-only โ’ empty');

  // PDPA sanity check โ€” original name should NOT appear in masked output
  // (when length > 1, at least one char must be masked)
  const samples = ['เธชเธกเธเธฒเธข', 'เธเธฒเธขเธชเธกเธเธฒเธข เนเธเธ”เธต', 'เธเธฃเธฐเน€เธชเธฃเธดเธ เธจเธฃเธตเธชเธเธธเธฅเธ—เธญเธ', 'เธเธฒเธเธชเธฒเธงเธชเธกเธซเธเธดเธ'];
  samples.forEach(function(s) {
    const masked = maskName(s);
    assertNotEquals(s, masked, 'PDPA: "' + s + '" must differ from masked');
  });
}


/**
 * testHasRole โ€” verify role rank comparisons.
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
 * testFilterByTambon โ€” verify row filtering by visible tambon names.
 */
function testFilterByTambon() {
  const headers = ['name', 'เธ•เธณเธเธฅ', 'value'];
  const rows = [
    ['Alice', 'เธ•เธนเธก',    10],
    ['Bob',   'เธเนเธฒเนเธ”เธ”',  20],
    ['Carol', 'เธ•เธนเธก',    30],
    ['Dave',  'เธซเธฑเธงเน€เธกเธทเธญเธ', 40],
    ['Eve',   '',        50],   // empty tambon
  ];

  // Single tambon scope
  const r1 = filterByTambon(rows, headers, ['เธ•เธนเธก']);
  assertEquals(2, r1.length, 'single-tambon filter keeps 2 rows');
  assertEquals('Alice', r1[0][0], 'first match');
  assertEquals('Carol', r1[1][0], 'second match');

  // Multi-tambon scope
  const r2 = filterByTambon(rows, headers, ['เธ•เธนเธก', 'เธเนเธฒเนเธ”เธ”']);
  assertEquals(3, r2.length, 'multi-tambon filter keeps 3 rows');

  // Empty scope โ’ no filter applied (SUPER_ADMIN)
  const r3 = filterByTambon(rows, headers, []);
  assertEquals(5, r3.length, 'empty scope returns all rows');
  const r4 = filterByTambon(rows, headers, null);
  assertEquals(5, r4.length, 'null scope returns all rows');

  // No เธ•เธณเธเธฅ column โ’ return unchanged
  const noTambonHeaders = ['name', 'value'];
  const r5 = filterByTambon(rows, noTambonHeaders, ['เธ•เธนเธก']);
  assertEquals(5, r5.length, 'no เธ•เธณเธเธฅ col โ’ unfiltered');

  // Scope matches no rows
  const r6 = filterByTambon(rows, headers, ['เนเธกเนเธกเธตเธ•เธณเธเธฅเธเธตเน']);
  assertEquals(0, r6.length, 'no matching tambon โ’ empty');
}

/**
 * testComputeUserScope โ€” verify tambon-based scope resolver.
 *
 * Tests path 1 (direct user.tambon field). Path 2 (unit_code โ’ UNITS lookup)
 * requires Sheet access, not unit-testable here โ€” verified via integration test.
 */
function testComputeUserScope() {
  // SUPER_ADMIN โ’ empty (sees all, no filter)
  const sa = computeUserScope({ role: ROLES.SUPER_ADMIN, tambon: '' });
  assertEquals([], sa, 'SUPER_ADMIN โ’ empty (all)');

  // UNIT_ADMIN โ’ own tambon (path 1: direct field)
  const ua = computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: 'เธ•เธนเธก' });
  assertEquals(['เธ•เธนเธก'], ua, 'UNIT_ADMIN sees own tambon');

  // Multi-tambon (comma-separated)
  const multi = computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: 'เธ•เธนเธก,เธเนเธฒเนเธ”เธ”' });
  assertEquals(['เธ•เธนเธก', 'เธเนเธฒเนเธ”เธ”'], multi, 'multi-tambon via comma');

  // Null user โ’ sentinel (sees nothing)
  var nullResult = computeUserScope(null);
  assertEquals(1, nullResult.length, 'null user โ’ sentinel');
  assertEquals('__NO_TAMBON__', nullResult[0], 'null user sentinel value');

  // Non-admin without tambon + without unit_code โ’ sentinel (no data leak)
  var noAccess = computeUserScope({ role: ROLES.STAFF, tambon: '', unit_code: '' });
  assertEquals(1, noAccess.length, 'no tambon + no unit_code โ’ sentinel');
  assertEquals('__NO_TAMBON__', noAccess[0], 'sentinel for no-access user');
}

// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€
//  Phase 2+ PKCE tests โ€” OAuth defense in depth
// โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€โ”€

/**
 * testBase64UrlEncodeBytes โ€” verify RFC 4648 ยง5 base64url encoding.
 * Known vectors from RFC 4648 (modified for URL-safe alphabet + no padding).
 */
function testBase64UrlEncodeBytes() {
  // Empty bytes โ’ empty string
  assertEquals('', base64UrlEncodeBytes([]), 'empty bytes');

  // Single byte 0x66 ('f') โ’ "Zg" (standard base64 "Zg==" โ’ strip padding)
  assertEquals('Zg', base64UrlEncodeBytes([0x66]), 'single byte f');

  // 3 bytes "foo" โ’ "Zm9v" (no special chars)
  assertEquals('Zm9v', base64UrlEncodeBytes([0x66, 0x6f, 0x6f]), 'foo');

  // Bytes that produce + and / in standard base64 โ’ must become - and _
  // 0xFB, 0xFF โ’ standard base64 "+/8=" โ’ base64url "_-8" (no padding)
  // Verify no + or / appears in any output
  const allBytes = [];
  for (let i = 0; i < 256; i++) allBytes.push(i);
  const encoded = base64UrlEncodeBytes(allBytes);
  assertTrue(encoded.indexOf('+') === -1, 'no + in URL-safe encoding');
  assertTrue(encoded.indexOf('/') === -1, 'no / in URL-safe encoding');
  assertTrue(encoded.indexOf('=') === -1, 'no padding =');
}

/**
 * testGenerateCodeVerifier โ€” RFC 7636: 43-128 chars from [A-Z][a-z][0-9]-._~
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
 * testComputeCodeChallenge โ€” S256 method: deterministic for given verifier.
 * Uses known vector: verifier "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
 * โ’ challenge "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM" (RFC 7636 Appendix B)
 */
function testComputeCodeChallenge() {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expected = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  const actual = computeCodeChallenge(verifier);
  assertEquals(expected, actual, 'RFC 7636 Appendix B test vector');

  // Deterministic โ€” same input, same output
  assertEquals(actual, computeCodeChallenge(verifier), 'deterministic');

  // Different input โ’ different output
  const other = computeCodeChallenge('different-verifier-string-1234567890');
  assertNotEquals(actual, other, 'different verifiers โ’ different challenges');

  // Output is base64url (no +, /, =)
  assertTrue(actual.indexOf('+') === -1, 'no + in challenge');
  assertTrue(actual.indexOf('/') === -1, 'no / in challenge');
  assertTrue(actual.indexOf('=') === -1, 'no padding in challenge');
}
