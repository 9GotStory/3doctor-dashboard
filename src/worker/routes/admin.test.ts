import { env } from 'cloudflare:workers';
import {
  adminAreasResponseSchema,
  adminAuditLogsResponseSchema,
  adminOverviewResponseSchema,
  adminUnitsResponseSchema,
  adminUsersResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../middleware/auth';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-12-23T10:00:00+07:00');
const RUNNER_TOKEN = 'synthetic-admin-route-runner-token';

function authHeaders(rawToken: string, withCsrf = false): Record<string, string> {
  const headers: Record<string, string> = {
    Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}`,
  };
  if (withCsrf) {
    headers['Origin'] = HTTPS_ORIGIN;
    headers[CSRF_HEADER_NAME] = CSRF_HEADER_VALUE;
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

describe('Admin API routes (/api/admin/*) — ADR-0009 (#28)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
  };
  const app = createApp({ now: () => FIXED_NOW_MS });

  let superCookie = '';
  let districtAdminCookie = '';
  let unitAdminCookie = '';
  let staffCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM audit_log'),
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare('DELETE FROM personal_records'),
      env.DB.prepare('DELETE FROM villages'),
      env.DB.prepare('DELETE FROM units'),
      env.DB.prepare('DELETE FROM sessions'),
      env.DB.prepare('DELETE FROM users'),

      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('6415', 'รพ.สต.บ้านวังดิน', 'บ้านกลาง', 'GA0006415', '06415', 'ศูนย์บริการสาธารณสุข อปท.', '540602', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('11170', 'โรงพยาบาลสอง', 'บ้านหนุน', 'EA0011170', '11170', 'โรงพยาบาลชุมชน', '540601', 1)",
      ),

      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602001', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านกลาง', '11170', 0, 1)",
      ),

      // Seed an unmapped hospcode in personal_records to verify unmappedHospcodes helper
      env.DB.prepare(
        "INSERT INTO personal_records (personal_id, hospcode, tambon, is_active) VALUES ('p-unmapped-1', 'GA0099999', 'บ้านกลาง', 1)",
      ),

      // Seed active ELDERLY_WAIT run to test immediate unit_code refresh on village reassignment
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-wait-adm', '2570', 'ELDERLY_WAIT', 'committed', 'h', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count) VALUES ('2570', 'ELDERLY_WAIT', 'r-wait-adm', 'h', 1)",
      ),
      env.DB.prepare(
        `INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'r-wait-adm', 0, 'บ้านกลาง', '11170', '{"หมู่ที่":"''01","ตำบล":"บ้านกลาง"}')`,
      ),

      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('adm-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('adm-district@example.test', '', '', 'ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('adm-unit@example.test', 'บ้านกลาง', '6415', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('adm-staff@example.test', 'บ้านกลาง', '6415', 'STAFF', 1)",
      ),
    ]);

    superCookie = (await createSession(env.DB, 'adm-super@example.test', FIXED_NOW_MS)).rawToken;
    districtAdminCookie = (await createSession(env.DB, 'adm-district@example.test', FIXED_NOW_MS))
      .rawToken;
    unitAdminCookie = (await createSession(env.DB, 'adm-unit@example.test', FIXED_NOW_MS)).rawToken;
    staffCookie = (await createSession(env.DB, 'adm-staff@example.test', FIXED_NOW_MS)).rawToken;
  });

  it('enforces SUPER_ADMIN-only session auth (denies ADMIN, UNIT_ADMIN, STAFF, runner token) and CSRF', async () => {
    expect((await app.request(`${HTTPS_ORIGIN}/api/admin/overview`, {}, testEnv)).status).toBe(401);

    for (const cookie of [districtAdminCookie, unitAdminCookie, staffCookie]) {
      const res = await app.request(
        `${HTTPS_ORIGIN}/api/admin/overview`,
        { headers: authHeaders(cookie) },
        testEnv,
      );
      expect(res.status).toBe(403);
    }

    // Runner token is strictly forbidden outside /api/sync/*
    const runnerRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/overview`,
      { headers: { Authorization: `Bearer ${RUNNER_TOKEN}` } },
      testEnv,
    );
    expect(runnerRes.status).toBe(401);

    // State-changing request without CSRF headers is rejected with 403
    const noCsrf = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users`,
      {
        method: 'POST',
        headers: {
          Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${superCookie}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: 'nocsrf@example.test', role: 'ADMIN' }),
      },
      testEnv,
    );
    expect(noCsrf.status).toBe(403);
  });

  it('returns KPI overview with unmapped hospcodes and enforces user CRUD, self-lockout guards & instant session revocation', async () => {
    const ovRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/overview`,
      { headers: authHeaders(superCookie) },
      testEnv,
    );
    expect(ovRes.status).toBe(200);
    const ov = adminOverviewResponseSchema.parse(await ovRes.json());
    expect(ov.activeUsers).toBe(4);
    expect(ov.activeUnits).toBe(2);
    expect(ov.mappedVillages).toBe(2);
    expect(ov.unmappedHospcodes).toEqual([{ hospcode: 'GA0099999', citizenCount: 1 }]);

    // Creating UNIT_ADMIN without unitCodes fails closed (400)
    const missingUnit = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users`,
      {
        method: 'POST',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({
          email: 'missing-unit@example.test',
          role: 'UNIT_ADMIN',
          unitCodes: [],
        }),
      },
      testEnv,
    );
    expect(missingUnit.status).toBe(400);

    // Creating STAFF with Gmail alias normalizes email and derives covered tambon
    const createRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users`,
      {
        method: 'POST',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({
          email: 'User+news@googlemail.com',
          role: 'STAFF',
          unitCodes: ['6415'],
          notes: 'เจ้าหน้าที่ใหม่',
        }),
      },
      testEnv,
    );
    expect(createRes.status).toBe(201);

    const listRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users`,
      { headers: authHeaders(superCookie) },
      testEnv,
    );
    const { users } = adminUsersResponseSchema.parse(await listRes.json());
    const created = users.find((u) => u.email === 'user@gmail.com');
    expect(created?.unitCode).toBe('6415');
    expect(created?.tambon).toBe('บ้านกลาง');

    // Self-lockout guard: cannot demote or deactivate own SUPER_ADMIN account
    const selfDemote = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users/${encodeURIComponent('adm-super@example.test')}`,
      {
        method: 'PATCH',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({ role: 'ADMIN' }),
      },
      testEnv,
    );
    expect(selfDemote.status).toBe(400);

    const selfDisable = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users/${encodeURIComponent('adm-super@example.test')}`,
      {
        method: 'PATCH',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({ active: false }),
      },
      testEnv,
    );
    expect(selfDisable.status).toBe(400);

    // Deactivating staff immediately revokes their D1 session
    const disableStaff = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users/${encodeURIComponent('adm-staff@example.test')}`,
      {
        method: 'PATCH',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({ active: false }),
      },
      testEnv,
    );
    expect(disableStaff.status).toBe(200);

    const revokedMe = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: authHeaders(staffCookie) },
      testEnv,
    );
    expect(revokedMe.status).toBe(401);
  });

  it('manages units (with unique hospcode9 check), reassigns villages with live ELDERLY_WAIT refresh, and serves paginated audit_log', async () => {
    // Duplicate active hospcode9 rejected with 409
    const dupHosp = await app.request(
      `${HTTPS_ORIGIN}/api/admin/units`,
      {
        method: 'POST',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({
          code: '6499',
          name: 'รพ.สต.ทดสอบซ้ำ',
          subdistrictCode: '540602',
          hospcode9: 'GA0006415',
        }),
      },
      testEnv,
    );
    expect(dupHosp.status).toBe(409);

    // Create valid unit mapping previously unmapped GA0099999
    const createUnit = await app.request(
      `${HTTPS_ORIGIN}/api/admin/units`,
      {
        method: 'POST',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({
          code: '6499',
          name: 'รพ.สต.ทดสอบใหม่',
          subdistrictCode: '540608',
          hospcode9: 'ga0099999',
          serviceType: 'ศูนย์บริการสาธารณสุข อปท.',
        }),
      },
      testEnv,
    );
    expect(createUnit.status).toBe(201);

    const unitsRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/units`,
      { headers: authHeaders(superCookie) },
      testEnv,
    );
    const unitsData = adminUnitsResponseSchema.parse(await unitsRes.json());
    expect(unitsData.unmappedHospcodes).toEqual([]);
    expect(unitsData.units.find((u) => u.code === '6499')?.tambon).toBe('ทุ่งน้าว');

    // Bulk-assign village 540602001 (บ้านกลาง หมู่ 1) from 11170 -> 6415 -> immediately refreshes elderly_wait_records!
    const bulkRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/villages/bulk-assign`,
      {
        method: 'POST',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({ villageCodes: ['540602001'], unitCode: '6415' }),
      },
      testEnv,
    );
    expect(bulkRes.status).toBe(200);

    const refreshedWait = await env.DB.prepare(
      "SELECT unit_code FROM elderly_wait_records WHERE sync_run_id = 'r-wait-adm' AND row_index = 0",
    ).first<{ unit_code: string }>();
    expect(refreshedWait?.unit_code).toBe('6415');

    const areasRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/areas`,
      { headers: authHeaders(superCookie) },
      testEnv,
    );
    const areas = adminAreasResponseSchema.parse(await areasRes.json());
    expect(areas.villages.find((v) => v.code === '540602001')?.unitCode).toBe('6415');

    // Audit log records all admin mutations and supports action filter
    const auditRes = await app.request(
      `${HTTPS_ORIGIN}/api/admin/audit-logs?page=1&action=ADMIN_VILLAGE_BULK_ASSIGN`,
      { headers: authHeaders(superCookie) },
      testEnv,
    );
    expect(auditRes.status).toBe(200);
    const auditData = adminAuditLogsResponseSchema.parse(await auditRes.json());
    expect(auditData.total).toBe(1);
    expect(auditData.records[0]?.action).toBe('ADMIN_VILLAGE_BULK_ASSIGN');

    // Deactivating a user whose assigned unit was already deactivated must NOT deadlock (200)
    await env.DB.prepare(
      "INSERT INTO units (code, name, tambon, active) VALUES ('6488', 'หน่วยปิดทดสอบ', 'บ้านกลาง', 0)",
    ).run();
    await env.DB.prepare(
      "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('deadlock-staff@example.test', 'บ้านกลาง', '6488', 'STAFF', 1)",
    ).run();

    const disableDeadlockUser = await app.request(
      `${HTTPS_ORIGIN}/api/admin/users/${encodeURIComponent('deadlock-staff@example.test')}`,
      {
        method: 'PATCH',
        headers: authHeaders(superCookie, true),
        body: JSON.stringify({ active: false }),
      },
      testEnv,
    );
    expect(disableDeadlockUser.status).toBe(200);
  });

  it('hides sync rows from the audit log only when asked, and says how many it hid (#75)', async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM audit_log'),
      ...[
        ['2026-12-22 09:00:00', 'LOGIN_SUCCESS', 'person'],
        ['2026-12-22 10:00:00', 'RUN_FETCH', 'NCDS rows=2'],
        ['2026-12-23 09:00:00', 'VIEW_PERSONAL_DETAIL', 'personal_id=1'],
        ['2026-12-23 10:00:00', 'RUN_FETCH', 'PERSONAL_DETAIL enriched=15'],
        ['2026-12-23 10:01:00', 'RUN_FETCH', 'PERSONAL_DETAIL enriched=14'],
      ].map(([at, action, details]) =>
        env.DB.prepare(
          "INSERT INTO audit_log (timestamp_ict, email, action, details) VALUES (?, 'super@example.test', ?, ?)",
        ).bind(at, action, details),
      ),
    ]);
    const list = async (query: string) => {
      const res = await app.request(
        `${HTTPS_ORIGIN}/api/admin/audit-logs?${query}`,
        { headers: authHeaders(superCookie) },
        testEnv,
      );
      expect(res.status).toBe(200);
      const body = adminAuditLogsResponseSchema.parse(await res.json());
      return [body.records.map((r) => r.action), body.total, body.hiddenSyncCount];
    };

    expect(await list('hideSync=1')).toEqual([['VIEW_PERSONAL_DETAIL', 'LOGIN_SUCCESS'], 2, 3]);
    expect(await list('hideSync=1&dateFrom=2026-12-23')).toEqual([['VIEW_PERSONAL_DETAIL'], 1, 2]);
    expect(await list('hideSync=1&search=enriched')).toEqual([[], 0, 2]);
    // Choosing the sync event itself always shows it.
    expect(await list('hideSync=1&action=RUN_FETCH')).toEqual([
      ['RUN_FETCH', 'RUN_FETCH', 'RUN_FETCH'],
      3,
      0,
    ]);
    // Without the parameter nothing is hidden: a tab from before the deploy sees what it always saw.
    const [, total, hidden] = await list('page=1');
    expect([total, hidden]).toEqual([5, 0]);
  });
});
