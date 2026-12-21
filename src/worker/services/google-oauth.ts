import { normalizeEmail } from '@shared/index';

export const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth' as const;
export const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token' as const;
export const OAUTH_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo' as const;
export const OAUTH_SCOPES = 'openid email' as const;
export const OAUTH_STATE_TTL_SEC = 300;

export interface StartGoogleOAuthOptions {
  clientId: string;
  redirectUri: string;
  nowMs?: number;
}

export interface StartGoogleOAuthResult {
  authUrl: string;
  state: string;
}

export interface ExchangeCodeOptions {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchFn?: typeof fetch;
}

export type ExchangeCodeResult = { ok: true; accessToken: string } | { ok: false; error: string };

/**
 * Encodes bytes as unpadded RFC 4648 §5 Base64URL (`-` and `_`, no `=`).
 */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Encodes bytes as lowercase hexadecimal.
 */
export function toLowerHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Generates a 256-bit (32-byte) cryptographically random PKCE `code_verifier`
 * encoded as a 43-character unpadded Base64URL string (RFC 7636 §4.1).
 */
export function generateCodeVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Computes the PKCE S256 `code_challenge = BASE64URL(SHA256(ASCII(code_verifier)))`
 * per RFC 7636 §4.2.
 */
export async function computeCodeChallenge(codeVerifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(codeVerifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Generates a 256-bit cryptographically random CSRF `state` token (64 lowercase hex chars).
 */
export function generateOAuthState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toLowerHex(bytes);
}

/**
 * Initiates Google OAuth 2.0 + PKCE (S256) flow:
 * - Persists a one-shot `(state, code_verifier, expires_at)` row in D1 `oauth_states` (TTL 300s)
 * - Opportunistically prunes expired rows in the same batch
 * - Returns the Google authorization URL and CSRF state
 */
export async function startGoogleOAuth(
  db: D1Database,
  options: StartGoogleOAuthOptions,
): Promise<StartGoogleOAuthResult> {
  const clientId = options.clientId.trim();
  const redirectUri = options.redirectUri.trim();
  if (!clientId || !redirectUri) {
    throw new Error('OAuth clientId and redirectUri are required');
  }

  const state = generateOAuthState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await computeCodeChallenge(codeVerifier);

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const expiresAt = nowSec + OAUTH_STATE_TTL_SEC;

  await db.batch([
    db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').bind(nowSec),
    db
      .prepare('INSERT INTO oauth_states (state, code_verifier, expires_at) VALUES (?, ?, ?)')
      .bind(state, codeVerifier, expiresAt),
  ]);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: OAUTH_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
    access_type: 'online',
  });

  return {
    authUrl: `${OAUTH_AUTH_URL}?${params.toString()}`,
    state,
  };
}

/**
 * Atomically consumes a one-shot `oauth_states` row via `DELETE ... RETURNING`.
 * Returns `code_verifier` if present and unexpired, or `null` on replay / unknown / expired state.
 */
export async function consumeOAuthState(
  db: D1Database,
  state: string,
  nowMs?: number,
): Promise<string | null> {
  const trimmed = state.trim();
  if (!trimmed) return null;

  const row = await db
    .prepare('DELETE FROM oauth_states WHERE state = ? RETURNING code_verifier, expires_at')
    .bind(trimmed)
    .first<{ code_verifier: string; expires_at: number }>();

  if (!row) return null;

  const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);
  if (row.expires_at <= nowSec) {
    return null;
  }

  return row.code_verifier;
}

/**
 * Exchanges a Google OAuth authorization code + PKCE `code_verifier` for an access token.
 * Fails closed and never echoes `client_secret` in error strings.
 */
export async function exchangeCodeForGoogleTokens(
  options: ExchangeCodeOptions,
): Promise<ExchangeCodeResult> {
  if (!options.clientId.trim() || !options.clientSecret.trim()) {
    return { ok: false, error: 'OAuth client credentials not configured' };
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const form = new URLSearchParams({
    code: options.code,
    client_id: options.clientId,
    client_secret: options.clientSecret,
    redirect_uri: options.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: options.codeVerifier,
  });

  try {
    const response = await fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const data = (await response.json().catch(() => null)) as {
      access_token?: unknown;
      error?: unknown;
    } | null;

    if (!response.ok) {
      const code =
        typeof data?.error === 'string' && data.error ? data.error : `HTTP ${response.status}`;
      return { ok: false, error: `token exchange failed (${code})` };
    }

    if (typeof data?.access_token !== 'string' || data.access_token.length === 0) {
      return { ok: false, error: 'token exchange returned no access_token' };
    }

    return { ok: true, accessToken: data.access_token };
  } catch {
    return { ok: false, error: 'token exchange request failed' };
  }
}

/**
 * Retrieves and normalizes the verified email address from Google's `userinfo` endpoint.
 * Returns `''` if the request fails, the email is missing, or Google marks it unverified.
 */
export async function fetchGoogleUserEmail(
  accessToken: string,
  fetchFn?: typeof fetch,
): Promise<string> {
  if (!accessToken) return '';
  const fetchImpl = fetchFn ?? fetch;

  try {
    const response = await fetchImpl(OAUTH_USERINFO_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      return '';
    }

    const payload = (await response.json().catch(() => null)) as {
      email?: unknown;
      verified_email?: unknown;
      email_verified?: unknown;
    } | null;

    if (!payload) return '';
    const isVerified =
      (payload.verified_email === true || payload.email_verified === true) &&
      payload.verified_email !== false &&
      payload.email_verified !== false;
    if (!isVerified) {
      return '';
    }

    return normalizeEmail(payload.email);
  } catch {
    return '';
  }
}
