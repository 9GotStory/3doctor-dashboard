import assert from 'node:assert/strict';
import test from 'node:test';
import { createGasRuntime } from './harness.mjs';

test('Seam D: UrlFetchApp, DriveApp, and ScriptApp fail-fast stubs throw immediately when touched', () => {
  const { ctx, violations } = createGasRuntime();

  assert.throws(() => ctx.UrlFetchApp.fetch('https://offline.invalid'), /SEAM_D_VIOLATION: UrlFetchApp\.fetch/);
  assert.throws(() => ctx.DriveApp.getFileById('fake-id'), /SEAM_D_VIOLATION: DriveApp\.getFileById/);
  assert.throws(() => ctx.ScriptApp.getOAuthToken(), /SEAM_D_VIOLATION: ScriptApp\.getOAuthToken/);

  assert.equal(violations.length, 3);
});

test('Seam D: Live GAS functions invoking UrlFetchApp/ScriptApp are trapped offline', () => {
  const { ctx, violations } = createGasRuntime();

  // doLogin catches UrlFetchApp.fetch and returns null, while recording Seam D violation
  const loginResult = ctx.doLogin('0000000000000', 'synthetic-password');
  assert.equal(loginResult, null);
  assert.ok(
    violations.some((v) => v.includes('UrlFetchApp.fetch')),
    'doLogin must trigger fail-fast UrlFetchApp violation',
  );

  // scheduleRetry calls ScriptApp.newTrigger directly and throws SEAM_D_VIOLATION
  assert.throws(() => ctx.scheduleRetry(), /SEAM_D_VIOLATION: ScriptApp\.newTrigger/);

  // parseAndStore calls ScriptApp.getOAuthToken immediately and throws SEAM_D_VIOLATION
  assert.throws(() => ctx.parseAndStore({ getBytes: () => [] }, 'NCDS_DATA', 1), /SEAM_D_VIOLATION: ScriptApp\.getOAuthToken/);
});
