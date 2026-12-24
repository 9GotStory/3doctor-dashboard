import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildCreateStatements,
  buildRevokeStatements,
  buildStorageState,
  createSessionToken,
  resolveUnits,
  UNIT_LOOKUP_SQL,
  type TestSessionRole,
} from '../../../scripts/lib/test-session-contract.mjs';
import { createSession, getSessionCookieConfig, SESSION_TTL_SEC } from '../services/session';
import { computeCoveredTambonsForUnits } from '../services/unit-resolution';
import type { WorkerAppEnv, WorkerBindings } from '../types';
import { getAuthUser, requireAuth } from './auth';

const STAGING_ORIGIN = 'https://3doctor-staging.example.workers.dev';
const OTHER_USER = 'other-user@example.test';

const app = new Hono<WorkerAppEnv>();
app.get('/api/me', requireAuth('STAFF'), (c) => c.json(getAuthUser(c)));

async function runStatements(statements: string[]) {
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
}

function getMe(cookie: string) {
  const bindings: WorkerBindings = { ...env, APP_ENV: 'staging' };
  return app.request(`${STAGING_ORIGIN}/api/me`, { headers: { Cookie: cookie } }, bindings);
}

async function createCookie(role: TestSessionRole, units: string[], tambons: string[]) {
  const { rawToken, tokenHash } = await createSessionToken();
  await runStatements(buildCreateStatements({ role, units, tambons, tokenHash }));
  const [cookie] = buildStorageState({
    env: 'staging',
    hosts: [new URL(STAGING_ORIGIN).hostname],
    rawToken,
    nowMs: Date.now(),
  }).cookies;
  return `${cookie?.name}=${cookie?.value}`;
}

/** ADR-0015: the operator script must keep matching the Worker's session contract. */
describe('Test Session contract with scripts/test-session.mjs', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM users'),
      env.DB.prepare('DELETE FROM audit_log'),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, role, active) VALUES (?, '', 'SUPER_ADMIN', 1)",
      ).bind(OTHER_USER),
    ]);
  });

  it.each([
    ['local', 'http://localhost:5173'],
    ['staging', STAGING_ORIGIN],
  ] as const)('uses the cookie the Worker reads on %s', (envName, origin) => {
    const nowMs = 1_800_000_000_000;
    const [cookie] = buildStorageState({
      env: envName,
      hosts: [new URL(origin).hostname],
      rawToken: 'synthetic',
      nowMs,
    }).cookies;
    expect({ name: cookie?.name, secure: cookie?.secure }).toEqual(
      getSessionCookieConfig(origin, envName),
    );
    expect(cookie?.expires).toBe(nowMs / 1000 + SESSION_TTL_SEC);
  });

  it('signs in with the requested role and scope until revoke', async () => {
    const cookie = await createCookie('STAFF', ['00588', '00589'], ['บ้านกลาง', 'บ้านหนุน']);

    const res = await getMe(cookie);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      email: 'test-staff@offline.invalid',
      role: 'STAFF',
      tambon: 'บ้านกลาง,บ้านหนุน',
      unitCode: '00588,00589',
      scope: ['บ้านกลาง', 'บ้านหนุน'],
      authMethod: 'session',
    });

    await runStatements(buildRevokeStatements());
    expect((await getMe(cookie)).status).toBe(401);
  });

  it('ends the earlier session of the same account only', async () => {
    const staff = await createCookie('STAFF', ['00588'], ['บ้านกลาง']);
    const unitAdmin = await createCookie('UNIT_ADMIN', ['00588'], ['บ้านกลาง']);
    const newerStaff = await createCookie('STAFF', ['00588'], ['บ้านกลาง']);

    expect((await getMe(staff)).status).toBe(401);
    expect((await getMe(unitAdmin)).status).toBe(200);
    expect((await getMe(newerStaff)).status).toBe(200);
  });

  it('never changes another user and audits each action once', async () => {
    const readOther = () =>
      env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(OTHER_USER).first();
    const before = await readOther();
    const { rawToken } = await createSession(env.DB, OTHER_USER);

    await createCookie('SUPER_ADMIN', [], []);
    await runStatements(buildRevokeStatements());

    expect(await readOther()).toEqual(before);
    const other = await getMe(`__Host-3doctor_session=${rawToken}`);
    expect(other.status).toBe(200);

    const audit = await env.DB.prepare(
      'SELECT action, timestamp_ict FROM audit_log ORDER BY id',
    ).all<{
      action: string;
      timestamp_ict: string;
    }>();
    expect(audit.results.map((r) => r.action)).toEqual([
      'TEST_SESSION_CREATE',
      'TEST_SESSION_REVOKE',
    ]);
    expect(audit.results[0]?.timestamp_ict).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  });

  it('looks up active units with every tambon they cover', async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM villages'),
      env.DB.prepare('DELETE FROM units'),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, active) VALUES ('2', 'B', '', 1), ('1', 'A', 'บ้านกลาง', 1), ('0', 'Closed', 'บ้านหนุน', 0)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, subdistrict_code, tambon, village_no, name_th, unit_code, active) VALUES ('v1', '540603', 'ห้วยหม้าย', 1, 'x', '1', 1), ('v2', '540601', 'บ้านหนุน', 1, 'y', '0', 1)",
      ),
    ]);
    const { results } = await env.DB.prepare(UNIT_LOOKUP_SQL).all<{
      code: string;
      tambon: string;
    }>();
    expect(results).toEqual([
      { code: '1', tambon: 'บ้านกลาง' },
      { code: '1', tambon: 'ห้วยหม้าย' },
      { code: '2', tambon: '' },
    ]);
    for (const units of [['1'], ['2'], ['1', '2']]) {
      expect(resolveUnits(units.join(','), results)).toEqual({
        units,
        tambons: await computeCoveredTambonsForUnits(env.DB, units),
      });
    }
  });
});
