/**
 * Authentication helper — initiates same-origin Google OAuth 2.0 + PKCE via `/api/auth/start`.
 *
 * Flow (ADR-0007):
 *   1. Client calls `getOAuthUrl()` -> `POST /api/auth/start` (with CSRF header)
 *   2. Worker generates PKCE code_verifier + CSRF state in D1 `oauth_states` and returns `authUrl`
 *   3. Browser navigates top-level to Google consent (`window.location.href = authUrl`)
 *   4. Google redirects back to `/auth/callback?code=...&state=...`
 *   5. `AuthCallbackPage` posts `{ code, state }` to `/api/auth/exchange`
 *   6. Worker verifies user in D1 `users`, sets `HttpOnly; Secure; SameSite=Lax` cookie, returns user
 */

import { api } from './api';

export async function getOAuthUrl(): Promise<string> {
  const data = await api.startOAuth();
  if (!data || typeof data.authUrl !== 'string' || data.authUrl.trim().length === 0) {
    throw new Error('no authUrl returned');
  }
  return data.authUrl;
}
