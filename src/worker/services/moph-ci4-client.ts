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
/** The sync runner stops waiting for a file after 60 s; the answer must reach it before that. */
export const FETCH_RAW_BUDGET_MS = 55_000;
/** With less time left than this, no further attempt is made. */
const MIN_RETRY_MS = 10_000;
/** A download that hangs may never end by itself, and a new attempt can get the file (#233). */
const DOWNLOAD_ANSWER_TIMEOUT_MS = 10_000;
const TRANSIENT_UPSTREAM_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

function createTimeoutSignal(ms: number, deadlineAt = Infinity): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(Math.max(1, Math.min(ms, deadlineAt - Date.now())));
  }
  return undefined;
}

/**
 * Calls `send` and gives it up when no answer has begun after `ms`. Once it has, the body may take
 * longer: only `signal` still ends it.
 */
async function giveUpWithoutAnswer(
  send: (signal: AbortSignal) => Promise<Response>,
  ms: number,
  signal: AbortSignal | null | undefined,
): Promise<Response> {
  const noAnswer = new AbortController();
  const timer = setTimeout(
    () => noAnswer.abort(new DOMException('No answer from the source', 'TimeoutError')),
    ms,
  );
  try {
    return await send(signal ? AbortSignal.any([signal, noAnswer.signal]) : noAnswer.signal);
  } finally {
    clearTimeout(timer);
  }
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
  /** Optional pre-authenticated MOPH CI4 session to reuse instead of logging in fresh. */
  existingSession?: MophSession;
  fetchFn?: typeof fetch;
  /** Optional settle delay (ms) between export POST and generate_excel GET (0ms CPU). */
  downloadDelayMs?: number;
  /** Optional delay (ms) before retrying transient upstream 522/5xx download errors. */
  retryDelayMs?: number;
  /** When the caller stops waiting (epoch ms). Default: `FETCH_RAW_BUDGET_MS` from now. */
  deadlineAt?: number;
}

export type FetchModuleRawExcelResult =
  | {
      ok: true;
      stream: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength: string | null;
      fileName: string;
      session: MophSession;
    }
  | {
      ok: false;
      code:
        | 'UPSTREAM_LOGIN_FAILED'
        | 'UPSTREAM_EXPORT_FAILED'
        | 'UPSTREAM_DOWNLOAD_FAILED'
        | 'UPSTREAM_INVALID_FILE';
      message: string;
      sessionExpired?: boolean;
    };

const LOGIN_URL_PATTERN = /\/(?:login|checkLogin)(?:\b|\?|#|$)/i;

/**
 * Detects whether an upstream 3doctor response indicates an expired/invalidated CI4 session
 * (HTTP 401/403, redirect/Location to `/login`, or login-form HTML body).
 */
export function isUpstreamSessionExpiredSignal(
  status: number,
  finalUrl: string,
  body: string,
  locationHeader = '',
): boolean {
  if (status === 401 || status === 403) return true;
  if (status >= 300 && status < 400 && locationHeader && LOGIN_URL_PATTERN.test(locationHeader)) {
    return true;
  }
  if (finalUrl && LOGIN_URL_PATTERN.test(finalUrl)) return true;
  if (
    body &&
    (/\/main\/checkLogin/i.test(body) ||
      (/\bname\s*=\s*["']pid["']/i.test(body) && /\bname\s*=\s*["']password["']/i.test(body)))
  ) {
    return true;
  }
  return false;
}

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

type UpstreamStep = 'login-page' | 'login' | 'csrf' | 'export' | 'download';

/**
 * Writes one line to Workers Logs for every call of one step, so that a failed sync shows which
 * step got no answer and after how long (#233). It never holds a URL (the query names a file), a
 * cookie, a body, or the message of an error, which may quote any of them.
 */
function withUpstreamLog(
  fetchFn: typeof fetch,
  step: UpstreamStep,
  moduleKey?: DatasetModuleKey,
): typeof fetch {
  let attempt = 0;
  return async (input, init) => {
    const startedAt = Date.now();
    const entry = { event: 'upstream', step, moduleKey, attempt: ++attempt };
    try {
      const res = await fetchFn(input, init);
      console.log({
        ...entry,
        status: res.status,
        ms: Date.now() - startedAt,
        cfRay: res.headers.get('cf-ray'),
        cacheStatus: res.headers.get('cf-cache-status'),
      });
      return res;
    } catch (err) {
      console.log({
        ...entry,
        error: err instanceof Error ? err.name : 'unknown',
        ms: Date.now() - startedAt,
      });
      throw err;
    }
  };
}

async function fetchWithTransientRetry(
  fetchFn: typeof fetch,
  url: string | ((attempt: number) => string),
  createInit: () => RequestInit,
  options: {
    maxAttempts: number;
    retryDelayMs: number;
    deadlineAt?: number;
    /** Gives up an attempt without an answer after this time, if another one can follow. */
    answerTimeoutMs?: number;
  },
): Promise<Response> {
  const { maxAttempts, retryDelayMs, deadlineAt = Infinity, answerTimeoutMs } = options;
  const isLast = (attempt: number, msFromNow = 0) =>
    attempt >= maxAttempts || deadlineAt - Date.now() - msFromNow < retryDelayMs + MIN_RETRY_MS;
  let failed: Response | undefined;
  for (let attempt = 1; ; attempt++) {
    // Settled before the attempt: a timer that fires a little late must not cost the retry
    const canGiveUp = answerTimeoutMs !== undefined && !isLast(attempt, answerTimeoutMs);
    try {
      const target = typeof url === 'string' ? url : url(attempt);
      const init = createInit();
      const res = canGiveUp
        ? await giveUpWithoutAnswer(
            (signal) => fetchFn(target, { ...init, signal }),
            answerTimeoutMs,
            init.signal,
          )
        : await fetchFn(target, init);
      if (!TRANSIENT_UPSTREAM_STATUSES.has(res.status) || (!canGiveUp && isLast(attempt))) {
        return res;
      }
      // Drain transient error body to release the upstream socket before retrying
      failed = new Response(await res.text().catch(() => ''), res);
    } catch (err) {
      if (!canGiveUp && isLast(attempt)) {
        // A last attempt cut short by the deadline says less than the answer before it
        if (failed) return failed;
        throw err;
      }
    }

    if (retryDelayMs > 0) {
      await sleep(retryDelayMs);
    }
  }
}

async function loginToMoph(
  pid: string,
  password: string,
  fetchFn: typeof fetch,
  retryDelayMs: number,
  deadlineAt?: number,
): Promise<{ ok: true; session: MophSession } | { ok: false; message: string }> {
  const secrets = [pid, password];

  // Step 1a: GET login page for initial cookies & CSRF hidden inputs (retry once on transient 522/5xx)
  let loginPageRes: Response;
  try {
    loginPageRes = await fetchWithTransientRetry(
      withUpstreamLog(fetchFn, 'login-page'),
      LOGIN_PAGE_URL,
      () => ({
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0',
        },
        redirect: 'follow',
        signal: createTimeoutSignal(LOGIN_TIMEOUT_MS, deadlineAt),
      }),
      { maxAttempts: 2, retryDelayMs, deadlineAt },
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
    loginRes = await withUpstreamLog(fetchFn, 'login')(LOGIN_POST_URL, {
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
      signal: createTimeoutSignal(LOGIN_TIMEOUT_MS, deadlineAt),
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
  deadlineAt?: number,
): Promise<{ ok: true; csrfToken: string } | { ok: false; sessionExpired: true; message: string }> {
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
      signal: createTimeoutSignal(LOGIN_TIMEOUT_MS, deadlineAt),
    });
  } catch {
    return { ok: true, csrfToken: fallback };
  }

  const body = await res.text();
  if (
    isUpstreamSessionExpiredSignal(
      res.status,
      res.url ?? '',
      body,
      res.headers.get('location') ?? '',
    )
  ) {
    return {
      ok: false,
      sessionExpired: true,
      message: `Upstream CSRF refresh indicated expired session (HTTP ${res.status})`,
    };
  }

  if (res.status === 200) {
    updateSessionCookies(session, res);
  }
  const bodyToken = extractCsrfFromRefreshBody(body);
  const rotatedCookie = session.csrfCookie || session.allCookies[CSRF_COOKIE_NAME] || '';
  return { ok: true, csrfToken: bodyToken || rotatedCookie || fallback };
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
  const deadlineAt = options.deadlineAt ?? Date.now() + FETCH_RAW_BUDGET_MS;
  const logged = (step: UpstreamStep) => withUpstreamLog(fetchFn, step, options.moduleKey);
  const secrets = [options.pid, options.password];
  const cfg = MODULE_CONFIG[options.moduleKey];

  // Step 1: Reuse pre-authenticated session when provided, otherwise login fresh
  let session: MophSession;
  if (options.existingSession) {
    session = {
      ciSession: options.existingSession.ciSession,
      csrfCookie: options.existingSession.csrfCookie,
      allCookies: { ...options.existingSession.allCookies },
    };
  } else {
    const login = await loginToMoph(
      options.pid,
      options.password,
      fetchFn,
      retryDelayMs,
      deadlineAt,
    );
    if (!login.ok) {
      return {
        ok: false,
        code: 'UPSTREAM_LOGIN_FAILED',
        message: login.message,
      };
    }
    session = login.session;
  }

  const baseHeaders: Record<string, string> = {
    'User-Agent': BROWSER_USER_AGENT,
    'Accept-Language': 'th-TH,th;q=0.9',
    Origin: UPSTREAM_BASE_URL,
  };

  // Step 2: Refresh CSRF token & rotate cookies before export POST
  const csrfRefresh = await refreshCsrfToken(session, cfg.referer, logged('csrf'), deadlineAt);
  if (!csrfRefresh.ok) {
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: csrfRefresh.message,
      sessionExpired: true,
    };
  }
  const exportPayload = appendCsrfToPayload(
    buildModulePayload(options.moduleKey, options.budgetYear),
    csrfRefresh.csrfToken,
    CSRF_FIELD_NAME,
  );

  // Step 3: POST export endpoint -> JSON { filePath, fileName }
  let exportRes: Response;
  try {
    exportRes = await logged('export')(cfg.url, {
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
      signal: createTimeoutSignal(EXPORT_TIMEOUT_MS, deadlineAt),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export POST failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  const exportBody = await exportRes.text();
  const exportLocation = exportRes.headers.get('location') ?? '';
  if (exportRes.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export POST HTTP ${exportRes.status}: ${sanitizeErrorSnippet(exportBody, secrets)}`,
      sessionExpired: isUpstreamSessionExpiredSignal(
        exportRes.status,
        exportRes.url ?? '',
        exportBody,
        exportLocation,
      ),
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
    const looksLikeHtml = /^\s*</.test(exportBody);
    return {
      ok: false,
      code: 'UPSTREAM_EXPORT_FAILED',
      message: `Upstream export did not return JSON: ${sanitizeErrorSnippet(exportBody, secrets, 150)}`,
      sessionExpired:
        isUpstreamSessionExpiredSignal(
          exportRes.status,
          exportRes.url ?? '',
          exportBody,
          exportLocation,
        ) ||
        (Boolean(options.existingSession) && looksLikeHtml),
    };
  }

  updateSessionCookies(session, exportRes);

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
      logged('download'),
      // The way out of Cloudflare may depend on the URL, so a retry asks at another one (#233).
      // A new export would not do: the names of the elderly files carry the day only.
      (attempt) => (attempt === 1 ? downloadUrl : `${downloadUrl}&_=${Date.now() + attempt}`),
      () => ({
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
        signal: createTimeoutSignal(EXPORT_TIMEOUT_MS, deadlineAt),
        // The source drops connections from outside Thailand, and the cache of Cloudflare may
        // send a request out from another country. `no-store` goes past the cache (#233).
        cache: 'no-store',
      }),
      { maxAttempts: 3, retryDelayMs, deadlineAt, answerTimeoutMs: DOWNLOAD_ANSWER_TIMEOUT_MS },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      code: 'UPSTREAM_DOWNLOAD_FAILED',
      message: `Upstream Excel download failed: ${sanitizeErrorSnippet(msg, secrets)}`,
    };
  }

  const rawContentType = (fileRes.headers.get('content-type') ?? '').toLowerCase();
  const fileLocation = fileRes.headers.get('location') ?? '';
  if (fileRes.status !== 200) {
    const errBody = await fileRes.text();
    return {
      ok: false,
      code: 'UPSTREAM_DOWNLOAD_FAILED',
      message: `Upstream Excel download HTTP ${fileRes.status}: ${sanitizeErrorSnippet(errBody, secrets, 150)}`,
      sessionExpired: isUpstreamSessionExpiredSignal(
        fileRes.status,
        fileRes.url ?? '',
        errBody,
        fileLocation,
      ),
    };
  }

  if (
    LOGIN_URL_PATTERN.test(fileRes.url ?? '') ||
    rawContentType.includes('text/html') ||
    rawContentType.includes('application/json') ||
    rawContentType.includes('text/xml') ||
    rawContentType.includes('application/xml')
  ) {
    const errBody = await fileRes.text();
    return {
      ok: false,
      code: 'UPSTREAM_INVALID_FILE',
      message: `Upstream returned non-Excel response (${rawContentType || 'login-redirect'}): ${sanitizeErrorSnippet(errBody, secrets, 150)}`,
      sessionExpired:
        isUpstreamSessionExpiredSignal(fileRes.status, fileRes.url ?? '', errBody, fileLocation) ||
        (Boolean(options.existingSession) && rawContentType.includes('text/html')),
    };
  }

  updateSessionCookies(session, fileRes);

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
    session,
  };
}

export interface CreateMophSessionOptions {
  pid: string;
  password: string;
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  /** When the caller stops waiting (epoch ms). Default: only the timeout of each call. */
  deadlineAt?: number;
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
  return loginToMoph(options.pid, options.password, fetchFn, retryDelayMs, options.deadlineAt);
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
  | { ok: false; code: 'UPSTREAM_PERSONAL_LIST_FAILED'; message: string; sessionExpired?: boolean }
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

  const bodyText = await res.text();
  const listLocation = res.headers.get('location') ?? '';
  if (res.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_LIST_FAILED',
      message: `Upstream fetch_personal HTTP ${res.status}: ${sanitizeErrorSnippet(bodyText, secrets)}`,
      sessionExpired: isUpstreamSessionExpiredSignal(
        res.status,
        res.url ?? '',
        bodyText,
        listLocation,
      ),
    };
  }

  try {
    const parsedJson = JSON.parse(bodyText);
    const page = await parsePersonalListResponse(parsedJson);
    updateSessionCookies(options.session, res);
    return { ok: true, page };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const looksLikeHtml = /^\s*</.test(bodyText);
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_LIST_FAILED',
      message: `Upstream fetch_personal invalid JSON: ${sanitizeErrorSnippet(msg, secrets)}`,
      sessionExpired:
        isUpstreamSessionExpiredSignal(res.status, res.url ?? '', bodyText, listLocation) ||
        looksLikeHtml,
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

export async function fetchPersonalModalDetail(options: FetchPersonalModalDetailOptions): Promise<
  | { ok: true; detail: ParsedPersonalModalDetail; rotatedCookies: Record<string, string> }
  | {
      ok: false;
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED';
      message: string;
      sessionExpired?: boolean;
    }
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

  const html = await res.text();
  const modalLocation = res.headers.get('location') ?? '';
  if (res.status !== 200) {
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
      message: `Upstream modalPersonal HTTP ${res.status} for id=${options.personalId}`,
      sessionExpired: isUpstreamSessionExpiredSignal(
        res.status,
        res.url ?? '',
        html,
        modalLocation,
      ),
    };
  }

  try {
    const detail = await parsePersonalModalHtml(html, options.personalId);
    if (detail.personalId !== options.personalId) {
      return {
        ok: false,
        code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
        message: `Upstream modalPersonal returned another person for id=${options.personalId}`,
      };
    }
    return { ok: true, detail, rotatedCookies: extractCookiesFromResponse(res) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const looksLikeUnexpectedHtml =
      /<html|<form|<script/i.test(html) &&
      !html.includes('id="formPersonal"') &&
      !html.includes('id="myForm"');
    return {
      ok: false,
      code: 'UPSTREAM_PERSONAL_DETAIL_FAILED',
      message: `Upstream modalPersonal parse error for id=${options.personalId}: ${sanitizeErrorSnippet(msg, secrets)}`,
      sessionExpired:
        isUpstreamSessionExpiredSignal(res.status, res.url ?? '', html, modalLocation) ||
        looksLikeUnexpectedHtml,
    };
  }
}
