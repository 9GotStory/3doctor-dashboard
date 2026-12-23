import { computeUserScope, type Role } from '@shared/index';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AuthenticatedUser, WorkerAppEnv } from '../types';
import { base64UrlEncode, toLowerHex } from './google-oauth';

export const SESSION_TTL_SEC = 3600;
export const HTTPS_SESSION_COOKIE_NAME = '__Host-3doctor_session' as const;
export const LOCAL_HTTP_SESSION_COOKIE_NAME = '3doctor_session' as const;

export interface SessionCookieConfig {
  name: typeof HTTPS_SESSION_COOKIE_NAME | typeof LOCAL_HTTP_SESSION_COOKIE_NAME;
  secure: boolean;
}

export interface CreatedSession {
  rawToken: string;
  tokenHash: string;
  expiresAt: number;
}

interface SessionUserRow {
  email: string;
  role: Role;
  tambon: string;
  unit_code: string;
  expires_at: number;
}

/**
 * Generates a 256-bit cryptographically random opaque session token (43 base64url chars).
 * The raw token is ONLY placed in the `HttpOnly` cookie and never persisted in D1.
 */
export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Computes the 64-char lowercase SHA-256 hex digest stored in D1 `sessions.token_hash`.
 */
export async function hashSessionToken(rawToken: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawToken);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toLowerHex(new Uint8Array(digest));
}

/**
 * Selects the session cookie name and `Secure` attribute:
 * - HTTPS or non-local (`staging`/`production`): `__Host-3doctor_session` + `Secure` (fail-closed)
 * - Local HTTP (`http://...` with `APP_ENV === 'local'`): `3doctor_session` without `Secure`
 */
export function getSessionCookieConfig(
  requestUrl: string,
  appEnv: string | undefined,
): SessionCookieConfig {
  let isHttps = true;
  try {
    isHttps = new URL(requestUrl).protocol === 'https:';
  } catch {
    // Fail closed to Secure cookie attributes on malformed URLs
  }

  const secure = isHttps || appEnv !== 'local';
  return {
    name: secure ? HTTPS_SESSION_COOKIE_NAME : LOCAL_HTTP_SESSION_COOKIE_NAME,
    secure,
  };
}

/**
 * Reads the raw session token from the active environment's expected cookie name.
 * Never falls back from `__Host-3doctor_session` to unprefixed `3doctor_session` on HTTPS.
 */
export function readSessionCookie(c: Context<WorkerAppEnv>): string | undefined {
  const cfg = getSessionCookieConfig(c.req.url, c.env.APP_ENV);
  const value = getCookie(c, cfg.name);
  return value && value.length > 0 ? value : undefined;
}

/**
 * Sets the `HttpOnly; SameSite=Lax; Path=/` session cookie (with `Secure` on HTTPS/non-local).
 * Omits `Domain` so `__Host-` prefix requirements are strictly satisfied.
 */
export function setSessionCookie(c: Context<WorkerAppEnv>, rawToken: string): void {
  const cfg = getSessionCookieConfig(c.req.url, c.env.APP_ENV);
  setCookie(c, cfg.name, rawToken, {
    httpOnly: true,
    secure: cfg.secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SEC,
  });
}

/**
 * Clears the session cookie (`Max-Age=0`) matching the exact cookie attributes.
 */
export function clearSessionCookie(c: Context<WorkerAppEnv>): void {
  const cfg = getSessionCookieConfig(c.req.url, c.env.APP_ENV);
  deleteCookie(c, cfg.name, {
    httpOnly: true,
    secure: cfg.secure,
    sameSite: 'Lax',
    path: '/',
  });
}

/**
 * Persists a SHA-256 hashed session row in D1 `sessions` (1-hour rolling TTL)
 * and prunes expired sessions in the same D1 batch.
 */
export async function createSession(
  db: D1Database,
  userEmail: string,
  nowMs?: number,
): Promise<CreatedSession> {
  const rawToken = generateSessionToken();
  const tokenHash = await hashSessionToken(rawToken);
  const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);
  const expiresAt = nowSec + SESSION_TTL_SEC;

  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowSec),
    db
      .prepare('INSERT INTO sessions (token_hash, user_email, expires_at) VALUES (?, ?, ?)')
      .bind(tokenHash, userEmail, expiresAt),
  ]);

  return { rawToken, tokenHash, expiresAt };
}

/**
 * Resolves a raw session cookie token via live `INNER JOIN users ON active = 1`
 * (instant revocation when deactivated) and rolls the 1-hour TTL forward.
 */
export async function resolveAndRollSession(
  db: D1Database,
  rawToken: string,
  nowMs?: number,
): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;

  const tokenHash = await hashSessionToken(rawToken);
  const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);

  const row = await db
    .prepare(
      'SELECT u.email, u.role, u.tambon, u.unit_code, s.expires_at FROM sessions s INNER JOIN users u ON u.email = s.user_email AND u.active = 1 WHERE s.token_hash = ? AND s.expires_at > ?',
    )
    .bind(tokenHash, nowSec)
    .first<SessionUserRow>();

  if (!row) return null;

  const newExpiresAt = nowSec + SESSION_TTL_SEC;
  await db
    .prepare(
      "UPDATE sessions SET expires_at = ?, last_seen_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE token_hash = ?",
    )
    .bind(newExpiresAt, tokenHash)
    .run();

  return {
    email: row.email,
    role: row.role,
    tambon: row.tambon,
    unitCode: row.unit_code ?? '',
    scope: computeUserScope({ role: row.role, tambon: row.tambon, unitCode: row.unit_code }),
    authMethod: 'session',
  };
}

/**
 * Deletes a session row by SHA-256 digest of the raw cookie token.
 */
export async function deleteSession(db: D1Database, rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = await hashSessionToken(rawToken);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}
