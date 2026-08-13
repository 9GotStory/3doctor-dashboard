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
 *
 * Cold Start note:
 *   GAS containers go cold after ~5 min of inactivity. A cold start takes
 *   ~20-30s and causes the 302→user_content_key redirect to 404 before the
 *   browser follows it. warmupApi() + retry in getOAuthUrl() handle this.
 */

const API_URL = import.meta.env.VITE_API_URL ?? ''

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * warmupApi — ping GAS to pre-warm container before user clicks login.
 * Returns true if ping succeeded, false if failed (still show button — gasFetch
 * retry handles a remaining cold start).
 */
export async function warmupApi(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}?action=ping`, { signal: AbortSignal.timeout(30000) })
    return res.ok
  } catch {
    return false
  }
}

/**
 * Get OAuth URL from server — server generates PKCE verifier + state
 * and caches them, returns the OAuth URL with code_challenge + state.
 *
 * Retries up to 3 times on 404/5xx/network error to absorb GAS cold start.
 */
export async function getOAuthUrl(): Promise<string> {
  const url = `${API_URL}?action=startOAuth`
  const MAX_ATTEMPTS = 3
  const BASE_DELAY_MS = 1500

  let lastError: Error | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await sleep(BASE_DELAY_MS * attempt)
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45000) })
      if (!res.ok) {
        // 404 / 5xx → GAS cold start → retry
        if (attempt < MAX_ATTEMPTS - 1 && (res.status === 404 || res.status === 429 || res.status >= 500)) {
          lastError = new Error(`startOAuth HTTP ${res.status}`)
          continue
        }
        throw new Error(`startOAuth HTTP ${res.status}`)
      }
      const data = (await res.json()) as { url?: string; error?: string }
      if (!data.url) {
        throw new Error(data.error ?? 'no url returned')
      }
      return data.url
    } catch (err) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || err instanceof TypeError)) {
        lastError = err
        continue
      }
      throw err
    }
  }
  throw lastError ?? new Error('startOAuth failed after retries')
}

