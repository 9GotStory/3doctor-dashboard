import assert from 'node:assert/strict';
import test from 'node:test';
import { createGasRuntime } from './harness.mjs';

test('Seam A: runAllTests() passes 100% offline with all 27 registered pure tests', () => {
  const { ctx, violations } = createGasRuntime();
  const result = ctx.runAllTests();

  assert.equal(result.failed, 0);
  assert.equal(result.passed, 27);
  assert.equal(result.total, 27);
  assert.deepEqual(Array.from(result.failures), []);
  assert.deepEqual(violations, [], 'zero Seam D violations during runAllTests');
});

test('Seam A: coverageReport() reports 100% pure function test coverage', () => {
  const { ctx, logs, violations } = createGasRuntime();
  ctx.coverageReport();

  const joined = logs.log.map((args) => args.join(' ')).join('\n');
  assert.match(joined, /Pure functions:\s+27/);
  assert.match(joined, /Pure tests:\s+27/);
  assert.match(joined, /Coverage ratio:\s+100%/);
  assert.doesNotMatch(joined, /✗/, 'no uncovered pure function should appear');
  assert.deepEqual(violations, []);
});

test('Seam A: hashScope() and parseBool() behave deterministically offline', () => {
  const { ctx, violations } = createGasRuntime();

  assert.equal(ctx.hashScope([]), 'all');
  assert.equal(ctx.hashScope(null), 'all');
  const h1 = ctx.hashScope(['ตำบล-ข', 'ตำบล-ก']);
  const h2 = ctx.hashScope(['ตำบล-ก', 'ตำบล-ข']);
  assert.equal(h1, h2, 'hashScope must be order-independent');
  assert.match(h1, /^[0-9a-f]{8}$/, 'hashScope returns 8-char lowercase hex');

  assert.equal(ctx.parseBool(true, false), true);
  assert.equal(ctx.parseBool('TRUE', false), true);
  assert.equal(ctx.parseBool('false', true), false);
  assert.equal(ctx.parseBool('0', true), false);
  assert.equal(ctx.parseBool('', true), true);
  assert.equal(ctx.parseBool(undefined, false), false);
  assert.deepEqual(violations, []);
});

test('Seam A: resolveModules(moduleKey, budgetYear) partitions sheets, META keys, and payloads cleanly', () => {
  const { ctx, violations } = createGasRuntime();

  const legacy = ctx.resolveModules('ALL', '2569');
  assert.equal(legacy.length, 4);
  assert.deepEqual(
    Array.from(legacy, (m) => [m.key, m.metaKey, m.sheet, m.budgetYear]),
    [
      ['NCDS', 'NCDS', 'NCDS_DATA', '2569'],
      ['CARB', 'CARB', 'CARB_DATA', '2569'],
      ['ELDERLY_WAIT', 'ELDERLY_WAIT', 'ELDERLY_WAIT', '2569'],
      ['ELDERLY_OK', 'ELDERLY_OK', 'ELDERLY_OK', '2569'],
    ],
  );
  assert.match(legacy[0].payload, /report_budget=2569/);
  assert.match(legacy[1].payload, /report_budget=2569/);
  assert.match(legacy[2].payload, /bgYear=2569/);
  assert.match(legacy[3].payload, /bgYear=2569/);

  const fy2570 = ctx.resolveModules('ALL', '2570');
  assert.deepEqual(
    Array.from(fy2570, (m) => [m.key, m.metaKey, m.sheet, m.budgetYear]),
    [
      ['NCDS', 'NCDS_2570', 'NCDS_DATA_2570', '2570'],
      ['CARB', 'CARB_2570', 'CARB_DATA_2570', '2570'],
      ['ELDERLY_WAIT', 'ELDERLY_WAIT_2570', 'ELDERLY_WAIT_2570', '2570'],
      ['ELDERLY_OK', 'ELDERLY_OK_2570', 'ELDERLY_OK_2570', '2570'],
    ],
  );
  assert.match(fy2570[0].payload, /report_budget=2570/);
  assert.match(fy2570[1].payload, /report_budget=2570/);
  assert.match(fy2570[2].payload, /bgYear=2570/);
  assert.match(fy2570[3].payload, /bgYear=2570/);

  // Fail-closed on invalid budgetYear
  assert.throws(() => ctx.resolveModules('NCDS', 'USERS'), /Invalid budgetYear/);
  // Invalid moduleKey still returns null
  assert.equal(ctx.resolveModules('INVALID', '2570'), null);
  assert.deepEqual(violations, []);
});

test('Seam A/C: getBudgetYearsInfo() & resolveDefaultBudgetYear() discover legacy, multi-year, and META years', () => {
  const oct1Ict = new Date('2026-09-30T17:00:00.000Z'); // 2026-10-01 00:00:00 ICT -> FY 2570

  // Case 1: Legacy 2569 data only on Oct 1 (FY 2570 not yet synced) -> default stays 2569
  const rtLegacy = createGasRuntime({
    sheets: {
      NCDS_DATA: [['ลำดับ', 'ตำบล'], ['1', 'ตำบลทดสอบ-ก']],
      META: [['NCDS_updatedAt', '30/09/2026 12:00']],
    },
  });
  const infoLegacy = rtLegacy.ctx.getBudgetYearsInfo(oct1Ict);
  assert.equal(infoLegacy.currentBudgetYear, '2570');
  assert.equal(infoLegacy.defaultBudgetYear, '2569');
  assert.deepEqual(Array.from(infoLegacy.syncedYears), ['2569']);
  assert.deepEqual(Array.from(infoLegacy.availableYears), ['2570', '2569']);
  assert.equal(rtLegacy.ctx.resolveDefaultBudgetYear(oct1Ict), '2569');
  assert.deepEqual(rtLegacy.violations, []);

  // Case 2: Multi-year data (2568, 2569 legacy, 2570 synced) -> retains all years, defaults to 2570
  const rtMulti = createGasRuntime({
    sheets: {
      NCDS_DATA: [['ลำดับ', 'ตำบล'], ['1', 'ตำบลทดสอบ-ก']],
      NCDS_DATA_2570: [['ลำดับ', 'ตำบล'], ['1', 'ตำบลทดสอบ-ก']],
      CARB_DATA_2568: [['ลำดับ', 'ตำบล'], ['1', 'ตำบลทดสอบ-ก']],
      META: [
        ['NCDS_updatedAt', '30/09/2026 12:00'],
        ['NCDS_2570_updatedAt', '01/10/2026 06:00'],
        ['ELDERLY_WAIT_2571_lastStatus', '⚠️ ดึงไม่สำเร็จ'],
      ],
    },
  });
  const infoMulti = rtMulti.ctx.getBudgetYearsInfo(oct1Ict);
  assert.equal(infoMulti.currentBudgetYear, '2570');
  assert.equal(infoMulti.defaultBudgetYear, '2570');
  assert.deepEqual(Array.from(infoMulti.syncedYears), ['2570', '2569', '2568']);
  assert.deepEqual(Array.from(infoMulti.availableYears), ['2571', '2570', '2569', '2568']);
  assert.deepEqual(rtMulti.violations, []);

  // Case 3: Empty workbook -> falls back to currentBudgetYear
  const rtEmpty = createGasRuntime({ sheets: {} });
  const infoEmpty = rtEmpty.ctx.getBudgetYearsInfo(oct1Ict);
  assert.equal(infoEmpty.currentBudgetYear, '2570');
  assert.equal(infoEmpty.defaultBudgetYear, '2570');
  assert.deepEqual(Array.from(infoEmpty.syncedYears), []);
  assert.deepEqual(Array.from(infoEmpty.availableYears), ['2570']);
  assert.deepEqual(rtEmpty.violations, []);
});

test('CI4 Auth + CSRF refresh/rotation pipeline: doLogin(), refreshCsrfToken(), fetchExcel() with synthetic HTTP fakes', () => {
  const { ctx } = createGasRuntime();
  const requests = [];
  const emittedLogs = [];

  function makeFakeResponse(code, body, headers = {}) {
    return {
      getResponseCode: () => code,
      getContentText: () => body,
      getAllHeaders: () => headers,
      getHeaders: () => headers,
      getBlob: () => ({ getBytes: () => [80, 75, 3, 4] }),
    };
  }

  const LOGIN_PAGE = 'https://3doctor.hss.moph.go.th/main/login';
  const LOGIN_URL = 'https://3doctor.hss.moph.go.th/main/checkLogin';
  const CSRF_REFRESH_URL = 'https://3doctor.hss.moph.go.th/main/csrf/refresh';
  const NCDS_EXPORT_URL = 'https://3doctor.hss.moph.go.th/main/export-osm-ncds';

  ctx.Utilities.sleep = () => {};
  ctx.UrlFetchApp = {
    fetch(url, opts) {
      requests.push({ url, opts });
      if (url === LOGIN_PAGE) {
        return makeFakeResponse(
          200,
          '<form><input type="hidden" name="csrf_token" value="synth-login-tok-1"></form>',
          {
            'Set-Cookie': [
              '3doctor_ci4_session=synth-sess-init; Path=/; HttpOnly',
              'csrf_cookie_name=synth-csrf-init; Path=/',
            ],
          },
        );
      }
      if (url === LOGIN_URL) {
        return makeFakeResponse(302, '', {
          'Set-Cookie': [
            '3doctor_ci4_session=synth-sess-authed; Path=/; HttpOnly',
            'csrf_cookie_name=synth-csrf-authed; Path=/',
          ],
        });
      }
      if (url === CSRF_REFRESH_URL) {
        return makeFakeResponse(200, JSON.stringify({ csrf_hash: 'synth-csrf-refreshed' }), {
          'Set-Cookie': ['csrf_cookie_name=synth-csrf-refreshed; Path=/'],
        });
      }
      if (url === NCDS_EXPORT_URL) {
        return makeFakeResponse(200, JSON.stringify({ fileName: 'ncds.xlsx', filePath: 'tmp/ncds.xlsx' }), {
          'Set-Cookie': ['csrf_cookie_name=synth-csrf-rotated-post; Path=/'],
        });
      }
      if (url.includes('/main/generate_excel')) {
        return makeFakeResponse(200, 'binary', {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Set-Cookie': ['3doctor_ci4_session=synth-sess-rotated-get; Path=/'],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  };

  // 1. Login succeeds with CI4 session cookie and hybrid CSRF (HTML csrf_token + cookie csrf_test_name)
  const session = ctx.doLogin('0000000000000', 'synthetic-pass', (m) => emittedLogs.push(m));
  assert.ok(session, 'doLogin should succeed');
  assert.equal(session.ciSession, 'synth-sess-authed');
  assert.equal(session.csrfCookie, 'synth-csrf-authed');
  assert.match(requests[1].opts.payload, /csrf_token=synth-login-tok-1/);
  assert.match(requests[1].opts.payload, /csrf_test_name=synth-csrf-init/);

  // 2. fetchExcel refreshes CSRF, injects csrf_test_name, and rotates Set-Cookie across refresh -> POST -> GET
  const blob = ctx.fetchExcel(
    session,
    NCDS_EXPORT_URL,
    'report_pv=54&report_budget=2570',
    'rp-export-osm-ncds',
    (m) => emittedLogs.push(m),
  );
  assert.ok(blob, 'fetchExcel should return Excel blob');
  assert.equal(requests[2].url, CSRF_REFRESH_URL);
  assert.equal(requests[3].url, NCDS_EXPORT_URL);
  assert.match(requests[3].opts.payload, /csrf_test_name=synth-csrf-refreshed/);
  assert.match(requests[3].opts.headers.Cookie, /csrf_cookie_name=synth-csrf-refreshed/);
  assert.match(requests[4].opts.headers.Cookie, /csrf_cookie_name=synth-csrf-rotated-post/);
  assert.equal(session.csrfCookie, 'synth-csrf-rotated-post');
  assert.equal(session.ciSession, 'synth-sess-rotated-get');

  // 3. Failure diagnostics mask PII before emitting to log callback
  const failLogs = [];
  ctx.UrlFetchApp = {
    fetch(url) {
      if (url === CSRF_REFRESH_URL) {
        return makeFakeResponse(200, JSON.stringify({ csrf_hash: 'synth-csrf-ok' }), {});
      }
      return makeFakeResponse(403, '{"error":"forbidden","pid":"1234567890123","name":"สมชาย ใจดี"}', {});
    },
  };
  const failedBlob = ctx.fetchExcel(
    session,
    NCDS_EXPORT_URL,
    'report_pv=54&report_budget=2570',
    'rp-export-osm-ncds',
    (m) => failLogs.push(m),
  );
  assert.equal(failedBlob, null);
  assert.ok(failLogs.length > 0, 'failure diagnostics emitted to log callback');
  const joinedFail = failLogs.join('\n');
  assert.equal(joinedFail.includes('1234567890123'), false, 'PID must be masked in diagnostics');
  assert.equal(joinedFail.includes('สมชาย ใจดี'), false, 'name must be masked in diagnostics');
});

test('Auto-Sync & Retry fixes: fetchAll resets RETRY_COUNT, stores RETRY_BUDGET_YEAR, always invalidates cache; retryFetch retries only failed modules', () => {
  const { ctx, properties } = createGasRuntime({
    properties: {
      LOGIN_PID: '0000000000000',
      LOGIN_PASSWORD: 'synthetic-password',
      RETRY_COUNT: '5', // Previously locked out at RETRY_MAX
    },
    sheets: {},
  });

  const fetchedModules = [];
  ctx.Utilities.sleep = () => {};
  ctx.doLogin = () => ({ ciSession: 'synth-sess', csrfCookie: 'synth-csrf', allCookies: {} });
  ctx.fetchExcel = (_session, url) => ({ getBytes: () => [1, 2, 3], url });
  ctx.parseAndStore = (_blob, sheetName) => {
    fetchedModules.push(sheetName);
    return 10;
  };
  ctx.ScriptApp = {
    getProjectTriggers: () => [],
    deleteTrigger: () => {},
    newTrigger: () => ({
      timeBased: () => ({
        after: () => ({
          create: () => ({ getUniqueId: () => 'synth-trig-1' }),
        }),
      }),
    }),
  };

  // Fresh scheduled trigger call passes a GAS trigger event object -> defaults to getCurrentBudgetYear()
  const expectedYear = ctx.getCurrentBudgetYear();
  const verBefore = ctx.getCacheVer();
  ctx.fetchAll({ year: 2026, month: 10 });

  assert.equal(fetchedModules.length, 4);
  assert.ok(fetchedModules.includes(ctx.getSheetNameForYear('NCDS_DATA', expectedYear)));
  assert.equal(properties.store.get('RETRY_COUNT'), undefined, 'RETRY_COUNT reset on fresh successful fetchAll');
  assert.notEqual(ctx.getCacheVer(), verBefore, 'invalidateElderlyCache() MUST run even on full success');

  // Now simulate partial failure on 2570 -> retryFetch retries ONLY failed module without stale args
  const rtRetry = createGasRuntime({
    properties: {
      LOGIN_PID: '0000000000000',
      LOGIN_PASSWORD: 'synthetic-password',
      RETRY_COUNT: '1',
      RETRY_BUDGET_YEAR: '2570',
    },
    sheets: {
      META: [
        ['NCDS_2570_lastStatus', '✅ สำเร็จ — 10 แถว'],
        ['CARB_2570_lastStatus', '❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรอง'],
        ['ELDERLY_WAIT_2570_lastStatus', '✅ สำเร็จ — 10 แถว'],
        ['ELDERLY_OK_2570_lastStatus', '✅ สำเร็จ — 10 แถว'],
      ],
    },
  });

  const retryCalls = [];
  rtRetry.ctx.Utilities.sleep = () => {};
  rtRetry.ctx.doLogin = () => ({ ciSession: 'synth-sess', csrfCookie: 'synth-csrf', allCookies: {} });
  const origFetchModule = rtRetry.ctx.fetchModuleWithRetry;
  rtRetry.ctx.fetchModuleWithRetry = function (...args) {
    retryCalls.push({ argCount: args.length, sheet: args[1].sheet, metaKey: args[1].metaKey });
    return origFetchModule.apply(this, args);
  };
  rtRetry.ctx.fetchExcel = () => ({ getBytes: () => [1, 2, 3] });
  rtRetry.ctx.parseAndStore = () => 5;
  rtRetry.ctx.ScriptApp = {
    getProjectTriggers: () => [],
    deleteTrigger: () => {},
  };

  rtRetry.ctx.retryFetch();
  assert.deepEqual(retryCalls, [{ argCount: 2, sheet: 'CARB_DATA_2570', metaKey: 'CARB_2570' }]);
  assert.equal(rtRetry.properties.store.get('RETRY_COUNT'), undefined, 'RETRY_COUNT cleared after recovery');
  assert.equal(rtRetry.properties.store.get('RETRY_BUDGET_YEAR'), undefined, 'RETRY_BUDGET_YEAR cleared after recovery');

  // Verify scheduleRetry at RETRY_MAX writes year-partitioned META key without clobbering legacy 2569
  const rtMax = createGasRuntime({
    properties: { RETRY_COUNT: '5', RETRY_BUDGET_YEAR: '2570' },
    sheets: {
      META: [['NCDS_lastStatus', '✅ สำเร็จ — 100 แถว']],
    },
  });
  rtMax.ctx.scheduleRetry('2570');
  assert.equal(rtMax.ctx.getMetaValue('NCDS_lastStatus'), '✅ สำเร็จ — 100 แถว', 'legacy 2569 status untouched');
  assert.match(rtMax.ctx.getMetaValue('NCDS_2570_lastStatus'), /หยุดลองใหม่แล้ว/, '2570 status updated');
});
