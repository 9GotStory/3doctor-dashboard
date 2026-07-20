/**
 * GIS (Google Identity Services) auth helper.
 *
 * Loads GIS script, initializes with our OAuth Client ID, renders the
 * "Sign in with Google" button. On credential response, sends the ID token
 * to Apps Script for verification.
 *
 * On /exec iframe this failed because iframe origin = googleusercontent.com
 * (forbidden as authorized origin). On Cloudflare-hosted frontend it works
 * normally because we control the domain.
 *
 * Implementation notes:
 *   - `initialize()` is idempotent via `gisInitialized` flag (avoids
 *     "called multiple times" warning under React StrictMode).
 *   - The callback is dispatched via a mutable `currentCallback` ref so
 *     consumers can update their handler without re-initializing GIS.
 */

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const OAUTH_CLIENT_ID = import.meta.env.VITE_OAUTH_CLIENT_ID ?? ''

let gisLoaded = false
let gisLoadPromise: Promise<void> | null = null
let gisInitialized = false

/** Latest credential callback — updated by each initGis() call. */
let currentCallback: ((idToken: string) => void) | null = null

/** Load GIS script (idempotent — only loads once). */
export function loadGis(): Promise<void> {
  if (gisLoaded) return Promise.resolve()
  if (gisLoadPromise) return gisLoadPromise

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      gisLoaded = true
      resolve()
    }
    script.onerror = () => reject(new Error('Failed to load GIS script'))
    document.head.appendChild(script)
  })
  return gisLoadPromise
}

export interface GisConfig {
  clientId?: string
  /** Called when user signs in — receives JWT ID token. */
  onCredential: (idToken: string) => void
  /** Auto-prompt One Tap (default false — explicit button preferred). */
  autoPrompt?: boolean
}

/**
 * Initialize GIS with our client ID + callback.
 *
 * Idempotent — only calls `google.accounts.id.initialize()` once per page
 * load. Subsequent calls just update the callback dispatcher. This avoids
 * the "called multiple times" warning under React StrictMode.
 */
export async function initGis(config: GisConfig): Promise<void> {
  const clientId = config.clientId ?? OAUTH_CLIENT_ID
  if (!clientId) {
    throw new Error('VITE_OAUTH_CLIENT_ID not configured')
  }
  currentCallback = config.onCredential
  await loadGis()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const google = (window as any).google
  if (!google?.accounts?.id) {
    throw new Error('GIS not available after script load')
  }
  if (!gisInitialized) {
    google.accounts.id.initialize({
      client_id: clientId,
      callback: (response: { credential?: string }) => {
        if (response.credential && currentCallback) {
          currentCallback(response.credential)
        }
      },
      auto_select: false,
      cancel_on_tap_outside: false,
    })
    gisInitialized = true
  }
  if (config.autoPrompt) {
    google.accounts.id.prompt()
  }
}

/**
 * Render Google button into a container element.
 *
 * IMPORTANT: `container` should be a DOM element NOT managed by React,
 * otherwise React's unmount logic conflicts with GIS-managed children
 * (causes "Failed to execute 'removeChild'" errors).
 *
 * Pattern: create the container via `document.createElement()` in a
 * `useEffect`, append to a React ref'd parent, then call this function.
 * Cleanup: `.remove()` the child div — React never knows about it.
 */
export function renderGisButton(
  container: HTMLElement,
  options?: {
    theme?: 'outline' | 'filled_blue' | 'filled_black'
    size?: 'large' | 'medium' | 'small'
    text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
    width?: number
  }
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const google = (window as any).google
  if (!google?.accounts?.id) {
    throw new Error('GIS not initialized — call initGis first')
  }
  google.accounts.id.renderButton(container, {
    theme: options?.theme ?? 'outline',
    size: options?.size ?? 'large',
    text: options?.text ?? 'signin_with',
    shape: 'rectangular',
    width: options?.width ?? 280,
  })
}

/** Disable auto-select (used during sign-out to force account picker next time). */
export function disableGisAutoSelect() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(window as any).google?.accounts?.id?.disableAutoSelect?.()
  } catch {
    /* best-effort */
  }
}

/**
 * Trigger One Tap prompt programmatically.
 *
 * Shows the account picker at top-right corner. Used to silently re-prompt
 * the user after revoking a cached credential — they pick an account and
 * the callback fires again with a fresh token.
 *
 * Returns the moment notification object (or null if GIS not available).
 */
export function promptGisOneTap(
  notificationCallback?: (notification: {
    isNotDisplayed: () => boolean
    isSkippedMoment: () => boolean
  }) => void
) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gis = (window as any).google?.accounts?.id
    if (!gis?.prompt) return
    gis.prompt(notificationCallback)
  } catch {
    /* best-effort */
  }
}

/**
 * Revoke ID token consent for a specific user email.
 *
 * Per https://developers.google.com/identity/gsi/web/guides/revoke — this is
 * the proper way to clear cached GIS credentials. Unlike `disableAutoSelect()`
 * which only stops auto-select behavior, `revoke()` actually revokes the
 * user's consent server-side at Google, forcing a fresh consent flow next
 * time they sign in.
 *
 * Used when server returns "token expired" — GIS returned a stale cached
 * credential, and we want a truly fresh token next click.
 *
 * @param email User email to revoke consent for
 * @returns Promise that resolves when revoke completes
 */
export function revokeGisConsent(email: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const gis = (window as any).google?.accounts?.id
      if (!gis?.revoke) {
        resolve()
        return
      }
      gis.revoke(email, () => resolve())
    } catch {
      resolve()
    }
  })
}

/**
 * Decode JWT payload (no signature verification — for client-side use only).
 *
 * Used to extract email from a GIS-issued ID token before revoking consent.
 * Signature verification happens server-side in `verifyGoogleToken`.
 *
 * @param jwt ID token from GIS
 * @returns Decoded payload or null if malformed
 */
export function decodeJwtPayload(jwt: string): { email?: string; exp?: number } | null {
  try {
    const parts = jwt.split('.')
    if (parts.length !== 3) return null
    // JWT payload is base64url encoded — pad to base64 then decode
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4)
    // atob returns a binary string; decode as UTF-8 for Thai characters in names
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const json = new TextDecoder('utf-8').decode(bytes)
    return JSON.parse(json)
  } catch {
    return null
  }
}

/** Cancel One Tap prompt (removes from DOM). */
export function cancelGisPrompt() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(window as any).google?.accounts?.id?.cancel?.()
  } catch {
    /* best-effort */
  }
}
