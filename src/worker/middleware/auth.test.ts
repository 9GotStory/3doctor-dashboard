import { env } from 'cloudflare:workers';
import { NO_TAMBON_SENTINEL } from '@shared/index';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../services/session';
import type { WorkerAppEnv, WorkerBindings } from '../types';
import {
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  getAuthUser,
  requireAuth,
  requireCsrf,
  verifySyncRunnerToken,
} from './auth';

const TEST_SYNC_TOKEN = 'synthetic-sync-runner-token-32bytes-min-length';
const BASE_HTTPS = 'https://dashboard.example.test';

function makeTestApp() {
  const app = new Hono<WorkerAppEnv>();

  app.post('/api/csrf-only', requireCsrf(), (c) => c.json({ ok: true }));

  app.get('/api/staff-only', requireAuth('STAFF'), (c) => c.json({ user: getAuthUser(c) }));
  app.get('/api/unit-admin-only', requireAuth('UNIT_ADMIN'), (c) =>
    c.json({ user: getAuthUser(c) }),
  );
  app.get('/api/super-admin-only', requireAuth('SUPER_ADMIN'), (c) =>
    c.json({ user: getAuthUser(c) }),
  );
  app.post('/api/super-admin-post', requireAuth('SUPER_ADMIN'), (c) =>
    c.json({ user: getAuthUser(c) }),
  );

  // Even if allowSyncRunner is mistakenly passed on a non-/api/sync/* path, middleware MUST block it
  app.post('/api/not-sync', requireAuth('SUPER_ADMIN', { allowSyncRunner: true }), (c) =>
    c.json({ user: getAuthUser(c) }),
  );

  // Canonical /api/sync/* route accepting either SUPER_ADMIN cookie+CSRF or timing-safe Bearer token
  app.post('/api/sync/ping', requireAuth('SUPER_ADMIN', { allowSyncRunner: true }), (c) =>
    c.json({ user: getAuthUser(c) }),
  );

  return app;
}

describe('CSRF, RBAC & timing-safe SYNC_RUNNER_TOKEN middleware', () => {
  const testApp = makeTestApp();
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: TEST_SYNC_TOKEN,
  };

  let staffCookie = '';
  let unscopedStaffCookie = '';
  let unitAdminCookie = '';
  let superAdminCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('mw-staff@example.test', 'บ้านกลาง', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('mw-unscoped@example.test', '', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('mw-unit@example.test', 'บ้านกลาง,บ้านหนุน', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('mw-super@example.test', '', 'SUPER_ADMIN', 1)",
      ),
    ]);

    const s1 = await createSession(env.DB, 'mw-staff@example.test');
    const s2 = await createSession(env.DB, 'mw-unscoped@example.test');
    const s3 = await createSession(env.DB, 'mw-unit@example.test');
    const s4 = await createSession(env.DB, 'mw-super@example.test');

    staffCookie = `__Host-3doctor_session=${s1.rawToken}`;
    unscopedStaffCookie = `__Host-3doctor_session=${s2.rawToken}`;
    unitAdminCookie = `__Host-3doctor_session=${s3.rawToken}`;
    superAdminCookie = `__Host-3doctor_session=${s4.rawToken}`;
  });

  it('enforces Origin/Referer + X-Requested-With: 3doctor-spa CSRF guard on state-changing routes', async () => {
    // Missing both headers
    const r1 = await testApp.request(`${BASE_HTTPS}/api/csrf-only`, { method: 'POST' }, testEnv);
    expect(r1.status).toBe(403);

    // Matching Origin but missing X-Requested-With
    const r2 = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      { method: 'POST', headers: { Origin: BASE_HTTPS } },
      testEnv,
    );
    expect(r2.status).toBe(403);

    // Valid X-Requested-With but cross-origin Origin
    const r3 = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: { Origin: 'https://evil.example.test', [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(r3.status).toBe(403);

    // Origin: null
    const r4 = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: { Origin: 'null', [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(r4.status).toBe(403);

    // Valid X-Requested-With but neither Origin nor Referer
    const r5 = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: { [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(r5.status).toBe(403);

    // Malformed or cross-origin Referer
    const r6 = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: {
          Referer: 'https://evil.example.test/page',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      },
      testEnv,
    );
    expect(r6.status).toBe(403);

    // Valid same-origin Origin + X-Requested-With -> 200
    const okOrigin = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: { Origin: BASE_HTTPS, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(okOrigin.status).toBe(200);

    // Valid same-origin Referer (when Origin omitted) + X-Requested-With -> 200
    const okReferer = await testApp.request(
      `${BASE_HTTPS}/api/csrf-only`,
      {
        method: 'POST',
        headers: { Referer: `${BASE_HTTPS}/sync`, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(okReferer.status).toBe(200);
  });

  it('enforces RBAC hierarchy (STAFF < UNIT_ADMIN < SUPER_ADMIN) and fail-closed Tambon scope', async () => {
    // Unauthenticated -> 401
    expect((await testApp.request(`${BASE_HTTPS}/api/staff-only`, {}, testEnv)).status).toBe(401);

    // STAFF -> allowed on STAFF, forbidden on UNIT_ADMIN & SUPER_ADMIN
    const staffRes = await testApp.request(
      `${BASE_HTTPS}/api/staff-only`,
      { headers: { Cookie: staffCookie } },
      testEnv,
    );
    expect(staffRes.status).toBe(200);
    expect(await staffRes.json()).toEqual({
      user: {
        email: 'mw-staff@example.test',
        role: 'STAFF',
        tambon: 'บ้านกลาง',
        unitCode: '',
        scope: ['บ้านกลาง'],
        authMethod: 'session',
      },
    });
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/unit-admin-only`,
          { headers: { Cookie: staffCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/super-admin-only`,
          { headers: { Cookie: staffCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);

    // Unscoped STAFF -> fail-closed sentinel ['__NO_TAMBON__']
    const unscopedRes = await testApp.request(
      `${BASE_HTTPS}/api/staff-only`,
      { headers: { Cookie: unscopedStaffCookie } },
      testEnv,
    );
    expect(unscopedRes.status).toBe(200);
    expect(((await unscopedRes.json()) as { user: { scope: string[] } }).user.scope).toEqual([
      NO_TAMBON_SENTINEL,
    ]);

    // UNIT_ADMIN -> allowed on STAFF & UNIT_ADMIN, forbidden on SUPER_ADMIN
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/staff-only`,
          { headers: { Cookie: unitAdminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/unit-admin-only`,
          { headers: { Cookie: unitAdminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/super-admin-only`,
          { headers: { Cookie: unitAdminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);

    // SUPER_ADMIN -> allowed everywhere with empty scope (district-wide)
    const superRes = await testApp.request(
      `${BASE_HTTPS}/api/super-admin-only`,
      { headers: { Cookie: superAdminCookie } },
      testEnv,
    );
    expect(superRes.status).toBe(200);
    expect(((await superRes.json()) as { user: { scope: string[] } }).user.scope).toEqual([]);

    // State-changing cookie route enforces CSRF even for valid SUPER_ADMIN
    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/super-admin-post`,
          { method: 'POST', headers: { Cookie: superAdminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await testApp.request(
          `${BASE_HTTPS}/api/super-admin-post`,
          {
            method: 'POST',
            headers: {
              Cookie: superAdminCookie,
              Origin: BASE_HTTPS,
              [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
            },
          },
          testEnv,
        )
      ).status,
    ).toBe(200);
  });

  it('verifies SYNC_RUNNER_TOKEN timing-safely and scopes it strictly to /api/sync/*', async () => {
    expect(await verifySyncRunnerToken(`Bearer ${TEST_SYNC_TOKEN}`, TEST_SYNC_TOKEN)).toBe(true);
    expect(await verifySyncRunnerToken('Bearer wrong-short', TEST_SYNC_TOKEN)).toBe(false);
    expect(
      await verifySyncRunnerToken(`Bearer ${'x'.repeat(TEST_SYNC_TOKEN.length)}`, TEST_SYNC_TOKEN),
    ).toBe(false);
    expect(await verifySyncRunnerToken(`Bearer ${TEST_SYNC_TOKEN}`, '')).toBe(false);
    expect(await verifySyncRunnerToken(`Bearer ${TEST_SYNC_TOKEN}`, undefined)).toBe(false);
    expect(await verifySyncRunnerToken(`Basic ${TEST_SYNC_TOKEN}`, TEST_SYNC_TOKEN)).toBe(false);

    // Valid Bearer on /api/sync/* succeeds without cookies or CSRF headers
    const syncOk = await testApp.request(
      `${BASE_HTTPS}/api/sync/ping`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${TEST_SYNC_TOKEN}` },
      },
      testEnv,
    );
    expect(syncOk.status).toBe(200);
    expect(await syncOk.json()).toEqual({
      user: {
        email: 'sync-runner@offline.invalid',
        role: 'SUPER_ADMIN',
        tambon: '',
        unitCode: '',
        scope: [],
        authMethod: 'sync_runner',
      },
    });

    // Invalid Bearer on /api/sync/* fails closed (401) even if a valid SUPER_ADMIN cookie is present
    const badBearerWithCookie = await testApp.request(
      `${BASE_HTTPS}/api/sync/ping`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer invalid-token',
          Cookie: superAdminCookie,
          Origin: BASE_HTTPS,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      },
      testEnv,
    );
    expect(badBearerWithCookie.status).toBe(401);

    // Valid SUPER_ADMIN cookie + CSRF succeeds on /api/sync/*
    const cookieSyncOk = await testApp.request(
      `${BASE_HTTPS}/api/sync/ping`,
      {
        method: 'POST',
        headers: {
          Cookie: superAdminCookie,
          Origin: BASE_HTTPS,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      },
      testEnv,
    );
    expect(cookieSyncOk.status).toBe(200);

    // UNIT_ADMIN cookie on /api/sync/* gets 403 FORBIDDEN
    const unitSyncDenied = await testApp.request(
      `${BASE_HTTPS}/api/sync/ping`,
      {
        method: 'POST',
        headers: {
          Cookie: unitAdminCookie,
          Origin: BASE_HTTPS,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      },
      testEnv,
    );
    expect(unitSyncDenied.status).toBe(403);

    // Strict /api/sync/* scope: valid SYNC_RUNNER_TOKEN MUST NOT authenticate non-/api/sync/* routes
    const nonSyncDenied1 = await testApp.request(
      `${BASE_HTTPS}/api/staff-only`,
      { headers: { Authorization: `Bearer ${TEST_SYNC_TOKEN}` } },
      testEnv,
    );
    expect(nonSyncDenied1.status).toBe(401);

    const nonSyncDenied2 = await testApp.request(
      `${BASE_HTTPS}/api/not-sync`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${TEST_SYNC_TOKEN}` },
      },
      testEnv,
    );
    expect(nonSyncDenied2.status).toBe(401);
  });

  it('sets Cache-Control: no-store on authenticated responses and clears cookie on instant revocation', async () => {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('mw-revoke@example.test', 'บ้านกลาง', 'STAFF', 1)",
    ).run();

    const session = await createSession(env.DB, 'mw-revoke@example.test');
    const cookie = `__Host-3doctor_session=${session.rawToken}`;

    const activeRes = await testApp.request(
      `${BASE_HTTPS}/api/staff-only`,
      { headers: { Cookie: cookie } },
      testEnv,
    );
    expect(activeRes.status).toBe(200);
    expect(activeRes.headers.get('Cache-Control')).toBe('no-store');

    await env.DB.prepare(
      "UPDATE users SET active = 0 WHERE email = 'mw-revoke@example.test'",
    ).run();

    const revokedRes = await testApp.request(
      `${BASE_HTTPS}/api/staff-only`,
      { headers: { Cookie: cookie } },
      testEnv,
    );
    expect(revokedRes.status).toBe(401);
    expect(revokedRes.headers.get('Set-Cookie')).toContain('__Host-3doctor_session=;');
    expect(revokedRes.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });
});
