/**
 * Remembers where a signed-out user was heading so login can return there (ADR-0014).
 * Kept in `sessionStorage`: same tab, single use. Holds an internal path only, never a token.
 */
const STORAGE_KEY = '3doctor:return-path';
const HOME = '/';

/** Fixed on purpose. A new protected route must be added here, or login returns to `/`. */
const ALLOWED_PATHNAMES = new Set([HOME, '/personal', '/admin', '/sync']);

function sanitizeReturnPath(raw: string | null): string {
  if (!raw?.startsWith('/')) return HOME;
  let url: URL;
  try {
    url = new URL(raw, window.location.origin);
  } catch {
    return HOME;
  }
  if (url.origin !== window.location.origin || !ALLOWED_PATHNAMES.has(url.pathname)) return HOME;
  // Free text (a personal name or national ID) must never be carried in a URL.
  url.searchParams.delete('search');
  return `${url.pathname}${url.search}`;
}

export function rememberReturnPath(path: string): void {
  const safePath = sanitizeReturnPath(path);
  try {
    if (safePath === HOME) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, safePath);
  } catch {
    // Storage is unavailable: login falls back to `/`.
  }
}

export function takeReturnPath(): string {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return sanitizeReturnPath(stored);
  } catch {
    return HOME;
  }
}

export function clearReturnPath(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is unavailable, so nothing was remembered.
  }
}
