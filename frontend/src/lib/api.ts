/**
 * API client — wraps fetch() to Apps Script backend.
 *
 * Apps Script CORS constraints:
 *   - GET with query params: no preflight (works cross-origin)
 *   - POST with `Content-Type: text/plain`: no preflight
 *   - POST with `application/json`: triggers preflight, Apps Script doesn't handle OPTIONS
 *
 * Strategy: use GET for all read operations. Use POST with text/plain for sync (which
 * needs to send larger payloads + is less cacheable).
 */

import type {
  BudgetYearsResponse,
  CarbResponse,
  ElderlyJsonResponse,
  ElderlyScreenedListResponse,
  NcdsResponse,
  RunFetchResponse,
  SyncStatusResponse,
  TambonsResponse,
  User,
  VerifyTokenResponse,
} from '@/types/api'

/**
 * Exchange OAuth code for session token.
 * Called by /auth/callback page after Google redirects back with ?code=...
 */
export async function exchangeOAuthCode(code: string, state: string): Promise<VerifyTokenResponse> {
  return apiPost<VerifyTokenResponse>('exchangeCode', { code, state })
}

const API_URL = import.meta.env.VITE_API_URL ?? ''
const SESSION_KEY = '3doctor_session'

/**
 * Get session token — checks URL first (just landed from OAuth callback),
 * then sessionStorage (returning user).
 *
 * If ?token= is in URL (from Apps Script OAuth redirect), extract it,
 * store in sessionStorage, remove from URL via history.replaceState.
 */
export function getSessionToken(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    const urlToken = params.get('token')
    if (urlToken) {
      sessionStorage.setItem(SESSION_KEY, urlToken)
      // Remove ?token= from URL bar — token already extracted
      const cleanPath = window.location.pathname + window.location.hash
      window.history.replaceState({}, '', cleanPath)
      return urlToken
    }
    // OAuth error from server
    const oauthError = params.get('oauth_error')
    if (oauthError) {
      const cleanPath = window.location.pathname + window.location.hash
      window.history.replaceState({}, '', cleanPath)
      // Surface as window global so login page can read it
      ;(window as unknown as { _oauthError?: string })._oauthError = decodeURIComponent(oauthError)
    }
  } catch {
    /* ignore */
  }
  try {
    return sessionStorage.getItem(SESSION_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setSessionToken(token: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, token)
  } catch {
    /* ignore */
  }
}

export function clearSessionToken(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/** Event name for unauthorized session dispatch. */
export const UNAUTHORIZED_EVENT = '3doctor:unauthorized'

/**
 * Check API response for unauthorized/session-expired patterns.
 * If detected, dispatch CustomEvent so React components can handle redirect
 * via React Router's navigate() (SPA navigation, no full page reload).
 *
 * Patterns:
 *   { authorized: false }          — from getMe
 *   { error: "unauthorized" }      — from data endpoints (requireAuth failed)
 *
 * Why CustomEvent instead of window.location.href:
 *   - SPA navigation (no full reload → preserves bundle cache)
 *   - Allows React component to clear TanStack Query cache
 *   - Decouples API layer from router (no circular imports)
 */
function checkUnauthorized(data: unknown): void {
  if (
    typeof data === 'object' && data !== null &&
    (('authorized' in data && data.authorized === false) ||
     ('error' in data && data.error === 'unauthorized'))
  ) {
    clearSessionToken()
    if (window.location.pathname !== '/login') {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
    }
  }
}

async function apiGet<T>(action: string, extraParams?: Record<string, string>): Promise<T> {
  const token = getSessionToken()
  const params = new URLSearchParams({ action, ...(token ? { token } : {}), ...(extraParams ?? {}) })
  const url = `${API_URL}?${params.toString()}`
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) {
    throw new Error(`API ${action} HTTP ${res.status}`)
  }
  const data = await res.json() as T
  checkUnauthorized(data)
  return data
}

async function apiPost<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const token = getSessionToken()
  const payload = JSON.stringify({ action, token, ...body })
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: payload,
  })
  if (!res.ok) {
    throw new Error(`API ${action} HTTP ${res.status}`)
  }
  const data = await res.json() as T
  checkUnauthorized(data)
  return data
}

/**
 * Public API surface. Each function maps to an Apps Script action.
 */
export const api = {
  // Auth
  verifyGoogleToken: (idToken: string) =>
    apiPost<VerifyTokenResponse>('verifyGoogleToken', { idToken }),
  exchangeCode: (code: string, state: string) => exchangeOAuthCode(code, state),
  getMe: () => apiGet<User>('getMe'),
  logout: () => apiPost<{ ok: true }>('logout', {}),

  // Dashboard data
  getBudgetYears: () => apiGet<BudgetYearsResponse>('getBudgetYears'),
  getNcdsJson: (budgetYear?: string) =>
    apiGet<NcdsResponse>('getNcdsJson', budgetYear ? { budgetYear } : undefined),
  getTambons: (budgetYear?: string) =>
    apiGet<TambonsResponse>('getTambons', budgetYear ? { budgetYear } : undefined),
  getCarbJson: (budgetYear?: string) =>
    apiGet<CarbResponse>('getCarbJson', budgetYear ? { budgetYear } : undefined),
  getElderlyJson: (tambons?: string[], budgetYear?: string) =>
    apiGet<ElderlyJsonResponse>('getElderlyJson', {
      ...(tambons && tambons.length > 0 ? { tambon: tambons.join(',') } : {}),
      ...(budgetYear ? { budgetYear } : {}),
    }),
  getElderlyScreened: (page = 1, tambon = '', resultFilter = '', budgetYear?: string) =>
    apiGet<ElderlyScreenedListResponse>('getElderlyScreened', {
      page: String(page),
      tambon,
      resultFilter,
      ...(budgetYear ? { budgetYear } : {}),
    }),

  // Sync console
  getSyncStatus: (budgetYear?: string) =>
    apiGet<SyncStatusResponse>('getSyncStatus', budgetYear ? { budgetYear } : undefined),
  runFetch: (moduleKey: string, budgetYear?: string) =>
    apiPost<RunFetchResponse>('runFetch', {
      moduleKey,
      ...(budgetYear ? { budgetYear } : {}),
    }),
}

