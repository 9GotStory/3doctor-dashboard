/**
 * Resolves the Cloudflare Edge PoP airport code (`cf.colo`, e.g. `"BKK"`) from the
 * incoming Worker `Request`, falling back to `"local"` in local dev or `"unknown"`.
 */
export function resolveRequestColo(rawRequest: Request, appEnv: string | undefined): string {
  const cf = (rawRequest as Request & { cf?: { colo?: unknown } }).cf;
  if (typeof cf?.colo === 'string' && cf.colo.trim().length > 0) {
    return cf.colo.trim();
  }
  return appEnv === 'local' ? 'local' : 'unknown';
}
