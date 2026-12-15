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

function createMultiYearSyntheticSheets() {
  const base = createSyntheticSheets();
  base.META = [
    ...base.META,
    ['NCDS_2570_updatedAt', '02/10/2569 09:00'],
    ['NCDS_2570_lastStatus', '✅ สำเร็จ — 2 แถว'],
    ['NCDS_2570_lastRun', '02/10/2569 09:00:05'],
    ['CARB_2570_updatedAt', '02/10/2569 09:01'],
    ['CARB_2570_lastStatus', '✅ สำเร็จ — 2 แถว'],
    ['CARB_2570_lastRun', '02/10/2569 09:01:05'],
    ['ELDERLY_WAIT_2570_updatedAt', '02/10/2569 09:02'],
    ['ELDERLY_WAIT_2570_lastStatus', '✅ สำเร็จ — 2 แถว'],
    ['ELDERLY_WAIT_2570_lastRun', '02/10/2569 09:02:05'],
    ['ELDERLY_OK_2570_updatedAt', '02/10/2569 09:03'],
    ['ELDERLY_OK_2570_lastStatus', '✅ สำเร็จ — 2 แถว'],
    ['ELDERLY_OK_2570_lastRun', '02/10/2569 09:03:05'],
  ];
  base.NCDS_DATA_2570 = [
    ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ', 'ผลการคัดกรอง'],
    ['1', 'ผู้ทดสอบ ปีเจ็ดศูนย์ก', SYNTHETIC_TAMBON_A, 'อสม.เจ็ดศูนย์ ก', 'ปกติ'],
    ['2', 'ผู้ทดสอบ ปีเจ็ดศูนย์ข', SYNTHETIC_TAMBON_B, 'อสม.เจ็ดศูนย์ ข', 'เสี่ยง'],
  ];
  base.CARB_DATA_2570 = [
    ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ', 'นับคาร์บ'],
    ['1', 'ผู้ทดสอบ คาร์บเจ็ดศูนย์ก', SYNTHETIC_TAMBON_A, 'อสม.เจ็ดศูนย์ ก', 'ผ่าน'],
    ['2', 'ผู้ทดสอบ คาร์บเจ็ดศูนย์ข', SYNTHETIC_TAMBON_B, 'อสม.เจ็ดศูนย์ ข', 'รอติดตาม'],
  ];
  base.ELDERLY_WAIT_2570 = [
    ['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'หมู่ที่'],
    ['1', 'นาย', 'ผู้สูงอายุ รอเจ็ดศูนย์ก', SYNTHETIC_TAMBON_A, '1'],
    ['2', 'นาง', 'ผู้สูงอายุ รอเจ็ดศูนย์ข', SYNTHETIC_TAMBON_B, '2'],
  ];
  base.ELDERLY_OK_2570 = [
    [
      'ลำดับ',
      'คำนำหน้า',
      'ชื่อ-นามสกุล',
      'วัน/เดือน/ปี(เกิด)',
      'ตำบล',
      'ผลการคัดกรอง_ด้านที่ 1',
      'ด้านที่ 2',
      'ด้านที่ 9',
      'สรุปผล',
      'ผู้คัดกรอง',
    ],
    ['1', 'นาย', 'ผู้สูงอายุ คัดเจ็ดศูนย์ก', '1951-03-15', SYNTHETIC_TAMBON_A, 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'เจ้าหน้าที่ เจ็ดศูนย์ก'],
    ['2', 'นาง', 'ผู้สูงอายุ คัดเจ็ดศูนย์ข', '1949-07-22', SYNTHETIC_TAMBON_B, 'เสี่ยง', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'เจ้าหน้าที่ เจ็ดศูนย์ข'],
  ];
  return base;
}

test('Seam C: getBudgetYears requires STAFF, returns fiscal year metadata, and caches under budgetYears_v<CACHE_VER>', () => {
  const { ctx, cache, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });

  // Unauthenticated denied
  const unauth = parseApiOutput(ctx.doGet({ parameter: { action: 'getBudgetYears', token: '' } }));
  assert.equal(unauth.error, 'unauthorized');

  // Default API info advertises getBudgetYears
  const info = parseApiOutput(ctx.doGet({ parameter: {} }));
  assert.ok(info.endpoints.includes('getBudgetYears'), 'API info should advertise getBudgetYears');

  // STAFF allowed & cached under budgetYears_v<CACHE_VER>
  const staffToken = ctx.createSessionToken(SYNTHETIC_USERS.staffB);
  const res = parseApiOutput(ctx.doGet({ parameter: { action: 'getBudgetYears', token: staffToken } }));
  assert.equal(typeof res.currentBudgetYear, 'string');
  assert.match(res.currentBudgetYear, /^\d{4}$/);
  assert.equal(typeof res.defaultBudgetYear, 'string');
  assert.ok(Array.isArray(res.availableYears));
  assert.ok(Array.isArray(res.syncedYears));
  assert.ok(res.syncedYears.includes('2570'));
  assert.ok(res.syncedYears.includes('2569'));
  assert.equal(res.syncedYears[0], '2570', 'syncedYears sorted newest first');

  const expectedKey = `budgetYears_v${ctx.getCacheVer()}`;
  assert.ok(cache.store.has(expectedKey), `expected cache key ${expectedKey}`);

  // Subsequent call hits cache directly
  const cachedRes = parseApiOutput(ctx.doGet({ parameter: { action: 'getBudgetYears', token: staffToken } }));
  assert.deepEqual(cachedRes, res);
  assert.ok(cache.operations.some((op) => op.op === 'get' && op.key === expectedKey));

  // Bumping cache version via invalidateElderlyCache orphans old key and writes new versioned key
  ctx.invalidateElderlyCache();
  const nextKey = `budgetYears_v${ctx.getCacheVer()}`;
  assert.notEqual(nextKey, expectedKey);
  const resAfterBump = parseApiOutput(ctx.doGet({ parameter: { action: 'getBudgetYears', token: staffToken } }));
  assert.deepEqual(resAfterBump.syncedYears, res.syncedYears);
  assert.ok(cache.store.has(nextKey), `expected new cache key ${nextKey}`);

  assert.deepEqual(violations, []);
});

test('Seam C: Multi-year read isolation (2569 vs 2570), Tambon scoping & PDPA name masking on 2570', () => {
  const { ctx, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitAToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const staffBToken = ctx.createSessionToken(SYNTHETIC_USERS.staffB);
  const noTambonToken = ctx.createSessionToken(SYNTHETIC_USERS.noTambonStaff);

  // 1. NCDs: omitted budgetYear resolves resolveDefaultBudgetYear(); 2569 vs 2570 completely isolated
  const defaultYear = ctx.resolveDefaultBudgetYear();
  const ncdsDefault = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: superToken } }));
  assert.equal(ncdsDefault.budgetYear, defaultYear);

  const ncds2569 = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: superToken, budgetYear: '2569' } }));
  assert.equal(ncds2569.total, 3);
  assert.equal(ncds2569.updatedAt, '01/01/2569 08:00');
  assert.equal(ncds2569.records[0]['ชื่อ-นามสกุล'], 'ผู้ทดสอบ หนึ่ง');

  const ncds2570Super = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: superToken, budgetYear: '2570' } }));
  assert.equal(ncds2570Super.total, 2);
  assert.equal(ncds2570Super.updatedAt, '02/10/2569 09:00');
  assert.equal(ncds2570Super.records[0]['ชื่อ-นามสกุล'], 'ผู้ทดสอบ ปีเจ็ดศูนย์ก');

  // UNIT_ADMIN on 2570: Tambon A only + PDPA name masking
  const ncds2570UnitA = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: unitAToken, budgetYear: '2570' } }));
  assert.equal(ncds2570UnitA.total, 1);
  assert.equal(ncds2570UnitA.records[0]['ตำบล'], SYNTHETIC_TAMBON_A);
  assert.match(ncds2570UnitA.records[0]['ชื่อ-นามสกุล'], /\*/);
  assert.equal(JSON.stringify(ncds2570UnitA).includes('ผู้ทดสอบ ปีเจ็ดศูนย์ก'), false, '2570 raw name must not leak');
  assert.equal(JSON.stringify(ncds2570UnitA).includes('อสม.เจ็ดศูนย์ ก'), false, '2570 raw OSM name must not leak');
  assert.equal(JSON.stringify(ncds2570UnitA).includes(SYNTHETIC_TAMBON_B), false, 'other tambon must not leak on 2570');

  // 2. CARB: STAFF (Tambon B) on 2570 scoped + masked
  const carb2570StaffB = parseApiOutput(ctx.doGet({ parameter: { action: 'getCarbJson', token: staffBToken, budgetYear: '2570' } }));
  assert.equal(carb2570StaffB.total, 1);
  assert.equal(carb2570StaffB.updatedAt, '02/10/2569 09:01');
  assert.equal(carb2570StaffB.records[0]['ตำบล'], SYNTHETIC_TAMBON_B);
  assert.match(carb2570StaffB.records[0]['ชื่อ-นามสกุล'], /\*/);
  assert.equal(JSON.stringify(carb2570StaffB).includes('ผู้ทดสอบ คาร์บเจ็ดศูนย์ข'), false);

  // 3. getElderlyJson: 2569 vs 2570 isolated, scoped + masked for UNIT_ADMIN on 2570
  const elderly2569 = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken, budgetYear: '2569' } }));
  assert.equal(elderly2569.screened.total, 3);
  assert.equal(elderly2569.screened.updatedAt, '01/01/2569 08:03');

  const elderly2570Super = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken, budgetYear: '2570' } }));
  assert.equal(elderly2570Super.wait.total, 2);
  assert.equal(elderly2570Super.screened.total, 2);
  assert.equal(elderly2570Super.screened.updatedAt, '02/10/2569 09:03');
  assert.equal(elderly2570Super.wait.records[0]['ชื่อ-นามสกุล'], 'ผู้สูงอายุ รอเจ็ดศูนย์ก');

  const elderly2570UnitA = parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: unitAToken, budgetYear: '2570' } }));
  assert.equal(elderly2570UnitA.wait.total, 1);
  assert.equal(elderly2570UnitA.screened.total, 1);
  assert.deepEqual(elderly2570UnitA.allTambons, [SYNTHETIC_TAMBON_A]);
  assert.equal(JSON.stringify(elderly2570UnitA).includes('ผู้สูงอายุ รอเจ็ดศูนย์ก'), false);
  assert.equal(JSON.stringify(elderly2570UnitA).includes(SYNTHETIC_TAMBON_B), false);

  // 4. getElderlyScreened: STAFF (Tambon B) on 2570 scoped + masked vs SUPER_ADMIN unmasked
  const screened2570Super = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getElderlyScreened', token: superToken, page: '1', budgetYear: '2570' } }),
  );
  assert.equal(screened2570Super.total, 2);
  assert.equal(screened2570Super.records[1].name, 'ผู้สูงอายุ คัดเจ็ดศูนย์ข');
  assert.equal(screened2570Super.records[1].screener, 'เจ้าหน้าที่ เจ็ดศูนย์ข');

  const screened2570StaffB = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getElderlyScreened', token: staffBToken, page: '1', budgetYear: '2570' } }),
  );
  assert.equal(screened2570StaffB.total, 1);
  assert.equal(screened2570StaffB.records[0].tambon, SYNTHETIC_TAMBON_B);
  assert.match(screened2570StaffB.records[0].name, /\*/);
  assert.match(screened2570StaffB.records[0].screener, /\*/);
  assert.equal(JSON.stringify(screened2570StaffB).includes('ผู้สูงอายุ คัดเจ็ดศูนย์ข'), false);
  assert.equal(JSON.stringify(screened2570StaffB).includes('เจ้าหน้าที่ เจ็ดศูนย์ข'), false);

  // 5. __NO_TAMBON__ sentinel remains fail-closed on 2570
  const ncdsNoTambon2570 = parseApiOutput(ctx.doGet({ parameter: { action: 'getNcdsJson', token: noTambonToken, budgetYear: '2570' } }));
  assert.equal(ncdsNoTambon2570.total, 0);
  const screenedNoTambon2570 = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getElderlyScreened', token: noTambonToken, page: '1', budgetYear: '2570' } }),
  );
  assert.equal(screenedNoTambon2570.total, 0);

  assert.deepEqual(violations, []);
});

test('Seam C: Year + role cache key separation across elderlyJson_, eScr_, and tambons_', () => {
  const { ctx, cache, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const cacheVer = ctx.getCacheVer();
  const unitScopeHash = ctx.hashScope(ctx.computeUserScope(SYNTHETIC_USERS.unitAdminA));

  // Query 2569 and 2570 for both SUPER_ADMIN and UNIT_ADMIN
  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken, budgetYear: '2569' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: superToken, budgetYear: '2570' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyJson', token: unitToken, budgetYear: '2570' } }));

  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyScreened', token: superToken, page: '1', budgetYear: '2569' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyScreened', token: superToken, page: '1', budgetYear: '2570' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getElderlyScreened', token: unitToken, page: '1', budgetYear: '2570' } }));

  parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: superToken, budgetYear: '2569' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: superToken, budgetYear: '2570' } }));
  parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: unitToken, budgetYear: '2570' } }));

  const keys = Array.from(cache.store.keys());

  // elderlyJson_ keys include CACHE_VER, budgetYear, scopeHash, and user.role
  const elderlyKeys = keys.filter((k) => k.startsWith(`elderlyJson_v${cacheVer}_`));
  assert.equal(elderlyKeys.length, 3);
  assert.ok(elderlyKeys.some((k) => k.includes('_2569_') && k.includes('_all_') && k.includes('_SUPER_ADMIN_')));
  assert.ok(elderlyKeys.some((k) => k.includes('_2570_') && k.includes('_all_') && k.includes('_SUPER_ADMIN_')));
  assert.ok(elderlyKeys.some((k) => k.includes('_2570_') && k.includes(`_${unitScopeHash}_`) && k.includes('_UNIT_ADMIN_')));

  // eScr_ keys include CACHE_VER, budgetYear, scopeHash, and user.role
  const eScrKeys = keys.filter((k) => k.startsWith(`eScr_v${cacheVer}_`));
  assert.equal(eScrKeys.length, 3);
  assert.ok(eScrKeys.some((k) => k.includes('_2569_') && k.includes('_all_') && k.includes('_SUPER_ADMIN_')));
  assert.ok(eScrKeys.some((k) => k.includes('_2570_') && k.includes('_all_') && k.includes('_SUPER_ADMIN_')));
  assert.ok(eScrKeys.some((k) => k.includes('_2570_') && k.includes(`_${unitScopeHash}_`) && k.includes('_UNIT_ADMIN_')));

  // tambons_ keys include CACHE_VER, budgetYear, scopeHash, and user.role
  const tambonKeys = keys.filter((k) => k.startsWith(`tambons_v${cacheVer}_`));
  assert.equal(tambonKeys.length, 3);
  assert.ok(tambonKeys.some((k) => k.includes('_2569_') && k.includes('_all_') && k.endsWith('_SUPER_ADMIN')));
  assert.ok(tambonKeys.some((k) => k.includes('_2570_') && k.includes('_all_') && k.endsWith('_SUPER_ADMIN')));
  assert.ok(tambonKeys.some((k) => k.includes('_2570_') && k.includes(`_${unitScopeHash}_`) && k.endsWith('_UNIT_ADMIN')));

  assert.deepEqual(violations, []);
});

test('Seam C: getTambons falls back to newest synced NCDS_DATA sheet with strict filterByTambon scoping', () => {
  // 2569 has 3 tambons (A, B, C); 2570 has 2 tambons (A, B); 2571 has NO NCDS sheet yet
  const { ctx, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitAToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const noTambonToken = ctx.createSessionToken(SYNTHETIC_USERS.noTambonStaff);

  // 2571 has no NCDS_DATA_2571 -> must fall back to newest synced NCDS sheet (NCDS_DATA_2570 -> [A, B], NOT 2569 [A, B, C])
  const superFallback = parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: superToken, budgetYear: '2571' } }));
  assert.deepEqual(superFallback.tambons, [SYNTHETIC_TAMBON_A, SYNTHETIC_TAMBON_B].sort());

  // UNIT_ADMIN fallback MUST still be strictly filtered via filterByTambon()
  const unitAFallback = parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: unitAToken, budgetYear: '2571' } }));
  assert.deepEqual(unitAFallback.tambons, [SYNTHETIC_TAMBON_A]);

  // __NO_TAMBON__ fallback MUST still return []
  const noTambonFallback = parseApiOutput(ctx.doGet({ parameter: { action: 'getTambons', token: noTambonToken, budgetYear: '2571' } }));
  assert.deepEqual(noTambonFallback.tambons, []);

  // When only legacy 2569 exists, 2570 falls back to legacy NCDS_DATA
  const legacyRt = setupSeamCRuntime();
  const legacySuperToken = legacyRt.ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const legacyUnitAToken = legacyRt.ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);
  const fallback2570Super = parseApiOutput(
    legacyRt.ctx.doGet({ parameter: { action: 'getTambons', token: legacySuperToken, budgetYear: '2570' } }),
  );
  assert.equal(fallback2570Super.tambons.length, 3);
  const fallback2570UnitA = parseApiOutput(
    legacyRt.ctx.doGet({ parameter: { action: 'getTambons', token: legacyUnitAToken, budgetYear: '2570' } }),
  );
  assert.deepEqual(fallback2570UnitA.tambons, [SYNTHETIC_TAMBON_A]);

  assert.deepEqual(violations, []);
  assert.deepEqual(legacyRt.violations, []);
});

test('Seam C: getSyncStatus per year & runFetch multi-year audit, log callback wiring, and META partitioning', () => {
  const { ctx, spreadsheet, properties, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: {
      ...SYNTHETIC_PROPERTIES,
      LOGIN_PID: 'synthetic-pid',
      LOGIN_PASSWORD: 'synthetic-password',
    },
  });

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const unitToken = ctx.createSessionToken(SYNTHETIC_USERS.unitAdminA);

  // Non-SUPER_ADMIN still denied with budgetYear param
  assert.equal(
    parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: unitToken, budgetYear: '2570' } })).error,
    'unauthorized',
  );

  // SUPER_ADMIN gets year-specific status + fiscal year metadata
  const status2569 = parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: superToken, budgetYear: '2569' } }));
  assert.equal(status2569.budgetYear, '2569');
  assert.equal(status2569.NCDS.updatedAt, '01/01/2569 08:00');
  assert.equal(status2569.ELDERLY_OK.updatedAt, '01/01/2569 08:03');
  assert.equal(typeof status2569.currentBudgetYear, 'string');
  assert.ok(Array.isArray(status2569.availableYears));
  assert.ok(Array.isArray(status2569.syncedYears));

  const status2570 = parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: superToken, budgetYear: '2570' } }));
  assert.equal(status2570.budgetYear, '2570');
  assert.equal(status2570.NCDS.updatedAt, '02/10/2569 09:00');
  assert.equal(status2570.ELDERLY_OK.updatedAt, '02/10/2569 09:03');

  // Unsynced year returns '-' placeholders without clobbering other years
  const status2571 = parseApiOutput(ctx.doGet({ parameter: { action: 'getSyncStatus', token: superToken, budgetYear: '2571' } }));
  assert.equal(status2571.budgetYear, '2571');
  assert.equal(status2571.NCDS.updatedAt, '-');

  // Stub doLogin / fetchExcel / parseAndStore inside VM to verify runFetch wiring offline (zero Seam D calls)
  let loginLogFnReceived = false;
  let fetchLogFnReceived = false;
  let fetchedPayload = '';
  let storedSheet = '';
  ctx.doLogin = (_pid, _pw, logFn) => {
    loginLogFnReceived = typeof logFn === 'function';
    if (logFn) logFn('🔍 synthetic login diagnostic');
    return { ciSession: 'syn-sess', csrfCookie: 'syn-csrf', allCookies: { '3doctor_ci4_session': 'syn-sess' } };
  };
  ctx.fetchExcel = (_session, _url, payload, _referer, logFn) => {
    fetchLogFnReceived = typeof logFn === 'function';
    fetchedPayload = payload;
    if (logFn) logFn('🔍 synthetic fetch diagnostic');
    return { getBytes: () => [1, 2, 3, 4] };
  };
  ctx.parseAndStore = (_blob, sheetName) => {
    storedSheet = sheetName;
    return 42;
  };

  const verBefore = ctx.getCacheVer();
  const runRes = parseApiOutput(
    ctx.doPost({
      postData: { contents: JSON.stringify({ action: 'runFetch', token: superToken, moduleKey: 'NCDS', budgetYear: '2571' }) },
    }),
  );
  assert.equal(runRes.success, true);
  assert.equal(loginLogFnReceived, true, 'runFetch must pass UI log callback to doLogin');
  assert.equal(fetchLogFnReceived, true, 'runFetchModule must pass UI log callback to fetchExcel');
  assert.match(fetchedPayload, /report_budget=2571/);
  assert.equal(storedSheet, 'NCDS_DATA_2571');
  assert.ok(runRes.logs.some((l) => l.msg.includes('synthetic login diagnostic')));
  assert.ok(runRes.logs.some((l) => l.msg.includes('synthetic fetch diagnostic')));
  assert.notEqual(ctx.getCacheVer(), verBefore, 'runFetch must bump CACHE_VER');

  // META must be updated under NCDS_2571_* without overwriting legacy 2569 NCDS_*
  assert.match(ctx.getMetaValue('NCDS_2571_lastStatus'), /42 แถว/);
  assert.equal(ctx.getMetaValue('NCDS_updatedAt'), '01/01/2569 08:00', 'legacy 2569 META must remain untouched');

  // AUDIT_LOG must record `moduleKey + ' [' + year + ']'`
  const auditSheet = spreadsheet.getSheetByName('AUDIT_LOG');
  const auditRows = auditSheet.getDataRange().getValues();
  const runFetchAudit = auditRows.find((r) => r[3] === 'RUN_FETCH');
  assert.ok(runFetchAudit, 'RUN_FETCH audit row should exist');
  assert.equal(runFetchAudit[4], 'NCDS [2571]');

  // runFetch with omitted budgetYear defaults to getCurrentBudgetYear()
  const expectedCurrentYear = ctx.getCurrentBudgetYear();
  const runDefaultRes = parseApiOutput(
    ctx.doPost({
      postData: { contents: JSON.stringify({ action: 'runFetch', token: superToken, moduleKey: 'NCDS' }) },
    }),
  );
  assert.equal(runDefaultRes.success, true);
  assert.match(fetchedPayload, new RegExp(`report_budget=${expectedCurrentYear}`));
  assert.equal(storedSheet, ctx.getSheetNameForYear('NCDS_DATA', expectedCurrentYear));
  const auditRowsAfter = spreadsheet.getSheetByName('AUDIT_LOG').getDataRange().getValues();
  const lastAudit = auditRowsAfter[auditRowsAfter.length - 1];
  assert.equal(lastAudit[3], 'RUN_FETCH');
  assert.equal(lastAudit[4], `NCDS [${expectedCurrentYear}]`);

  assert.ok(properties.store.size > 0);
  assert.deepEqual(violations, []);
});

test('Seam C: Fail-closed rejection of malformed or out-of-range budgetYear across all endpoints', () => {
  const { ctx, violations } = createGasRuntime({
    sheets: createMultiYearSyntheticSheets(),
    properties: SYNTHETIC_PROPERTIES,
  });

  const superToken = ctx.createSessionToken(SYNTHETIC_USERS.superAdmin);
  const badYears = ['USERS', '2564', '2651', '../META', '2570;DROP', 'abc', 0, false];

  for (const bad of badYears) {
    const ncds = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'getNcdsJson', token: superToken, budgetYear: bad }) } }),
    );
    assert.ok(ncds.error, `getNcdsJson must reject budgetYear=${String(bad)}`);
    assert.equal(ncds.records, undefined);

    const carb = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'getCarbJson', token: superToken, budgetYear: bad }) } }),
    );
    assert.ok(carb.error, `getCarbJson must reject budgetYear=${String(bad)}`);
    assert.equal(carb.records, undefined);

    const tambons = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'getTambons', token: superToken, budgetYear: bad }) } }),
    );
    assert.ok(tambons.error, `getTambons must reject budgetYear=${String(bad)}`);
    assert.deepEqual(tambons.tambons, []);

    const elderly = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'getElderlyJson', token: superToken, budgetYear: bad }) } }),
    );
    assert.ok(elderly.error, `getElderlyJson must reject budgetYear=${String(bad)}`);
    assert.equal(elderly.wait, undefined);

    const screened = parseApiOutput(
      ctx.doPost({
        postData: { contents: JSON.stringify({ action: 'getElderlyScreened', token: superToken, page: 1, budgetYear: bad }) },
      }),
    );
    assert.ok(screened.error, `getElderlyScreened must reject budgetYear=${String(bad)}`);
    assert.deepEqual(screened.records, []);

    const syncStatus = parseApiOutput(
      ctx.doPost({ postData: { contents: JSON.stringify({ action: 'getSyncStatus', token: superToken, budgetYear: bad }) } }),
    );
    assert.ok(syncStatus.error, `getSyncStatus must reject budgetYear=${String(bad)}`);
    assert.equal(syncStatus.NCDS, undefined);

    const runFetchRes = parseApiOutput(
      ctx.doPost({
        postData: { contents: JSON.stringify({ action: 'runFetch', token: superToken, moduleKey: 'NCDS', budgetYear: bad }) },
      }),
    );
    assert.equal(runFetchRes.success, false, `runFetch must reject budgetYear=${String(bad)}`);
  }

  // Also test GET query param injection (e.g. ?action=getNcdsJson&budgetYear=USERS)
  const getInjection = parseApiOutput(
    ctx.doGet({ parameter: { action: 'getNcdsJson', token: superToken, budgetYear: 'USERS' } }),
  );
  assert.ok(getInjection.error);
  assert.equal(getInjection.records, undefined);

  assert.deepEqual(violations, []);
});
