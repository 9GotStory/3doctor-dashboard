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
 */

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'
const OAUTH_CLIENT_ID = import.meta.env.VITE_OAUTH_CLIENT_ID ?? ''

let gisLoaded = false
let gisLoadPromise: Promise<void> | null = null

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

/** Initialize GIS with our client ID + callback. */
export async function initGis(config: GisConfig): Promise<void> {
  const clientId = config.clientId ?? OAUTH_CLIENT_ID
  if (!clientId) {
    throw new Error('VITE_OAUTH_CLIENT_ID not configured')
  }
  await loadGis()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const google = (window as any).google
  if (!google?.accounts?.id) {
    throw new Error('GIS not available after script load')
  }
  google.accounts.id.initialize({
    client_id: clientId,
    callback: (response: { credential?: string }) => {
      if (response.credential) {
        config.onCredential(response.credential)
      }
    },
    auto_select: false,
    cancel_on_tap_outside: false,
  })
  if (config.autoPrompt) {
    google.accounts.id.prompt()
  }
}

/** Render standard Google button into a container element. */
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
