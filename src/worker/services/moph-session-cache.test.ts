import { decryptPersonalPii, deriveDomainAesKey } from '@shared/index';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { MophSession } from './moph-ci4-client';
import {
  clearCachedMophSession,
  loadCachedMophSession,
  MOPH_SESSION_TTL_MS,
  saveCachedMophSession,
} from './moph-session-cache';

const TEST_KEY = '01'.repeat(32);
const OTHER_KEY = 'fe'.repeat(32);
const BASE_NOW_MS = Date.UTC(2026, 11, 22, 10, 0, 0);

function makeSession(ci4: string, csrf = 'csrf-abc'): MophSession {
  return {
    ciSession: ci4,
    csrfCookie: csrf,
    allCookies: {
      '3doctor_ci4_session': ci4,
      csrf_cookie_name: csrf,
    },
  };
}

describe('moph-session-cache (D1 AES-256-GCM encrypted session cache)', () => {
  it('encrypts session cookies into D1 (zero plaintext), reloads within 20m TTL, and expires after TTL', async () => {
    await clearCachedMophSession(env.DB);
    expect(await loadCachedMophSession(env.DB, TEST_KEY, BASE_NOW_MS)).toBeNull();

    const saved = await saveCachedMophSession(
      env.DB,
      makeSession('ci4-live-secret-token', 'csrf-123'),
      TEST_KEY,
      BASE_NOW_MS,
    );
    expect(saved).toBe(true);

    // Raw D1 column must be v1 AES-256-GCM ciphertext with ZERO plaintext cookie values
    const rawRow = await env.DB.prepare(
      'SELECT cookies_encrypted, expires_at FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string; expires_at: number }>();
    expect(rawRow?.cookies_encrypted).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
    expect(rawRow?.cookies_encrypted).not.toContain('ci4-live-secret-token');
    expect(rawRow?.cookies_encrypted).not.toContain('csrf-123');
    expect(rawRow?.expires_at).toBe(BASE_NOW_MS + MOPH_SESSION_TTL_MS);

    // Reload within TTL -> exact session restored
    const loaded = await loadCachedMophSession(env.DB, TEST_KEY, BASE_NOW_MS + 10 * 60 * 1000);
    expect(loaded).toEqual(makeSession('ci4-live-secret-token', 'csrf-123'));

    // Reload at/after 20-minute TTL -> returns null (expired)
    const expired = await loadCachedMophSession(
      env.DB,
      TEST_KEY,
      BASE_NOW_MS + MOPH_SESSION_TTL_MS,
    );
    expect(expired).toBeNull();
  });

  it('skips D1 write when cookie jar snapshot is unchanged and fails safe on wrong key or missing key', async () => {
    await clearCachedMophSession(env.DB);

    const session = makeSession('ci4-stable-token', 'csrf-stable');
    await saveCachedMophSession(env.DB, session, TEST_KEY, BASE_NOW_MS);

    const beforeRow = await env.DB.prepare(
      'SELECT cookies_encrypted, updated_at FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string; updated_at: string }>();

    // Passing matching previousSnapshot skips redundant D1 row write
    const wroteUnchanged = await saveCachedMophSession(
      env.DB,
      session,
      TEST_KEY,
      BASE_NOW_MS + 30_000,
      { previousCookies: session.allCookies },
    );
    expect(wroteUnchanged).toBe(false);

    const afterRow = await env.DB.prepare(
      'SELECT cookies_encrypted, updated_at FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string; updated_at: string }>();
    expect(afterRow).toEqual(beforeRow);

    // Wrong key fails closed to null without throwing (so caller can cleanly re-login)
    expect(await loadCachedMophSession(env.DB, OTHER_KEY, BASE_NOW_MS + 1000)).toBeNull();
    // Missing key gracefully bypasses cache
    expect(await loadCachedMophSession(env.DB, undefined, BASE_NOW_MS + 1000)).toBeNull();
    expect(await saveCachedMophSession(env.DB, session, undefined, BASE_NOW_MS + 1000)).toBe(false);
  });

  it('enforces HKDF domain separation, rejects empty/corrupted payloads, and skips missing session cookie', async () => {
    await clearCachedMophSession(env.DB);

    // Reject reserved/empty HKDF domain strings
    await expect(deriveDomainAesKey(TEST_KEY, '')).rejects.toThrow();
    await expect(deriveDomainAesKey(TEST_KEY, 'aes-256-gcm')).rejects.toThrow();
    await expect(deriveDomainAesKey(TEST_KEY, 'hmac-sha-256')).rejects.toThrow();

    // Cookie jar without any session cookie is rejected without writing to D1
    const noSessionSaved = await saveCachedMophSession(
      env.DB,
      { ciSession: '', csrfCookie: 'only-csrf', allCookies: { csrf_cookie_name: 'only-csrf' } },
      TEST_KEY,
      BASE_NOW_MS,
    );
    expect(noSessionSaved).toBe(false);

    // Session ciphertext cannot be decrypted using the CID PII key (HKDF domain separation)
    await saveCachedMophSession(env.DB, makeSession('ci4-domain-sep'), TEST_KEY, BASE_NOW_MS);
    const rawRow = await env.DB.prepare(
      'SELECT cookies_encrypted FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string }>();
    expect(rawRow?.cookies_encrypted).toBeTruthy();
    await expect(decryptPersonalPii(rawRow!.cookies_encrypted, TEST_KEY)).rejects.toThrow();

    // Corrupted ciphertext in D1 fails safe to null without throwing
    await env.DB.prepare(
      `UPDATE moph_upstream_session SET cookies_encrypted = 'v1:00112233445566778899aabb:deadbeef' WHERE id = 1`,
    ).run();
    expect(await loadCachedMophSession(env.DB, TEST_KEY, BASE_NOW_MS + 1000)).toBeNull();
  });
});
