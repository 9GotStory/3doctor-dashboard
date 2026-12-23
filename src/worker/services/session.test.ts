import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import {
  HTTPS_SESSION_COOKIE_NAME,
  LOCAL_HTTP_SESSION_COOKIE_NAME,
  SESSION_TTL_SEC,
  createSession,
  deleteSession,
  getSessionCookieConfig,
  hashSessionToken,
  resolveAndRollSession,
} from './session';

describe('D1 session store & cookie helpers', () => {
  it('stores only SHA-256 hex digest in D1 sessions and rolls 1-hour TTL on active lookup', async () => {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('session-user@example.test', 'บ้านกลาง,บ้านหนุน', 'UNIT_ADMIN', 1)",
    ).run();

    const t0 = 1_750_100_000_000;
    const t0Sec = Math.floor(t0 / 1000);

    const created = await createSession(env.DB, 'session-user@example.test', t0);
    expect(created.rawToken.length).toBeGreaterThanOrEqual(43);
    expect(created.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(created.tokenHash).toBe(await hashSessionToken(created.rawToken));
    expect(created.tokenHash).not.toBe(created.rawToken);

    // Raw token must NOT exist in D1
    const byRaw = await env.DB.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?')
      .bind(created.rawToken)
      .first();
    expect(byRaw).toBeNull();

    // Hashed token exists with 3600s TTL
    const stored = await env.DB.prepare(
      'SELECT token_hash, user_email, expires_at FROM sessions WHERE token_hash = ?',
    )
      .bind(created.tokenHash)
      .first<{ token_hash: string; user_email: string; expires_at: number }>();
    expect(stored).toEqual({
      token_hash: created.tokenHash,
      user_email: 'session-user@example.test',
      expires_at: t0Sec + SESSION_TTL_SEC,
    });

    // Lookup 10 minutes later resolves active user and rolls expires_at forward
    const t1 = t0 + 600_000;
    const t1Sec = Math.floor(t1 / 1000);
    const resolved = await resolveAndRollSession(env.DB, created.rawToken, t1);
    expect(resolved).toEqual({
      email: 'session-user@example.test',
      role: 'UNIT_ADMIN',
      tambon: 'บ้านกลาง,บ้านหนุน',
      unitCode: '',
      scope: ['บ้านกลาง', 'บ้านหนุน'],
      authMethod: 'session',
    });

    const rolled = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
      .bind(created.tokenHash)
      .first<{ expires_at: number }>();
    expect(rolled?.expires_at).toBe(t1Sec + SESSION_TTL_SEC);
  });

  it('instantly revokes session when users.active is set to 0 and rejects expired or deleted sessions', async () => {
    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('revoke-user@example.test', 'บ้านกลาง', 'STAFF', 1)",
    ).run();

    const t0 = 1_750_200_000_000;
    const created = await createSession(env.DB, 'revoke-user@example.test', t0);

    // Active before deactivation
    expect(await resolveAndRollSession(env.DB, created.rawToken, t0 + 1000)).not.toBeNull();

    // Deactivate user -> immediate revocation without touching sessions table
    await env.DB.prepare(
      "UPDATE users SET active = 0 WHERE email = 'revoke-user@example.test'",
    ).run();
    expect(await resolveAndRollSession(env.DB, created.rawToken, t0 + 2000)).toBeNull();

    // Reactivate user, then verify expiration and explicit deletion
    await env.DB.prepare(
      "UPDATE users SET active = 1 WHERE email = 'revoke-user@example.test'",
    ).run();
    expect(
      await resolveAndRollSession(env.DB, created.rawToken, t0 + (SESSION_TTL_SEC + 10) * 1000),
    ).toBeNull();

    const fresh = await createSession(env.DB, 'revoke-user@example.test', t0);
    await deleteSession(env.DB, fresh.rawToken);
    expect(await resolveAndRollSession(env.DB, fresh.rawToken, t0 + 1000)).toBeNull();
  });

  it('selects __Host-3doctor_session + Secure on HTTPS/non-local and 3doctor_session on local HTTP', () => {
    expect(getSessionCookieConfig('https://dashboard.example.test/api/auth/me', 'local')).toEqual({
      name: HTTPS_SESSION_COOKIE_NAME,
      secure: true,
    });
    expect(getSessionCookieConfig('http://localhost:5173/api/auth/me', 'production')).toEqual({
      name: HTTPS_SESSION_COOKIE_NAME,
      secure: true,
    });
    expect(getSessionCookieConfig('http://localhost:5173/api/auth/me', 'staging')).toEqual({
      name: HTTPS_SESSION_COOKIE_NAME,
      secure: true,
    });
    expect(getSessionCookieConfig('http://localhost:5173/api/auth/me', 'local')).toEqual({
      name: LOCAL_HTTP_SESSION_COOKIE_NAME,
      secure: false,
    });
  });
});
