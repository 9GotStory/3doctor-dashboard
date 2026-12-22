import {
  buildModulePayload,
  maskPII,
  MODULE_CONFIG,
  parsePersonalListResponse,
  parsePersonalModalHtml,
  UPSTREAM_BASE_URL,
  type DatasetModuleKey,
  type ParsedPersonalListPage,
  type ParsedPersonalModalDetail,
} from '@shared/index';

export const LOGIN_PAGE_URL = `${UPSTREAM_BASE_URL}/main/login` as const;
export const LOGIN_POST_URL = `${UPSTREAM_BASE_URL}/main/checkLogin` as const;
export const CSRF_REFRESH_URL = `${UPSTREAM_BASE_URL}/main/csrf/refresh` as const;
export const GENERATE_EXCEL_URL = `${UPSTREAM_BASE_URL}/main/generate_excel` as const;
export const PERSONAL_FETCH_URL =
  `${UPSTREAM_BASE_URL}/main/PersonalController/fetch_personal` as const;
export const PERSONAL_MODAL_URL =
  `${UPSTREAM_BASE_URL}/main/PersonalController/modalPersonal` as const;
export const PERSONAL_REFERER_URL = `${UPSTREAM_BASE_URL}/main/personal` as const;

export const CSRF_FIELD_NAME = 'csrf_test_name' as const;
export const CSRF_COOKIE_NAME = 'csrf_cookie_name' as const;

const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' as const;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DEFAULT_DOWNLOAD_SETTLE_DELAY_MS = 1500;
const DEFAULT_TRANSIENT_RETRY_DELAY_MS = 1500;
const LOGIN_TIMEOUT_MS = 15_000;
const EXPORT_TIMEOUT_MS = 60_000;
const TRANSIENT_UPSTREAM_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

function createTimeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

export interface MophSession {
  ciSession: string;
  csrfCookie: string;
  allCookies: Record<string, string>;
}

export interface FetchModuleRawExcelOptions {
  moduleKey: DatasetModuleKey;
  budgetYear: string;
  pid: string;
  password: string;
  fetchFn?: typeof fetch;
  /** Optional settle delay (ms) between export POST and generate_excel GET (0ms CPU). */
  downloadDelayMs?: number;
  /** Optional delay (ms) before retrying transient upstream 522/5xx download errors. */
  retryDelayMs?: number;
}

export type FetchModuleRawExcelResult =
  | {
      ok: true;
      stream: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength: string | null;
      fileName: string;
    }
  | {
      ok: false;
      code:
        | 'UPSTREAM_LOGIN_FAILED'
        | 'UPSTREAM_EXPORT_FAILED'
        | 'UPSTREAM_DOWNLOAD_FAILED'
        | 'UPSTREAM_INVALID_FILE';
      message: string;
    };

/**
 * Resolves the active session cookie value with CodeIgniter 4 priority:
 * `3doctor_ci4_session` -> `ci_session` -> first `*session*` cookie.
 */
export function getSessionCookieValue(cookies: Record<string, string> | null | undefined): string {
  if (!cookies || typeof cookies !== 'object') return '';

  const ci4 = cookies['3doctor_ci4_session'];
  if (typeof ci4 === 'string' && ci4.trim()) return ci4.trim();

  const ci3 = cookies['ci_session'];
  if (typeof ci3 === 'string' && ci3.trim()) return ci3.trim();

  for (const [key, value] of Object.entries(cookies)) {
    if (/session/i.test(key) && typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

/**
 * Extracts CSRF hidden input fields from login HTML, supporting `csrf_token`,
 * `csrf_test_name`, hybrid forms, and cookie fallback (`csrf_cookie_name` -> `csrf_test_name`).
 */
export function extractLoginCsrfFields(
  html: string,
  pageCookies?: Record<string, string>,
): Record<string, string> {
  const fields: Record<string, string> = {};
  const text = typeof html === 'string' ? html : '';
  const cookies = pageCookies && typeof pageCookies === 'object' ? pageCookies : {};

  // Scan each <input ...> tag independently so attributes cannot span adjacent tags
  const inputRe = /<input\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = inputRe.exec(text)) !== null) {
    const tag = match[0];
    const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
    const valMatch = tag.match(/\bvalue\s*=\s*["']([^"']+)["']/i);
    if (!nameMatch?.[1] || !valMatch?.[1]) continue;

    const name = nameMatch[1];
    const val = valMatch[1].trim();
    if (!val) continue;

    if ((name === 'csrf_token' || name === CSRF_FIELD_NAME) && !fields[name]) {
      fields[name] = val;
    }
  }

  const cookieCsrf = cookies[CSRF_COOKIE_NAME];
  if (!fields[CSRF_FIELD_NAME] && typeof cookieCsrf === 'string' && cookieCsrf.trim()) {
    fields[CSRF_FIELD_NAME] = cookieCsrf.trim();
  }

  return fields;
}

/**
 * Parses all `Set-Cookie` headers from a Fetch `Response` into a `name -> value` map.
 */
export function extractCookiesFromResponse(response: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };

  let rawValues: string[] = [];
  if (typeof headers.getSetCookie === 'function') {
    rawValues = headers.getSetCookie();
  } else {
    const combined = response.headers.get('set-cookie');
    if (combined) {
      // Split multiple Set-Cookie headers while preserving commas inside `Expires=Wed, ...`
      rawValues = combined.split(/,(?=\s*[^;=,\s]+=)/);
    }
  }

  for (const str of rawValues) {
    const firstPart = str.split(';')[0]?.trim() ?? '';
    const eq = firstPart.indexOf('=');
    if (eq > 0) {
      const name = firstPart.slice(0, eq).trim();
      const value = firstPart.slice(eq + 1).trim();
      if (name) {
        cookies[name] = value;
      }
    }
  }

  return cookies;
}

/**
 * Merges rotated `Set-Cookie` headers from an upstream response into `session`.
 */
export function updateSessionCookies(session: MophSession, response: Response): MophSession {
  const newCookies = extractCookiesFromResponse(response);
  session.allCookies = { ...session.allCookies, ...newCookies };
  const sid = getSessionCookieValue(session.allCookies);
  if (sid) {
    session.ciSession = sid;
  }
  const csrfCookie = session.allCookies[CSRF_COOKIE_NAME];
  if (csrfCookie) {
    session.csrfCookie = csrfCookie;
  }
  return session;
}

/**
 * Serializes a cookie map into an HTTP `Cookie` request header value.
 */
export function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Extracts a CSRF token from `/main/csrf/refresh` JSON (or bare token string),
 * rejecting HTML error pages and empty inputs.
 */
export function extractCsrfFromRefreshBody(body: unknown): string {
  if (body === null || body === undefined) return '';

  let parsed: unknown;
  if (typeof body === 'object') {
    parsed = body;
  } else {
    const text = String(body).trim();
    if (!text) return '';
    try {
      parsed = JSON.parse(text);
    } catch {
      return /^[a-fA-F0-9_-]{16,128}$/.test(text) ? text : '';
    }
  }

  if (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    return /^[a-fA-F0-9_-]{16,128}$/.test(trimmed) ? trimmed : '';
  }

  if (!parsed || typeof parsed !== 'object') return '';

  const record = parsed as Record<string, unknown>;
  const candidates: Record<string, unknown>[] = [record];
  if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
    candidates.push(record.data as Record<string, unknown>);
  }

  const keys = [
    CSRF_FIELD_NAME,
    'csrf_hash',
    'csrfHash',
    'csrf_token',
    'csrfToken',
    'token',
    'hash',
    'csrf',
    'value',
  ];

  for (const obj of candidates) {
    for (const key of keys) {
      const val = obj[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }

  return '';
}

/**
 * Injects or replaces a CSRF form field in a URL-encoded POST payload.
 */
export function appendCsrfToPayload(
  payload: string,
  csrfToken: string,
  fieldName: string = CSRF_FIELD_NAME,
): string {
  const base = payload ? String(payload) : '';
  const token = csrfToken.trim();
  if (!token) return base;

  const name = fieldName.trim() || CSRF_FIELD_NAME;
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const encodedPair = `${encodeURIComponent(name)}=${encodeURIComponent(token)}`;
  const re = new RegExp(`(^|&)${escapedName}=[^&]*`);
  if (re.test(base)) {
    return base.replace(re, `$1${encodedPair}`);
  }
  return `${base ? `${base}&` : ''}${encodedPair}`;
}

/**
 * Produces a ByteString-safe HTTP header value for `X-Upstream-FileName`,
 * preventing CRLF header injection and stripping directory traversal prefixes.
 */
export function sanitizeUpstreamFileName(rawFileName: string | undefined): string {
  if (!rawFileName) return 'export.xlsx';
  const baseName = rawFileName
    .replace(/[\r\n\t\0]/g, '')
    .split(/[\\/]/)
    .pop()
    ?.trim();
  if (!baseName || baseName === '.' || baseName === '..') return 'export.xlsx';

  // Keep ASCII printable filename characters directly; percent-encode non-ASCII without slicing mid-%XX
  let safe = '';
  for (const ch of baseName) {
    const code = ch.charCodeAt(0);
    const encoded =
      code >= 0x20 && code <= 0x7e && ch !== '"' && ch !== '\\' ? ch : encodeURIComponent(ch);
    if (safe.length + encoded.length > 200) break;
    safe += encoded;
  }

  return safe || 'export.xlsx';
}

function sanitizeErrorSnippet(raw: string, secrets: readonly string[], maxLen = 200): string {
  let text = raw.slice(0, 1000);
  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      text = text.split(secret).join('[REDACTED]');
      const encoded = encodeURIComponent(secret);
      if (encoded !== secret) {
        text = text.split(encoded).join('[REDACTED]');
      }
    }
  }
  return maskPII(text).slice(0, maxLen);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTransientRetry(
  fetchFn: typeof fetch,
  url: string,
  createInit: () => RequestInit,
  options: { maxAttempts: number; retryDelayMs: number },
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      const res = await fetchFn(url, createInit());
      if (!TRANSIENT_UPSTREAM_STATUSES.has(res.status) || attempt === options.maxAttempts) {
        return res;
      }
      // Drain transient error body to release the upstream socket before retrying
      await res.text().catch(() => '');
    } catch (err) {
      lastError = err;
      if (attempt === options.maxAttempts) {
        throw err;
      }
    }

    if (options.retryDelayMs > 0) {
      await sleep(options.retryDelayMs);
    }
  }
  throw lastError ?? new Error('Upstream request failed after retries');
}

async function loginToMoph(
  pid: string,
  password: string,
  fetchFn: typeof fetch,
  retryDelayMs: number,
): Promise<{ ok: true; session: MophSession } | { ok: false; message: string }> {
  const secrets = [pid, password];

  // Step 1a: GET login page for initial cookies & CSRF hidden inputs (retry once on transient 522/5xx)
  let loginPageRes: Response;
  try {
    loginPageRes = await fetchWithTransientRetry(
      fetchFn,
      LOGIN_PAGE_URL,
      () => ({
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0',
        },
        redirect: 'follow',
        signal: createTimeoutSignal(LOGIN_TIMEOUT_MS),
      }),
      { maxAttempts: 2, retryDelayMs },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Upstream login GET failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  const loginPageBody = await loginPageRes.text();
  if (loginPageRes.status !== 200) {
    return {
      ok: false,
      message: `Upstream login page HTTP ${loginPageRes.status}: ${sanitizeErrorSnippet(loginPageBody, secrets)}`,
    };
  }

  const pageCookies = extractCookiesFromResponse(loginPageRes);
  const csrfFields = extractLoginCsrfFields(loginPageBody, pageCookies);
  const csrfFieldNames = Object.keys(csrfFields);
  if (csrfFieldNames.length === 0) {
    return {
      ok: false,
      message: 'Upstream login page missing CSRF token',
    };
  }

  // Step 1b: POST checkLogin with redirect: 'manual' to capture Set-Cookie headers
  const payloadParts = csrfFieldNames.map(
    (k) => `${encodeURIComponent(k)}=${encodeURIComponent(csrfFields[k] ?? '')}`,
  );
  payloadParts.push(`pid=${encodeURIComponent(pid)}`);
  payloadParts.push(`password=${encodeURIComponent(password)}`);

  let loginRes: Response;
  try {
    loginRes = await fetchFn(LOGIN_POST_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Cookie: buildCookieHeader(pageCookies),
        'User-Agent': 'Mozilla/5.0',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: LOGIN_PAGE_URL,
        Origin: UPSTREAM_BASE_URL,
      },
      body: payloadParts.join('&'),
      redirect: 'manual',
      signal: createTimeoutSignal(LOGIN_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Upstream login POST failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  const loginBody = await loginRes.text();
  if (loginRes.status >= 400) {
    return {
      ok: false,
      message: `Upstream login HTTP ${loginRes.status}: ${sanitizeErrorSnippet(loginBody, secrets)}`,
    };
  }

  if (loginRes.status >= 300 && loginRes.status < 400) {
    const location = loginRes.headers.get('location') ?? '';
    if (/\/login(?:\b|\?|#|$)/i.test(location)) {
      return {
        ok: false,
        message: 'Upstream login redirected back to login page',
      };
    }
  }

  if (loginBody.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(loginBody) as Record<string, unknown>;
      if (parsed.status === false || parsed.success === false) {
        return {
          ok: false,
          message: `Upstream login rejected: ${sanitizeErrorSnippet(loginBody, secrets)}`,
        };
      }
    } catch {
      // Non-JSON body is allowed by CI4 redirects
    }
  }

  const newCookies = extractCookiesFromResponse(loginRes);
  const allCookies = { ...pageCookies, ...newCookies };
  const sessionId = getSessionCookieValue(allCookies);
  if (!sessionId) {
    return {
      ok: false,
      message: 'Upstream login did not return a session cookie',
    };
  }

  return {
    ok: true,
    session: {
      ciSession: sessionId,
      csrfCookie: allCookies[CSRF_COOKIE_NAME] ?? '',
      allCookies,
    },
  };
}

async function refreshCsrfToken(
  session: MophSession,
  refererPath: string,
  fetchFn: typeof fetch,
): Promise<string> {
  const fallback = session.csrfCookie || session.allCookies[CSRF_COOKIE_NAME] || '';

  let res: Response;
  try {
    res = await fetchFn(CSRF_REFRESH_URL, {
      method: 'GET',
      headers: {
        Cookie: buildCookieHeader(session.allCookies),
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'Accept-Language': 'th-TH,th;q=0.9',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: `${UPSTREAM_BASE_URL}/main/${refererPath}`,
        Origin: UPSTREAM_BASE_URL,
      },
      redirect: 'follow',
      signal: createTimeoutSignal(LOGIN_TIMEOUT_MS),
    });
  } catch {
    return fallback;
  }

  updateSessionCookies(session, res);
  const body = await res.text();
  const bodyToken = extractCsrfFromRefreshBody(body);
  const rotatedCookie = session.csrfCookie || session.allCookies[CSRF_COOKIE_NAME] || '';
  return bodyToken || rotatedCookie || fallback;
}

/**
 * Executes the full CodeIgniter 4 login + CSRF refresh + export POST + streaming
 * `/main/generate_excel` binary download without parsing `.xlsx` inside the Worker
 * (ADR-0007: `< 2ms` CPU on Cloudflare Workers Free).
 */
export async function fetchModuleRawExcel(
  options: FetchModuleRawExcelOptions,
): Promise<FetchModuleRawExcelResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const downloadDelayMs =
    options.downloadDelayMs ?? (options.fetchFn ? 0 : DEFAULT_DOWNLOAD_SETTLE_DELAY_MS);
  const retryDelayMs =
    options.retryDelayMs ?? (options.fetchFn ? 0 : DEFAULT_TRANSIENT_RETRY_DELAY_MS);
  const secrets = [options.pid, options.password];
  const cfg = MODULE_CONFIG[options.moduleKey];

  // Step 1: Login to 3doctor.hss.moph.go.th
  const login = await loginToMoph(options.pid, options.password, fetchFn, retryDelayMs);
  if (!login.ok) {
    return {
      ok: false,
      code: 'UPSTREAM_LOGIN_FAILED',
      message: login.message,
    };
  }

  const { session } = login;
  const baseHeaders: Record<string, string> = {
    'User-Agent': BROWSER_USER_AGENT,
    'Accept-Language': 'th-TH,th;q=0.9',
    Origin: UPSTREAM_BASE_URL,
  };

  // Step 2: Refresh CSRF token & rotate cookies before export POST
  const csrfToken = await refreshCsrfToken(session, cfg.referer, fetchFn);
  const exportPayload = appendCsrfToPayload(
    buildModulePayload(options.moduleKey, options.budgetYear),
    csrfToken,
    CSRF_FIELD_NAME,
  );

  // Step 3: POST export endpoint -> JSON { filePath, fileName }
  let exportRes: Response;
  try {
    exportRes = await fetchFn(cfg.url, {
      method: 'POST',
      headers: {
        ...baseHeaders,
        Cookie: buildCookieHeader(session.allCookies),
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Referer: `${UPSTREAM_BASE_URL}/main/${cfg.referer}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: exportPayload,
      redirect: 'follow',
      signal: createTimeoutSignal(EXPORT_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export POST failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  updateSessionCookies(session, exportRes);
  const exportBody = await exportRes.text();
  if (exportRes.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export POST HTTP ${exportRes.status}: ${sanitizeErrorSnippet(exportBody, secrets)}`,
    };
  }

  let fileInfo: Record<string, unknown>;
  try {
    const parsed = JSON.parse(exportBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('non-object JSON');
    }
    fileInfo = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export did not return JSON: ${sanitizeErrorSnippet(exportBody, secrets, 150)}`,
    };
  }

  const rawFilePath = typeof fileInfo.filePath === 'string' ? fileInfo.filePath.trim() : '';
  const rawFileName = typeof fileInfo.fileName === 'string' ? fileInfo.fileName.trim() : '';
  const fileTarget = rawFilePath || rawFileName;
  if (!fileTarget) {
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export response missing filePath: ${sanitizeErrorSnippet(exportBody, secrets, 150)}`,
    };
  }

  // Step 4: GET binary Excel stream via /main/generate_excel with latest rotated cookies
  if (downloadDelayMs > 0) {
    await sleep(downloadDelayMs);
  }

  const downloadUrl = `${GENERATE_EXCEL_URL}?download=1&file=${encodeURIComponent(fileTarget)}`;
  let fileRes: Response;
  try {
    fileRes = await fetchWithTransientRetry(
      fetchFn,
      downloadUrl,
      () =>
        ({
          method: 'GET',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: '*/*',
            'Accept-Language': 'th-TH,th;q=0.9',
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
            Cookie: buildCookieHeader(session.allCookies),
            Referer: `${UPSTREAM_BASE_URL}/main/${cfg.referer}`,
          },
          redirect: 'follow',
          signal: createTimeoutSignal(EXPORT_TIMEOUT_MS),
          // Force Cloudflare Workers to bypass GET cache/tiered-cache routing for .xlsx downloads
          // so the request egresses directly from the Thailand BKK PoP instead of an upper-tier colo.
          cf: {
            cacheTtl: -1,
            cacheEverything: false,
          },
        }) as RequestInit,
      { maxAttempts: 3, retryDelayMs },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_DOWNLOAD_FAILED',
      message: `Upstream Excel download failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  updateSessionCookies(session, fileRes);

  const rawContentType = (fileRes.headers.get('content-type') ?? '').toLowerCase();
  if (fileRes.status !== 200) {
    const errBody = await fileRes.text();
    return {
      ok: false,
      code: 'UPSTREAM_DOWNLOAD_FAILED',
      message: `Upstream Excel download HTTP ${fileRes.status}: ${sanitizeErrorSnippet(errBody, secrets, 150)}`,
    };
  }

  if (
    rawContentType.includes('text/html') ||
    rawContentType.includes('application/json') ||
    rawContentType.includes('text/xml') ||
    rawContentType.includes('application/xml')
  ) {
    const errBody = await fileRes.text();
    return {
      ok: false,
      code: 'UPSTREAM_INVALID_FILE',
      message: `Upstream returned non-Excel response (${rawContentType}): ${sanitizeErrorSnippet(errBody, secrets, 150)}`,
    };
  }

  const stream =
    fileRes.body ??
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close();
      },
    });

  const contentType =
    rawContentType && !rawContentType.includes('text/plain')
      ? (fileRes.headers.get('content-type') ?? XLSX_MIME_TYPE)
      : XLSX_MIME_TYPE;

  return {
    ok: true,
    stream,
    contentType,
    contentLength: fileRes.headers.get('content-length'),
    fileName: sanitizeUpstreamFileName(rawFileName || rawFilePath),
  };
}

export interface CreateMophSessionOptions {
  pid: string;
  password: string;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
}

/**
 * Authenticates once against `3doctor.hss.moph.go.th` and returns a reusable CI4 session
 * cookie jar for multi-page Personal Registry requests within a single Worker invocation.
 */
export async function createMophSession(
  options: CreateMophSessionOptions,
): Promise<{ ok: true; session: MophSession } | { ok: false; message: string }> {
  const fetchFn = options.fetchFn ?? fetch;
  const retryDelayMs =
    options.retryDelayMs ?? (options.fetchFn ? 0 : DEFAULT_TRANSIENT_RETRY_DELAY_MS);
  return loginToMoph(options.pid, options.password, fetchFn, retryDelayMs);
}

/**
 * Builds the DataTables server-side query URL for `PersonalController/fetch_personal`.
 */
export function buildPersonalListUrl(params: {
  start: number;
  length: number;
  draw?: number;
  status?: string;
  typeSearch?: string;
  textSearch?: string;
  timestampMs?: number;
}): string {
  const qs = new URLSearchParams();
  qs.set('draw', String(params.draw ?? 1));
  for (let i = 0; i < 10; i++) {
    qs.set(`columns[${i}][data]`, String(i));
    qs.set(`columns[${i}][name]`, '');
    qs.set(`columns[${i}][searchable]`, 'true');
    qs.set(`columns[${i}][orderable]`, 'false');
    qs.set(`columns[${i}][search][value]`, '');
    qs.set(`columns[${i}][search][regex]`, 'false');
  }
  qs.set('start', String(Math.max(0, Math.trunc(params.start))));
  qs.set('length', String(Math.max(1, Math.trunc(params.length))));
  qs.set('search[value]', '');
  qs.set('search[regex]', 'false');
  qs.set('typeSearch', params.typeSearch ?? '');
  qs.set('textSearch', params.textSearch ?? '');
  qs.set('status', params.status ?? '');
  qs.set('_', String(params.timestampMs ?? Date.now()));
  return `${PERSONAL_FETCH_URL}?${qs.toString()}`;
}

export interface FetchPersonalListPageOptions {
  session: MophSession;
  start: number;
  length: number;
  draw?: number;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  maxAttempts?: number;
  secrets?: readonly string[];
  timestampMs?: number;
}

export async function fetchPersonalListPage(
  options: FetchPersonalListPageOptions,
): Promise<
  | { ok: true; page: ParsedPersonalListPage }
  | { ok: false; code: 'UPSTREAM_PERSONAL_LIST_FAILED'; message: string }
> {
  const fetchFn = options.fetchFn ?? fetch;
  const retryDelayMs =
    options.retryDelayMs ?? (options.fetchFn ? 0 : DEFAULT_TRANSIENT_RETRY_DELAY_MS);
  const secrets = options.secrets ?? [];
  const url = buildPersonalListUrl({
    start: options.start,
    length: options.length,
    draw: options.draw,
    timestampMs: options.timestampMs,
  });

  let res: Response;
  try {
    res = await fetchWithTransientRetry(
      fetchFn,
      url,
      () =>
        ({
          method: 'GET',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'application/json, text/javascript, */*; q=0.01',
            'Accept-Language': 'th-TH,th;q=0.9',
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: buildCookieHeader(options.session.allCookies),
            Referer: PERSONAL_REFERER_URL,
            Origin: UPSTREAM_BASE_URL,
          },
          redirect: 'follow',
          signal: createTimeoutSignal(EXPORT_TIMEOUT_MS),
          cf: {
            cacheTtl: -1,
            cacheEverything: false,
          },
        }) as RequestInit,
      { maxAttempts: options.maxAttempts ?? 2, retryDelayMs },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_LIST_FAILED',
      message: `Upstream fetch_personal failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  updateSessionCookies(options.session, res);
  const bodyText = await res.text();
  if (res.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_LIST_FAILED',
      message: `Upstream fetch_personal HTTP ${res.status}: ${sanitizeErrorSnippet(bodyText, secrets)}`,
    };
  }

  try {
    const parsedJson = JSON.parse(bodyText);
    const page = await parsePersonalListResponse(parsedJson);
    return { ok: true, page };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_LIST_FAILED',
      message: `Upstream fetch_personal invalid JSON: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }
}

export interface FetchPersonalModalDetailOptions {
  session: MophSession;
  personalId: string;
  rawCid: string;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  maxAttempts?: number;
  secrets?: readonly string[];
}

export async function fetchPersonalModalDetail(
  options: FetchPersonalModalDetailOptions,
): Promise<
  | { ok: true; detail: ParsedPersonalModalDetail }
  | { ok: false; code: 'UPSTREAM_PERSONAL_DETAIL_FAILED'; message: string }
> {
  const fetchFn = options.fetchFn ?? fetch;
  const retryDelayMs =
    options.retryDelayMs ?? (options.fetchFn ? 0 : DEFAULT_TRANSIENT_RETRY_DELAY_MS);
  const secrets = [...(options.secrets ?? []), options.rawCid].filter(Boolean);
  const qs = new URLSearchParams({
    id: options.personalId,
    cid: options.rawCid,
  });
  const url = `${PERSONAL_MODAL_URL}?${qs.toString()}`;

  let res: Response;
  try {
    res = await fetchWithTransientRetry(
      fetchFn,
      url,
      () =>
        ({
          method: 'GET',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html, */*; q=0.01',
            'Accept-Language': 'th-TH,th;q=0.9',
            'Cache-Control': 'no-cache, no-store',
            Pragma: 'no-cache',
            'X-Requested-With': 'XMLHttpRequest',
            Cookie: buildCookieHeader(options.session.allCookies),
            Referer: PERSONAL_REFERER_URL,
            Origin: UPSTREAM_BASE_URL,
          },
          redirect: 'follow',
          signal: createTimeoutSignal(LOGIN_TIMEOUT_MS),
          cf: {
            cacheTtl: -1,
            cacheEverything: false,
          },
        }) as RequestInit,
      { maxAttempts: options.maxAttempts ?? 1, retryDelayMs },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
      message: `Upstream modalPersonal failed for id=${options.personalId}: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  updateSessionCookies(options.session, res);
  const html = await res.text();
  if (res.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
      message: `Upstream modalPersonal HTTP ${res.status} for id=${options.personalId}`,
    };
  }

  try {
    const detail = await parsePersonalModalHtml(html, options.personalId);
    return { ok: true, detail };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
      message: `Upstream modalPersonal parse error for id=${options.personalId}: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }
}
