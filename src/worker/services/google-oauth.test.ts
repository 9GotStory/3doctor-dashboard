import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import {
  OAUTH_STATE_TTL_SEC,
  base64UrlEncode,
  computeCodeChallenge,
  consumeOAuthState,
  exchangeCodeForGoogleTokens,
  fetchGoogleUserEmail,
  generateCodeVerifier,
  generateOAuthState,
  startGoogleOAuth,
} from './google-oauth';

describe('Google OAuth 2.0 + PKCE (S256) service', () => {
  it('matches RFC 7636 Appendix B S256 test vector exactly', async () => {
    // Official RFC 7636 Appendix B vector
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

    const challenge = await computeCodeChallenge(verifier);
    expect(challenge).toBe(expectedChallenge);
  });

  it('generates 256-bit base64url PKCE code_verifier and high-entropy state', () => {
    const v1 = generateCodeVerifier();
    const v2 = generateCodeVerifier();

    // 32 random bytes -> 43 base64url chars (no padding)
    expect(v1).toHaveLength(43);
    expect(v1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(v1).not.toBe(v2);

    const s1 = generateOAuthState();
    const s2 = generateOAuthState();
    expect(s1).toMatch(/^[0-9a-f]{64}$/);
    expect(s1).not.toBe(s2);

    // Base64url encoding strips +, /, =
    expect(base64UrlEncode(new Uint8Array([251, 239, 255]))).toBe('--__');
  });

  it('stores one-shot oauth_states row (TTL 300s), builds Google authUrl, and rejects state replay', async () => {
    const nowMs = 1_750_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);

    const started = await startGoogleOAuth(env.DB, {
      clientId: 'synthetic-client-id.apps.googleusercontent.com',
      redirectUri: 'https://dashboard.example.test/auth/callback',
      nowMs,
    });

    const parsedUrl = new URL(started.authUrl);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(parsedUrl.searchParams.get('client_id')).toBe(
      'synthetic-client-id.apps.googleusercontent.com',
    );
    expect(parsedUrl.searchParams.get('redirect_uri')).toBe(
      'https://dashboard.example.test/auth/callback',
    );
    expect(parsedUrl.searchParams.get('response_type')).toBe('code');
    expect(parsedUrl.searchParams.get('scope')).toBe('openid email');
    expect(parsedUrl.searchParams.get('state')).toBe(started.state);
    expect(parsedUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsedUrl.searchParams.get('prompt')).toBe('select_account');
    expect(parsedUrl.searchParams.get('access_type')).toBe('online');

    // Verify stored row in D1 matches challenge and 300s TTL
    const stored = await env.DB.prepare(
      'SELECT state, code_verifier, expires_at FROM oauth_states WHERE state = ?',
    )
      .bind(started.state)
      .first<{ state: string; code_verifier: string; expires_at: number }>();

    expect(stored).not.toBeNull();
    expect(stored?.expires_at).toBe(nowSec + OAUTH_STATE_TTL_SEC);
    expect(await computeCodeChallenge(stored!.code_verifier)).toBe(
      parsedUrl.searchParams.get('code_challenge'),
    );

    // First consumption succeeds and returns the exact code_verifier
    const consumed = await consumeOAuthState(env.DB, started.state, nowMs + 10_000);
    expect(consumed).toBe(stored?.code_verifier);

    // Second consumption (replay) MUST return null
    const replayed = await consumeOAuthState(env.DB, started.state, nowMs + 11_000);
    expect(replayed).toBeNull();

    // Row is completely deleted from D1
    const afterDelete = await env.DB.prepare('SELECT state FROM oauth_states WHERE state = ?')
      .bind(started.state)
      .first();
    expect(afterDelete).toBeNull();
  });

  it('rejects expired oauth_states and removes the expired row', async () => {
    const nowMs = 1_750_001_000_000;
    const started = await startGoogleOAuth(env.DB, {
      clientId: 'synthetic-client-id.apps.googleusercontent.com',
      redirectUri: 'https://dashboard.example.test/auth/callback',
      nowMs,
    });

    const expiredResult = await consumeOAuthState(
      env.DB,
      started.state,
      nowMs + (OAUTH_STATE_TTL_SEC + 1) * 1000,
    );
    expect(expiredResult).toBeNull();

    const remaining = await env.DB.prepare('SELECT state FROM oauth_states WHERE state = ?')
      .bind(started.state)
      .first();
    expect(remaining).toBeNull();
  });

  it('exchanges auth code + PKCE verifier with Google token endpoint and fails closed without leaking secrets', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: 'synthetic-access-token', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const okResult = await exchangeCodeForGoogleTokens({
      code: 'synthetic-auth-code',
      codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      clientId: 'synthetic-client-id',
      clientSecret: 'synthetic-client-secret-value',
      redirectUri: 'https://dashboard.example.test/auth/callback',
      fetchFn: mockFetch,
    });

    expect(okResult).toEqual({ ok: true, accessToken: 'synthetic-access-token' });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(init?.method).toBe('POST');
    const bodyParams = new URLSearchParams(String(init?.body));
    expect(bodyParams.get('code')).toBe('synthetic-auth-code');
    expect(bodyParams.get('code_verifier')).toBe('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    expect(bodyParams.get('client_id')).toBe('synthetic-client-id');
    expect(bodyParams.get('client_secret')).toBe('synthetic-client-secret-value');
    expect(bodyParams.get('grant_type')).toBe('authorization_code');

    // Error response never echoes client_secret
    const errorFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad code' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const failResult = await exchangeCodeForGoogleTokens({
      code: 'bad-code',
      codeVerifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      clientId: 'synthetic-client-id',
      clientSecret: 'synthetic-client-secret-value',
      redirectUri: 'https://dashboard.example.test/auth/callback',
      fetchFn: errorFetch,
    });

    expect(failResult.ok).toBe(false);
    if (!failResult.ok) {
      expect(failResult.error).not.toContain('synthetic-client-secret-value');
    }
  });

  it('fetches and normalizes verified Google userinfo email and rejects unverified emails', async () => {
    const okFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ email: 'User+news@googlemail.com', verified_email: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const email = await fetchGoogleUserEmail('synthetic-access-token', okFetch);
    expect(email).toBe('user@gmail.com');

    const unverifiedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ email: 'user@example.com', verified_email: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(await fetchGoogleUserEmail('synthetic-access-token', unverifiedFetch)).toBe('');

    // Fail closed when verified_email/email_verified is omitted or non-boolean
    const missingVerifiedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ email: 'user@example.com' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(await fetchGoogleUserEmail('synthetic-access-token', missingVerifiedFetch)).toBe('');

    const nonBooleanVerifiedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ email: 'user@example.com', verified_email: 'true' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(await fetchGoogleUserEmail('synthetic-access-token', nonBooleanVerifiedFetch)).toBe('');

    // Accepts OIDC standard boolean email_verified: true
    const oidcVerifiedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ email: 'user@example.com', email_verified: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    expect(await fetchGoogleUserEmail('synthetic-access-token', oidcVerifiedFetch)).toBe(
      'user@example.com',
    );
  });
});
