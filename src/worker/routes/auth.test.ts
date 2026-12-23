import { env } from 'cloudflare:workers';
import {
  authLogoutResponseSchema,
  authMeResponseSchema,
  authStartResponseSchema,
  authUserSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../middleware/auth';
import { computeCodeChallenge } from '../services/google-oauth';
import { hashSessionToken, SESSION_TTL_SEC } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const LOCAL_ORIGIN = 'http://localhost:5173';

function extractCookiePair(setCookieHeader: string | null): {
  name: string;
  value: string;
  raw: string;
} {
  expect(setCookieHeader).toBeTruthy();
  const raw = setCookieHeader ?? '';
  const firstPart = raw.split(';')[0] ?? '';
  const eqIdx = firstPart.indexOf('=');
  expect(eqIdx).toBeGreaterThan(0);
  return {
    name: firstPart.slice(0, eqIdx).trim(),
    value: firstPart.slice(eqIdx + 1).trim(),
    raw,
  };
}

describe('Auth routes (/api/auth/start, /exchange, /me, /logout)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    OAUTH_CLIENT_ID: 'synthetic-client-id.apps.googleusercontent.com',
    OAUTH_CLIENT_SECRET: 'synthetic-oauth-secret-do-not-leak',
  };

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('route-admin@example.test', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('route-revoke@example.test', 'บ้านกลาง', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('route-inactive@example.test', 'บ้านกลาง', 'STAFF', 0)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('user@gmail.com', 'บ้านหนุน', 'UNIT_ADMIN', 1)",
      ),
    ]);
  });

  it('enforces CSRF on POST /api/auth/start, /exchange, and /logout', async () => {
    const app = createApp();

    const rStart = await app.request(`${HTTPS_ORIGIN}/api/auth/start`, { method: 'POST' }, testEnv);
    expect(rStart.status).toBe(403);

    const rExchange = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.test' },
        body: JSON.stringify({ code: 'abc', state: 'xyz' }),
      },
      testEnv,
    );
    expect(rExchange.status).toBe(403);

    const rLogout = await app.request(
      `${HTTPS_ORIGIN}/api/auth/logout`,
      { method: 'POST', headers: { Origin: HTTPS_ORIGIN } },
      testEnv,
    );
    expect(rLogout.status).toBe(403);
  });

  it('completes full HTTPS OAuth PKCE S256 login, sets __Host-3doctor_session HttpOnly cookie, stores SHA-256 hash, blocks replay, rolls TTL, and logs out', async () => {
    let currentTime = 1_750_500_000_000;
    let capturedVerifier = '';

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'https://oauth2.googleapis.com/token') {
        const params = new URLSearchParams(String(init?.body ?? ''));
        capturedVerifier = params.get('code_verifier') ?? '';
        return new Response(JSON.stringify({ access_token: 'synthetic-google-access-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === 'https://www.googleapis.com/oauth2/v2/userinfo') {
        return new Response(
          JSON.stringify({ email: 'route-admin@example.test', verified_email: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const app = createApp({ fetchFn: mockFetch, now: () => currentTime });

    // 1. POST /api/auth/start
    const startRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/start`,
      {
        method: 'POST',
        headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    expect(startRes.status).toBe(200);
    expect(startRes.headers.get('Cache-Control')).toContain('no-store');

    const startBody = authStartResponseSchema.parse(await startRes.json());
    const googleUrl = new URL(startBody.authUrl);
    const challengeFromStart = googleUrl.searchParams.get('code_challenge') ?? '';
    expect(googleUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(googleUrl.searchParams.get('redirect_uri')).toBe(`${HTTPS_ORIGIN}/auth/callback`);

    // 2. POST /api/auth/exchange
    const exchangeRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'synthetic-code-123', state: startBody.state }),
      },
      testEnv,
    );
    expect(exchangeRes.status).toBe(200);

    // PKCE verifier sent to Google matches challenge issued at /start
    expect(capturedVerifier).toHaveLength(43);
    expect(await computeCodeChallenge(capturedVerifier)).toBe(challengeFromStart);

    // JSON body matches authUserSchema and does NOT leak raw session token
    const rawExchangeJson = (await exchangeRes.json()) as Record<string, unknown>;
    expect(rawExchangeJson['sessionToken']).toBeUndefined();
    expect(authUserSchema.parse(rawExchangeJson)).toEqual({
      authorized: true,
      email: 'route-admin@example.test',
      role: 'SUPER_ADMIN',
      tambon: '',
      unitCode: '',
      unitNames: [],
    });

    // Cookie attributes: __Host-3doctor_session, HttpOnly, Secure, SameSite=Lax, Path=/, NO Domain
    const cookie = extractCookiePair(exchangeRes.headers.get('Set-Cookie'));
    expect(cookie.name).toBe('__Host-3doctor_session');
    expect(cookie.raw).toContain('HttpOnly');
    expect(cookie.raw).toContain('Secure');
    expect(cookie.raw).toContain('SameSite=Lax');
    expect(cookie.raw).toContain('Path=/');
    expect(cookie.raw).not.toMatch(/Domain=/i);

    // D1 stores ONLY SHA-256 digest, never raw cookie value
    const expectedHash = await hashSessionToken(cookie.value);
    const sessionRow = await env.DB.prepare(
      'SELECT token_hash, user_email, expires_at FROM sessions WHERE token_hash = ?',
    )
      .bind(expectedHash)
      .first<{ token_hash: string; user_email: string; expires_at: number }>();
    expect(sessionRow).toEqual({
      token_hash: expectedHash,
      user_email: 'route-admin@example.test',
      expires_at: Math.floor(currentTime / 1000) + SESSION_TTL_SEC,
    });

    // Audit log recorded LOGIN_SUCCESS
    const auditRow = await env.DB.prepare(
      "SELECT email, scope, action, details FROM audit_log WHERE email = 'route-admin@example.test' AND action = 'LOGIN_SUCCESS' ORDER BY id DESC LIMIT 1",
    ).first<{ email: string; scope: string; action: string; details: string }>();
    expect(auditRow).toEqual({
      email: 'route-admin@example.test',
      scope: 'ALL',
      action: 'LOGIN_SUCCESS',
      details: 'role=SUPER_ADMIN',
    });

    // 3. Replaying the exact same state MUST fail (one-shot)
    const replayRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'synthetic-code-123', state: startBody.state }),
      },
      testEnv,
    );
    expect(replayRes.status).toBe(400);
    expect(authUserSchema.parse(await replayRes.json()).authorized).toBe(false);

    // 4. GET /api/auth/me 15 min later resolves user and rolls session TTL forward
    currentTime += 900_000;
    const meRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
      testEnv,
    );
    expect(meRes.status).toBe(200);
    expect(authMeResponseSchema.parse(await meRes.json())).toEqual({
      authorized: true,
      email: 'route-admin@example.test',
      role: 'SUPER_ADMIN',
      tambon: '',
      unitCode: '',
      unitNames: [],
    });

    const rolledRow = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
      .bind(expectedHash)
      .first<{ expires_at: number }>();
    expect(rolledRow?.expires_at).toBe(Math.floor(currentTime / 1000) + SESSION_TTL_SEC);

    // Unprefixed cookie is ignored on HTTPS
    const unprefixedMe = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `3doctor_session=${cookie.value}` } },
      testEnv,
    );
    expect(unprefixedMe.status).toBe(401);

    // 5. POST /api/auth/logout deletes session in D1 and clears cookie
    const logoutRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/logout`,
      {
        method: 'POST',
        headers: {
          Cookie: `${cookie.name}=${cookie.value}`,
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      },
      testEnv,
    );
    expect(logoutRes.status).toBe(200);
    expect(authLogoutResponseSchema.parse(await logoutRes.json())).toEqual({ ok: true });
    expect(logoutRes.headers.get('Set-Cookie')).toContain('__Host-3doctor_session=;');
    expect(logoutRes.headers.get('Set-Cookie')).toContain('Max-Age=0');

    // Old cookie is now immediately rejected
    const afterLogoutMe = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
      testEnv,
    );
    expect(afterLogoutMe.status).toBe(401);
  });

  it('uses 3doctor_session without Secure on local HTTP and normalizes Gmail aliases', async () => {
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'synthetic-token' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: 'User+news@googlemail.com', verified_email: true }),
        { status: 200 },
      );
    });

    const app = createApp({ fetchFn: mockFetch });

    const startRes = await app.request(
      `${LOCAL_ORIGIN}/api/auth/start`,
      {
        method: 'POST',
        headers: { Origin: LOCAL_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    const { state } = authStartResponseSchema.parse(await startRes.json());

    const exchangeRes = await app.request(
      `${LOCAL_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: LOCAL_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'local-code', state }),
      },
      testEnv,
    );

    expect(exchangeRes.status).toBe(200);
    expect(authUserSchema.parse(await exchangeRes.json())).toEqual({
      authorized: true,
      email: 'user@gmail.com',
      role: 'UNIT_ADMIN',
      tambon: 'บ้านหนุน',
      unitCode: '',
      unitNames: [],
    });

    const cookie = extractCookiePair(exchangeRes.headers.get('Set-Cookie'));
    expect(cookie.name).toBe('3doctor_session');
    expect(cookie.raw).toContain('HttpOnly');
    expect(cookie.raw).toContain('SameSite=Lax');
    expect(cookie.raw).not.toContain('Secure');
  });

  it('denies unknown and inactive users with 403, sets no cookie, and logs LOGIN_DENIED', async () => {
    for (const scenario of [
      { email: 'unknown@example.test', expectedError: 'user not authorized' },
      { email: 'route-inactive@example.test', expectedError: 'user inactive' },
    ]) {
      const mockFetch = vi.fn<typeof fetch>(async (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'synthetic-token' }), { status: 200 });
        }
        return new Response(JSON.stringify({ email: scenario.email, verified_email: true }), {
          status: 200,
        });
      });

      const app = createApp({ fetchFn: mockFetch });
      const startRes = await app.request(
        `${HTTPS_ORIGIN}/api/auth/start`,
        {
          method: 'POST',
          headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
        },
        testEnv,
      );
      const { state } = authStartResponseSchema.parse(await startRes.json());

      const exchangeRes = await app.request(
        `${HTTPS_ORIGIN}/api/auth/exchange`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: HTTPS_ORIGIN,
            [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
          },
          body: JSON.stringify({ code: 'denied-code', state }),
        },
        testEnv,
      );

      expect(exchangeRes.status).toBe(403);
      expect(exchangeRes.headers.get('Set-Cookie')).toBeNull();
      expect(authUserSchema.parse(await exchangeRes.json())).toEqual({
        authorized: false,
        error: scenario.expectedError,
      });

      const audit = await env.DB.prepare(
        "SELECT action FROM audit_log WHERE email = ? AND action = 'LOGIN_DENIED' ORDER BY id DESC LIMIT 1",
      )
        .bind(scenario.email)
        .first<{ action: string }>();
      expect(audit?.action).toBe('LOGIN_DENIED');
    }
  });

  it('instantly revokes /api/auth/me when users.active is flipped to 0', async () => {
    await env.DB.prepare(
      "UPDATE users SET active = 1 WHERE email = 'route-revoke@example.test'",
    ).run();

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'synthetic-token' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: 'route-revoke@example.test', verified_email: true }),
        { status: 200 },
      );
    });

    const app = createApp({ fetchFn: mockFetch });
    const startRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/start`,
      {
        method: 'POST',
        headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      testEnv,
    );
    const { state } = authStartResponseSchema.parse(await startRes.json());

    const exchangeRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'revoke-code', state }),
      },
      testEnv,
    );
    expect(exchangeRes.status).toBe(200);
    const cookie = extractCookiePair(exchangeRes.headers.get('Set-Cookie'));

    // Before deactivation -> 200
    const beforeMe = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
      testEnv,
    );
    expect(beforeMe.status).toBe(200);

    // Deactivate user in D1 -> immediate 401 on next request + cookie cleared
    await env.DB.prepare(
      "UPDATE users SET active = 0 WHERE email = 'route-revoke@example.test'",
    ).run();

    const afterMe = await app.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `${cookie.name}=${cookie.value}` } },
      testEnv,
    );
    expect(afterMe.status).toBe(401);
    expect(afterMe.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(authMeResponseSchema.parse(await afterMe.json()).authorized).toBe(false);
  });

  it('handles 400 invalid payloads, 503 missing OAuth config, 401 upstream failures, unscoped audit scope, and prior session invalidation', async () => {
    const app = createApp();

    // Missing OAuth config -> 503 OAUTH_NOT_CONFIGURED on /start and /exchange
    const unconfiguredEnv: WorkerBindings = { ...env };
    const noConfigStart = await app.request(
      `${HTTPS_ORIGIN}/api/auth/start`,
      {
        method: 'POST',
        headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      },
      unconfiguredEnv,
    );
    expect(noConfigStart.status).toBe(503);

    // Malformed JSON and missing fields -> 400 BAD_REQUEST
    const malformedRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: '{not-valid-json',
      },
      testEnv,
    );
    expect(malformedRes.status).toBe(400);

    const missingFieldsRes = await app.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: '', state: 'abc' }),
      },
      testEnv,
    );
    expect(missingFieldsRes.status).toBe(400);

    // Upstream token failure -> 401 without echoing OAUTH_CLIENT_SECRET
    const failingFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
      );
    const failApp = createApp({ fetchFn: failingFetch });
    const start1 = authStartResponseSchema.parse(
      await (
        await failApp.request(
          `${HTTPS_ORIGIN}/api/auth/start`,
          {
            method: 'POST',
            headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
          },
          testEnv,
        )
      ).json(),
    );
    const tokenFailRes = await failApp.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'bad-code', state: start1.state }),
      },
      testEnv,
    );
    expect(tokenFailRes.status).toBe(401);
    expect(await tokenFailRes.text()).not.toContain('synthetic-oauth-secret-do-not-leak');

    // Unscoped STAFF logs scope='__NO_TAMBON__' (never 'ALL') and invalidates superseded session
    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('route-unscoped@example.test', '', 'STAFF', 1)",
    ).run();

    const unscopedFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'synthetic-token' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ email: 'route-unscoped@example.test', verified_email: true }),
        { status: 200 },
      );
    });
    const reAuthApp = createApp({ fetchFn: unscopedFetch });

    const startA = authStartResponseSchema.parse(
      await (
        await reAuthApp.request(
          `${HTTPS_ORIGIN}/api/auth/start`,
          {
            method: 'POST',
            headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
          },
          testEnv,
        )
      ).json(),
    );
    const exA = await reAuthApp.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'code-a', state: startA.state }),
      },
      testEnv,
    );
    expect(exA.status).toBe(200);
    const cookieA = extractCookiePair(exA.headers.get('Set-Cookie'));

    const unscopedAudit = await env.DB.prepare(
      "SELECT scope FROM audit_log WHERE email = 'route-unscoped@example.test' AND action = 'LOGIN_SUCCESS' ORDER BY id DESC LIMIT 1",
    ).first<{ scope: string }>();
    expect(unscopedAudit?.scope).toBe('__NO_TAMBON__');

    // Re-login carrying cookieA must delete cookieA's session row in D1
    const startB = authStartResponseSchema.parse(
      await (
        await reAuthApp.request(
          `${HTTPS_ORIGIN}/api/auth/start`,
          {
            method: 'POST',
            headers: { Origin: HTTPS_ORIGIN, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
          },
          testEnv,
        )
      ).json(),
    );
    const exB = await reAuthApp.request(
      `${HTTPS_ORIGIN}/api/auth/exchange`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${cookieA.name}=${cookieA.value}`,
          Origin: HTTPS_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ code: 'code-b', state: startB.state }),
      },
      testEnv,
    );
    expect(exB.status).toBe(200);

    const oldMe = await reAuthApp.request(
      `${HTTPS_ORIGIN}/api/auth/me`,
      { headers: { Cookie: `${cookieA.name}=${cookieA.value}` } },
      testEnv,
    );
    expect(oldMe.status).toBe(401);
  });
});
