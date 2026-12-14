import assert from 'node:assert/strict';
import test from 'node:test';
import { createGasRuntime } from './harness.mjs';
import {
  SYNTHETIC_PROPERTIES,
  SYNTHETIC_TAMBON_A,
  SYNTHETIC_TAMBON_B,
  SYNTHETIC_USERS,
  createSyntheticSheets,
} from './fixtures.mjs';

function parseApiOutput(output) {
  assert.equal(output.getMimeType(), 'application/json');
  return JSON.parse(output.getContent());
}

function setupSeamCRuntime() {
  return createGasRuntime({
    sheets: createSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });
}

test('Seam C: Entry.gs doGet/doPost dispatch, ping, default info, and invalid inputs', () => {
  const { ctx, violations } = setupSeamCRuntime();

  // Default API info (no action)
  const info = parseApiOutput(ctx.doGet({ parameter: {} }));
  assert.equal(info.name, '3Doctor API');
  assert.ok(Array.isArray(info.endpoints));

  // Unauthenticated warmup ping
  const ping = parseApiOutput(ctx.doGet({ parameter: { action: 'ping' } }));
  assert.equal(ping.ok, true);
  assert.equal(typeof ping.ts, 'number');

  // POST with invalid JSON
  const badJson = parseApiOutput(ctx.doPost({ postData: { contents: '{broken' } }));
  assert.match(badJson.error, /invalid JSON body/);

  // POST with missing action
  const missingAction = parseApiOutput(ctx.doPost({ postData: { contents: JSON.stringify({}) } }));
  assert.equal(missingAction.error, 'missing action parameter');

  // Unknown action
  const unknown = parseApiOutput(ctx.doGet({ parameter: { action: 'nonExistentAction' } }));
  assert.match(unknown.error, /unknown action/);

  assert.deepEqual(violations, []);
});

test('Seam C: Session lifecycle (createSessionToken, getMe, requireAuth, logout) & USERS lookup', () => {
  const { ctx, violations } = setupSeamCRuntime();

  const found = ctx.lookupUserByEmail('  UNIT.ALPHA@Example.Test ');
  assert.equal(found.email, SYNTHETIC_USERS.unitAdminA.email);
  assert.equal(found.role, 'UNIT_ADMIN');
  assert.equal(found.tambon, SYNTHETIC_TAMBON_A);
  assert.equal(found.active, true);

  const inactive = ctx.lookupUserByEmail(SYNTHETIC_USERS.inactiveUser.email);
  assert.equal(inactive.active, false);

  const token = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const me = parseApiOutput(ctx.doGet({ parameter: { action: 'getMe', token } }));
  assert.deepEqual(me, {
    authorized: true,
    email: SYNTHETIC_USERS.unitAdminA.email,
    role: 'UNIT_ADMIN',
    tambon: SYNTHETIC_TAMBON_A,
  });

  // Logout invalidates session
  const logoutRes = parseApiOutput(
    ctx.doPost({ postData: { contents: JSON.stringify({ action: 'logout', token }) } }),
  );
  assert.deepEqual(logoutRes, { ok: true });

  const afterLogout = parseApiOutput(ctx.doGet({ parameter: { action: 'getMe', token } }));
  assert.deepEqual(afterLogout, { authorized: false });
  assert.deepEqual(violations, []);
});

test('Seam C: RBAC denies unauthenticated, STAFF, and UNIT_ADMIN on Sync Console endpoints', () => {
  const { ctx, spreadsheet, violations } = setupSeamCRuntime();

  const staffToken = ctx.createSessionToken(SYNTHETIC_USERS.staffB);
  const unitToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);

  // Unauthenticated denied on data + sync endpoints
  assert.equal(parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: 'invalid' } })).error, 'unauthorized');
  assert.equal(parseApiOutput(ctx.doGet({ parameter: { action: 'getCarbJson', token: '' } })).error, 'unauthorized');
  assert.equal(parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: '' } })).error, 'unauthorized');
  assert.equal(parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: '' } })).error, 'unauthorized');

  // STAFF and UNIT_ADMIN denied on SUPER_ADMIN-only endpoints
  for (const token of [staffToken, unitToken]) {
    const syncStatus = parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token } }));
    assert.equal(syncStatus.error, 'unauthorized');

    const runFetchRes = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'runFetch', token, moduleKey: 'NCDS' }) } }),
    );
    assert.equal(runFetchRes.success, false);
    assert.match(runFetchRes.logs[0].msg, /unauthorized/i);
  }

  // SUPER_ADMIN allowed on getSyncStatus and audit row is written
  const statusRes = parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: superToken } }));
  assert.equal(statusRes.NCDS.updatedAt, '01/01/2569 08:00');
  assert.equal(statusRes.ELDERLY_OK.updatedAt, '01/01/2569 08:03');

  const auditSheet = spreadsheet.getSheetByName('AUDIT_LOG');
  assert.ok(auditSheet, 'AUDIT_LOG sheet should be created');
  assert.equal(auditSheet.getLastRow(), 2);
  const auditRow = auditSheet.getRange(2, 1, 1, 5).getValues()[0];
  assert.equal(auditRow[1], SYNTHETIC_USERS.superAdmin.email);
  assert.equal(auditRow[3], 'VIEW_SYNC_STATUS');

  assert.deepEqual(violations, []);
});

test('Seam C: Tambon scoping + PDPA name masking for non-SUPER_ADMIN vs unmasked SUPER_ADMIN', () => {
  const { ctx, violations } = setupSeamCRuntime();

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitAToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const staffBToken = ctx.createSessionToken(SYNTHETIC_USERS.staffB);

  // 1. NCDs — SUPER_ADMIN sees all 3 tambons unmasked
  const ncdsSuper = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: superToken } }));
  assert.equal(ncdsSuper.total, 3);
  assert.equal(ncdsSuper.records[0]['ชื่อ-นามสกุล'], 'ผู้ทดสอบ หนึ่ง');
  assert.equal(ncdsSuper.records[0]['อสม.รับผิดชอบ'], 'อสม.ทดสอบ หนึ่ง');

  // 2. NCDs — UNIT_ADMIN (Tambon A) sees ONLY Tambon A with PDPA masking
  const ncdsUnitA = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: unitAToken } }));
  assert.equal(ncdsUnitA.total, 1);
  assert.equal(ncdsUnitA.records[0]['ตำบล'], SYNTHETIC_TAMBON_A);
  assert.notEqual(ncdsUnitA.records[0]['ชื่อ-นามสกุล'], 'ผู้ทดสอบ หนึ่ง');
  assert.match(ncdsUnitA.records[0]['ชื่อ-นามสกุล'], /\*/);
  assert.notEqual(ncdsUnitA.records[0]['อสม.รับผิดชอบ'], 'อสม.ทดสอบ หนึ่ง');
  assert.equal(JSON.stringify(ncdsUnitA).includes('ผู้ทดสอบ หนึ่ง'), false, 'raw name must not leak in transit');
  assert.equal(JSON.stringify(ncdsUnitA).includes(SYNTHETIC_TAMBON_B), false, 'other tambon must not leak');

  // 3. CARB — STAFF (Tambon B) sees ONLY Tambon B with PDPA masking
  const carbStaffB = parseApiOutput(ctx.doGet({ parameter: { action: 'getCarbJson', token: staffBToken } }));
  assert.equal(carbStaffB.total, 1);
  assert.equal(carbStaffB.records[0]['ตำบล'], SYNTHETIC_TAMBON_B);
  assert.match(carbStaffB.records[0]['ชื่อ-นามสกุล'], /\*/);
  assert.equal(JSON.stringify(carbStaffB).includes('ผู้ทดสอบ ห้า'), false);

  // 4. getTambons — scoped strictly to visible tambon(s)
  const tambonsUnitA = parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: unitAToken } }));
  assert.deepEqual(tambonsUnitA.tambons, [SYNTHETIC_TAMBON_A]);

  // 5. getElderlyJson — SUPER_ADMIN vs UNIT_ADMIN (Tambon A)
  const elderlySuper = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken } }));
  assert.equal(elderlySuper.wait.total, 2);
  assert.equal(elderlySuper.screened.total, 3);
  assert.equal(elderlySuper.wait.records[0]['ชื่อ-นามสกุล'], 'ผู้สูงอายุ รอหนึ่ง');

  const elderlyUnitA = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: unitAToken } }));
  assert.equal(elderlyUnitA.wait.total, 1);
  assert.equal(elderlyUnitA.screened.total, 2);
  assert.deepEqual(elderlyUnitA.allTambons, [SYNTHETIC_TAMBON_A]);
  assert.equal(JSON.stringify(elderlyUnitA).includes('ผู้สูงอายุ รอหนึ่ง'), false, 'wait record name must be masked');
  assert.equal(JSON.stringify(elderlyUnitA).includes(SYNTHETIC_TAMBON_B), false);

  // 6. getElderlyScreened — SUPER_ADMIN unmasked vs STAFF (Tambon B) masked & scoped
  const screenedSuper = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getElderlyScreened', token: superToken, page: '1' } }),
  );
  assert.equal(screenedSuper.total, 3);
  assert.equal(screenedSuper.records[2].name, 'ผู้สูงอายุ คัดสาม');
  assert.equal(screenedSuper.records[2].screener, 'เจ้าหน้าที่ ทดสอบข');

  const screenedStaffB = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getElderlyScreened', token: staffBToken, page: '1' } }),
  );
  assert.equal(screenedStaffB.total, 1);
  assert.equal(screenedStaffB.records[0].tambon, SYNTHETIC_TAMBON_B);
  assert.notEqual(screenedStaffB.records[0].name, 'ผู้สูงอายุ คัดสาม');
  assert.notEqual(screenedStaffB.records[0].screener, 'เจ้าหน้าที่ ทดสอบข');
  assert.match(screenedStaffB.records[0].name, /\*/);
  assert.match(screenedStaffB.records[0].screener, /\*/);

  assert.deepEqual(violations, []);
});

test('Seam C: Fail-closed __NO_TAMBON__ sentinel prevents data leak for unscoped non-admin user', () => {
  const { ctx, violations } = setupSeamCRuntime();

  assert.deepEqual(Array.from(ctx.computeUserScope(SYNTHETIC_USERS.noTambonStaff)), ['__NO_TAMBON__']);
  const token = ctx.createSessionToken(SYNTHETIC_USERS.noTambonStaff);

  const ncds = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token } }));
  assert.equal(ncds.total, 0);
  assert.deepEqual(ncds.records, []);

  const tambons = parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token } }));
  assert.deepEqual(tambons.tambons, []);

  const elderly = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token } }));
  assert.equal(elderly.wait.total, 0);
  assert.equal(elderly.screened.total, 0);

  const screened = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyScreened', token, page: '1' } }));
  assert.equal(screened.total, 0);
  assert.deepEqual(screened.records, []);

  assert.deepEqual(violations, []);
});

test('Seam C: Role-isolated cache keys prevent SUPER_ADMIN unmasked cache from leaking to non-admin', () => {
  const { ctx, cache, violations } = setupSeamCRuntime();

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitToken = ctx.createSessionToken(SYNTHETIC_USERS.multiTambonUnit);

  // Prime cache as SUPER_ADMIN first
  const superElderly = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken } }));
  assert.equal(superElderly.wait.records[0]['ชื่อ-นามสกุล'], 'ผู้สูงอายุ รอหนึ่ง');

  // Subsequent UNIT_ADMIN call must use separate role-scoped cache key and return masked data
  const unitElderly = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: unitToken } }));
  assert.equal(JSON.stringify(unitElderly).includes('ผู้สูงอายุ รอหนึ่ง'), false);

  const elderlyKeys = Array.from(cache.store.keys()).filter((k) => k.startsWith('elderlyJson_'));
  assert.equal(elderlyKeys.length, 2, 'SUPER_ADMIN and UNIT_ADMIN must occupy distinct cache keys');
  assert.ok(elderlyKeys.some((k) => k.includes('_SUPER_ADMIN_')));
  assert.ok(elderlyKeys.some((k) => k.includes('_UNIT_ADMIN_')));

  assert.deepEqual(violations, []);
});
