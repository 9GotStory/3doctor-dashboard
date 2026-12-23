import {
  decryptPersonalPiiWithKey,
  deriveDomainAesKey,
  encryptPersonalPiiWithKey,
  isValidPersonalPiiKey,
} from '@shared/index';
import { CSRF_COOKIE_NAME, getSessionCookieValue, type MophSession } from './moph-ci4-client';

/** 20-minute TTL for cached upstream `3doctor.hss.moph.go.th` CI4 sessions (#24). */
export const MOPH_SESSION_TTL_MS = 20 * 60 * 1000;

const MOPH_SESSION_HKDF_INFO = 'moph-upstream-session-v1';

interface CachedSessionRow {
  cookies_encrypted: string;
  expires_at: number;
}

function sanitizeCookies(cookies: Record<string, unknown>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(cookies)) {
    const key = k.trim();
    if (key.length > 0 && typeof v === 'string' && v.length > 0) {
      clean[key] = v;
    }
  }
  return clean;
}

function canonicalizeCookies(cookies: Record<string, string>): string {
  const entries = Object.entries(sanitizeCookies(cookies)).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return JSON.stringify(entries);
}

/**
 * Loads and decrypts the cached upstream MOPH CI4 session from D1 if present and unexpired.
 * Fails safe to `null` (triggering a fresh login) when `piiKeyHex` is absent/invalid,
 * the row is expired, or decryption fails (e.g., key rotation).
 */
export async function loadCachedMophSession(
  db: D1Database,
  piiKeyHex: string | undefined,
  nowMs: number,
): Promise<MophSession | null> {
  if (!isValidPersonalPiiKey(piiKeyHex)) return null;

  let row: CachedSessionRow | null;
  try {
    row = await db
      .prepare('SELECT cookies_encrypted, expires_at FROM moph_upstream_session WHERE id = 1')
      .first<CachedSessionRow>();
  } catch {
    return null;
  }

  if (!row || !row.cookies_encrypted || Number(row.expires_at) <= nowMs) {
    return null;
  }

  try {
    const aesKey = await deriveDomainAesKey(piiKeyHex, MOPH_SESSION_HKDF_INFO);
    const json = await decryptPersonalPiiWithKey(row.cookies_encrypted, aesKey);
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const allCookies = sanitizeCookies(parsed as Record<string, unknown>);

    const ciSession = getSessionCookieValue(allCookies);
    if (!ciSession) return null;

    return {
      ciSession,
      csrfCookie: allCookies[CSRF_COOKIE_NAME] ?? '',
      allCookies,
    };
  } catch {
    return null;
  }
}

export interface SaveCachedMophSessionOptions {
  /**
   * When provided, skips the D1 write if `session.allCookies` is identical to `previousCookies`
   * (conserves D1 Free Tier row-write quota on read-only batches).
   */
  previousCookies?: Record<string, string>;
}

/**
 * Encrypts and persists the upstream MOPH CI4 session cookie jar into D1 (`id = 1`)
 * with a 20-minute TTL. Returns `true` if D1 was written, `false` if skipped.
 */
export async function saveCachedMophSession(
  db: D1Database,
  session: MophSession,
  piiKeyHex: string | undefined,
  nowMs: number,
  options: SaveCachedMophSessionOptions = {},
): Promise<boolean> {
  if (!isValidPersonalPiiKey(piiKeyHex)) return false;

  const sanitized = sanitizeCookies(session.allCookies);
  if (!getSessionCookieValue(sanitized)) return false;

  const currentCanonical = canonicalizeCookies(sanitized);
  if (
    options.previousCookies &&
    canonicalizeCookies(options.previousCookies) === currentCanonical
  ) {
    return false;
  }

  try {
    const aesKey = await deriveDomainAesKey(piiKeyHex, MOPH_SESSION_HKDF_INFO);
    const encrypted = await encryptPersonalPiiWithKey(JSON.stringify(sanitized), aesKey);
    const expiresAt = nowMs + MOPH_SESSION_TTL_MS;
    const updatedAt = new Date(nowMs).toISOString();

    await db
      .prepare(
        `INSERT INTO moph_upstream_session (id, cookies_encrypted, expires_at, updated_at)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           cookies_encrypted = excluded.cookies_encrypted,
           expires_at = excluded.expires_at,
           updated_at = excluded.updated_at`,
      )
      .bind(encrypted, expiresAt, updatedAt)
      .run();

    return true;
  } catch {
    // Best-effort cache: never abort a successful upstream sync on D1 cache write failure
    return false;
  }
}

/**
 * Removes the cached upstream MOPH session (called before retrying with a fresh login).
 */
export async function clearCachedMophSession(db: D1Database): Promise<void> {
  try {
    await db.prepare('DELETE FROM moph_upstream_session WHERE id = 1').run();
  } catch {
    // Non-fatal cleanup
  }
}
