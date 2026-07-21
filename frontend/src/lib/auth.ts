/**
 * Authentication helper — uses OAuth URL flow (NOT GIS).
 *
 * Why OAuth URL flow instead of GIS:
 *   GIS button + One Tap return cached credentials. Google's server-side
 *   cache is sticky and revoke() doesn't always propagate immediately.
 *   This caused persistent 'token expired' errors.
 *
 *   OAuth URL flow navigates the user's browser to accounts.google.com,
 *   forces fresh consent, returns a fresh code every time. No caching.
 *
 * Flow:
 *   1. Frontend calls startOAuth() → gets OAuth URL (server-generated
 *      with PKCE state cached server-side)
 *   2. Frontend navigates window.location.href = URL
 *   3. User picks account + consents on Google
 *   4. Google redirects to Apps Script /exec?code=...&state=...
 *   5. Apps Script exchanges code → gets email → creates session token
 *   6. Apps Script redirects to Cloudflare URL with ?token=...
 *   7. Frontend's getSessionToken() reads ?token= from URL, stores in
 *      sessionStorage, removes from URL via history.replaceState
 */

const API_URL = import.meta.env.VITE_API_URL ?? ''

/**
 * Get OAuth URL from server — server generates PKCE verifier + state
 * and caches them, returns the OAuth URL with code_challenge + state.
 */
export async function getOAuthUrl(): Promise<string> {
  const url = `${API_URL}?action=startOAuth`
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`startOAuth HTTP ${res.status}`)
  }
  const data = (await res.json()) as { url?: string; error?: string }
  if (!data.url) {
    throw new Error(data.error ?? 'no url returned')
  }
  return data.url
}
