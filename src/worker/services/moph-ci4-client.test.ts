import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appendCsrfToPayload,
  buildCookieHeader,
  CSRF_COOKIE_NAME,
  CSRF_FIELD_NAME,
  extractCookiesFromResponse,
  extractCsrfFromRefreshBody,
  extractLoginCsrfFields,
  fetchModuleRawExcel,
  getSessionCookieValue,
  sanitizeUpstreamFileName,
  updateSessionCookies,
  type MophSession,
} from './moph-ci4-client';

function makeMultiCookieResponse(
  body: BodyInit | null,
  status: number,
  headersObj: Record<string, string>,
  setCookies: string[] = [],
): Response {
  const headers = new Headers(headersObj);
  for (const cookie of setCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(body, { status, headers });
}

describe('moph-ci4-client pure helpers', () => {
  it('resolves session cookie priority: 3doctor_ci4_session > ci_session > *session*', () => {
    expect(
      getSessionCookieValue({
        other_session: 'other-1',
        ci_session: 'ci3-1',
        '3doctor_ci4_session': 'ci4-1',
      }),
    ).toBe('ci4-1');

    expect(
      getSessionCookieValue({
        other_session: 'other-1',
        ci_session: 'ci3-1',
      }),
    ).toBe('ci3-1');

    expect(
      getSessionCookieValue({
        custom_Session_id: 'fallback-1',
      }),
    ).toBe('fallback-1');

    expect(getSessionCookieValue({ foo: 'bar' })).toBe('');
    expect(getSessionCookieValue(null)).toBe('');
  });

  it('extracts login CSRF hidden inputs regardless of attribute order and falls back to cookie', () => {
    const html = `
      <form>
        <input type="hidden" name="csrf_token" value="tok-a" />
        <input value="tok-b" type="hidden" name='csrf_test_name'>
        <input type="text" name="pid" value="" />
      </form>
    `;
    expect(extractLoginCsrfFields(html, {})).toEqual({
      csrf_token: 'tok-a',
      csrf_test_name: 'tok-b',
    });

    // Cookie fallback when csrf_test_name input is absent
    expect(
      extractLoginCsrfFields('<input name="csrf_token" value="tok-a">', {
        [CSRF_COOKIE_NAME]: 'cookie-tok-1',
      }),
    ).toEqual({
      csrf_token: 'tok-a',
      [CSRF_FIELD_NAME]: 'cookie-tok-1',
    });

    // Does not span across adjacent input tags
    expect(
      extractLoginCsrfFields('<input name="csrf_test_name"><input name="other" value="leak">', {}),
    ).toEqual({});
  });

  it('extracts multiple Set-Cookie headers and rotates session cookies', () => {
    const res = makeMultiCookieResponse('ok', 200, {}, [
      '3doctor_ci4_session=sess-2; Path=/; HttpOnly; SameSite=Lax',
      `${CSRF_COOKIE_NAME}=csrf-2; Path=/; Secure`,
    ]);

    expect(extractCookiesFromResponse(res)).toEqual({
      '3doctor_ci4_session': 'sess-2',
      [CSRF_COOKIE_NAME]: 'csrf-2',
    });

    const session: MophSession = {
      ciSession: 'sess-1',
      csrfCookie: 'csrf-1',
      allCookies: { '3doctor_ci4_session': 'sess-1', [CSRF_COOKIE_NAME]: 'csrf-1' },
    };
    updateSessionCookies(session, res);
    expect(session.ciSession).toBe('sess-2');
    expect(session.csrfCookie).toBe('csrf-2');
    expect(buildCookieHeader(session.allCookies)).toBe(
      `3doctor_ci4_session=sess-2; ${CSRF_COOKIE_NAME}=csrf-2`,
    );
  });

  it('parses CSRF refresh body formats and rejects HTML error pages', () => {
    expect(extractCsrfFromRefreshBody('{"csrf_test_name":"abc1234567890def"}')).toBe(
      'abc1234567890def',
    );
    expect(extractCsrfFromRefreshBody('{"data":{"csrf_hash":"nested9876543210"}}')).toBe(
      'nested9876543210',
    );
    expect(extractCsrfFromRefreshBody('0123456789abcdef0123456789abcdef')).toBe(
      '0123456789abcdef0123456789abcdef',
    );
    expect(extractCsrfFromRefreshBody('<html><body>500 Error</body></html>')).toBe('');
  });

  it('appends or replaces CSRF field in URL-encoded payload', () => {
    expect(appendCsrfToPayload('a=1&b=2', 'tok+1')).toBe('a=1&b=2&csrf_test_name=tok%2B1');
    expect(appendCsrfToPayload('a=1&csrf_test_name=old&b=2', 'newtok')).toBe(
      'a=1&csrf_test_name=newtok&b=2',
    );
  });

  it('sanitizes upstream filename header values against CRLF and non-ASCII', () => {
    expect(sanitizeUpstreamFileName('export_ncds_2569.xlsx')).toBe('export_ncds_2569.xlsx');
    expect(sanitizeUpstreamFileName('bad\r\nX-Injected: 1.xlsx')).not.toContain('\r');
    expect(sanitizeUpstreamFileName('bad\r\nX-Injected: 1.xlsx')).not.toContain('\n');
    expect(sanitizeUpstreamFileName('../รายงาน 2569.xlsx')).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe('fetchModuleRawExcel (mocked CI4 CSRF rotation & streaming download)', () => {
  it('executes full CI4 login, CSRF refresh, Set-Cookie rotation, dynamic budgetYear param, and binary stream', async () => {
    const calls: Array<{ url: string; method: string; cookie: string; body: string }> = [];
    const fakeXlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : '';
      calls.push({ url, method, cookie: headers.get('Cookie') ?? '', body });

      if (url.endsWith('/main/login') && method === 'GET') {
        return makeMultiCookieResponse(
          '<form><input type="hidden" name="csrf_test_name" value="login-csrf-1" /></form>',
          200,
          { 'Content-Type': 'text/html; charset=utf-8' },
          [
            '3doctor_ci4_session=prelogin-sess; Path=/; HttpOnly',
            `${CSRF_COOKIE_NAME}=login-csrf-1; Path=/`,
          ],
        );
      }

      if (url.endsWith('/main/checkLogin') && method === 'POST') {
        return makeMultiCookieResponse(
          JSON.stringify({ status: true }),
          200,
          { 'Content-Type': 'application/json' },
          [
            '3doctor_ci4_session=authed-sess-1; Path=/; HttpOnly',
            `${CSRF_COOKIE_NAME}=postlogin-csrf-2; Path=/`,
          ],
        );
      }

      if (url.endsWith('/main/csrf/refresh') && method === 'GET') {
        return makeMultiCookieResponse(
          JSON.stringify({ csrf_test_name: 'refreshed-csrf-3' }),
          200,
          { 'Content-Type': 'application/json' },
          [
            '3doctor_ci4_session=authed-sess-2; Path=/; HttpOnly',
            `${CSRF_COOKIE_NAME}=refreshed-csrf-3; Path=/`,
          ],
        );
      }

      if (url.endsWith('/main/export-elderly-success') && method === 'POST') {
        return makeMultiCookieResponse(
          JSON.stringify({
            filePath: '/tmp/exports/elderly_ok_2570.xlsx',
            fileName: 'elderly_ok_2570.xlsx',
          }),
          200,
          { 'Content-Type': 'application/json' },
          [
            '3doctor_ci4_session=authed-sess-3; Path=/; HttpOnly',
            `${CSRF_COOKIE_NAME}=afterexport-csrf-4; Path=/`,
          ],
        );
      }

      if (url.includes('/main/generate_excel?download=1&file=') && method === 'GET') {
        return makeMultiCookieResponse(
          fakeXlsxBytes,
          200,
          {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
          ['3doctor_ci4_session=authed-sess-4; Path=/; HttpOnly'],
        );
      }

      throw new Error(`Unexpected upstream URL: ${method} ${url}`);
    };

    const result = await fetchModuleRawExcel({
      moduleKey: 'ELDERLY_OK',
      budgetYear: '2570',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.fileName).toBe('elderly_ok_2570.xlsx');
    expect(result.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    const downloaded = new Uint8Array(await new Response(result.stream).arrayBuffer());
    expect(downloaded).toEqual(fakeXlsxBytes);

    // Verify exact 5-step sequence + Set-Cookie rotation + bgYear=2570 + csrf_test_name
    expect(calls).toHaveLength(5);
    expect(calls[1]?.cookie).toContain('3doctor_ci4_session=prelogin-sess');
    expect(calls[1]?.body).toContain('csrf_test_name=login-csrf-1');
    expect(calls[2]?.cookie).toContain('3doctor_ci4_session=authed-sess-1');
    expect(calls[3]?.cookie).toContain('3doctor_ci4_session=authed-sess-2');
    expect(calls[3]?.body).toContain('bgYear=2570');
    expect(calls[3]?.body).toContain('csrf_test_name=refreshed-csrf-3');
    expect(calls[4]?.cookie).toContain('3doctor_ci4_session=authed-sess-3');
    expect(calls[4]?.url).toContain(encodeURIComponent('/tmp/exports/elderly_ok_2570.xlsx'));
  });

  it('uses report_budget=<year> for NCDS and CARB exports', async () => {
    const exportBodies: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/main/login')) {
        return makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {}, [
          '3doctor_ci4_session=s1; Path=/',
        ]);
      }
      if (url.endsWith('/main/checkLogin')) {
        return makeMultiCookieResponse('{"status":true}', 200, {}, [
          '3doctor_ci4_session=s2; Path=/',
        ]);
      }
      if (url.endsWith('/main/csrf/refresh')) {
        return makeMultiCookieResponse('{"csrf_test_name":"c2"}', 200, {}, [
          `${CSRF_COOKIE_NAME}=c2; Path=/`,
        ]);
      }
      if (url.includes('/main/export-')) {
        exportBodies.push(typeof init?.body === 'string' ? init.body : '');
        return makeMultiCookieResponse('{"filePath":"f.xlsx","fileName":"f.xlsx"}', 200, {});
      }
      return makeMultiCookieResponse(new Uint8Array([0x50, 0x4b]), 200, {
        'Content-Type': 'application/octet-stream',
      });
    };

    const ncdsRes = await fetchModuleRawExcel({
      moduleKey: 'NCDS',
      budgetYear: '2570',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
    });
    const carbRes = await fetchModuleRawExcel({
      moduleKey: 'CARB',
      budgetYear: '2570',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
    });

    expect(ncdsRes.ok).toBe(true);
    expect(carbRes.ok).toBe(true);
    expect(exportBodies[0]).toContain('report_budget=2570');
    expect(exportBodies[0]).toContain('csrf_test_name=c2');
    expect(exportBodies[1]).toContain('report_budget=2570');
    expect(exportBodies[1]).toContain('csrf_test_name=c2');
  });

  it('rejects HTML error response from generate_excel and masks PII in error messages', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/main/login')) {
        return makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {}, [
          '3doctor_ci4_session=s1; Path=/',
        ]);
      }
      if (url.endsWith('/main/checkLogin')) {
        return makeMultiCookieResponse('{"status":true}', 200, {}, [
          '3doctor_ci4_session=s2; Path=/',
        ]);
      }
      if (url.endsWith('/main/csrf/refresh')) {
        return makeMultiCookieResponse('{"csrf_test_name":"c2"}', 200, {});
      }
      if (url.includes('/main/export-')) {
        return makeMultiCookieResponse('{"filePath":"f.xlsx","fileName":"f.xlsx"}', 200, {});
      }
      return makeMultiCookieResponse(
        '<html><body>Session expired for 1234567890123 phone 0812345678</body></html>',
        200,
        { 'Content-Type': 'text/html; charset=utf-8' },
      );
    };

    const result = await fetchModuleRawExcel({
      moduleKey: 'NCDS',
      budgetYear: '2569',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('UPSTREAM_INVALID_FILE');
    expect(result.message).not.toContain('1234567890123');
    expect(result.message).not.toContain('0812345678');
    expect(result.message).not.toContain('synthetic-password');
  });

  it('fails closed when upstream rejects login credentials without leaking PID/password', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/main/login')) {
        return makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {}, [
          '3doctor_ci4_session=s1; Path=/',
        ]);
      }
      return makeMultiCookieResponse(
        JSON.stringify({ status: false, message: 'Invalid login for 1234567890123' }),
        200,
        { 'Content-Type': 'application/json' },
      );
    };

    const result = await fetchModuleRawExcel({
      moduleKey: 'NCDS',
      budgetYear: '2569',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('UPSTREAM_LOGIN_FAILED');
    expect(result.message).not.toContain('1234567890123');
    expect(result.message).not.toContain('synthetic-password');
  });
});

/** The elderly files carry the day only, so a second export of the day has the same name. */
const SOURCE_FILE = '3DOCTOR_ELDERLY_SCREENSUCCESS_20261230.xlsx';

/** The source on a bad day: it makes the file, then the first downloads get no answer. */
function makeSource(options: {
  failedDownloads: number;
  onExport?: () => void;
  onDownload?: (url: URL, init: RequestInit | undefined) => void;
}) {
  let exports = 0;
  let downloads = 0;
  const fetchFn: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith('/main/csrf/refresh')) {
      return makeMultiCookieResponse('{"csrf_test_name":"c2"}', 200, {});
    }
    if (url.pathname.includes('/main/export-')) {
      exports += 1;
      options.onExport?.();
      return makeMultiCookieResponse(
        JSON.stringify({ filePath: SOURCE_FILE, fileName: SOURCE_FILE }),
        200,
        {},
      );
    }
    downloads += 1;
    options.onDownload?.(url, init);
    if (downloads <= options.failedDownloads) {
      return makeMultiCookieResponse('error code: 522', 522, {
        'Content-Type': 'text/plain',
        'CF-Ray': `synthetic-ray-${downloads}`,
      });
    }
    return makeMultiCookieResponse(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  };
  return { fetchFn, exportCount: () => exports };
}

const SIGNED_IN: MophSession = {
  ciSession: 'synthetic-session',
  csrfCookie: 'c1',
  allCookies: { '3doctor_ci4_session': 'synthetic-session', csrf_cookie_name: 'c1' },
};

describe('download of the source file when the source does not answer (#233)', () => {
  const request = {
    moduleKey: 'NCDS',
    budgetYear: '2570',
    pid: '1234567890123',
    password: 'synthetic-password',
    existingSession: SIGNED_IN,
  } as const;

  it('asks for the same file at another URL after a 522, without a new export', async () => {
    const urls: URL[] = [];
    const source = makeSource({ failedDownloads: 2, onDownload: (url) => urls.push(url) });

    const result = await fetchModuleRawExcel({
      ...request,
      moduleKey: 'ELDERLY_OK',
      fetchFn: source.fetchFn,
    });

    expect(result.ok).toBe(true);
    expect(new Set(urls.map((url) => url.href)).size).toBe(3);
    expect(urls.map((url) => url.searchParams.get('file'))).toEqual(Array(3).fill(SOURCE_FILE));
    // A first attempt goes out as the page of the source sends it
    expect(urls[0]?.search).toBe(`?download=1&file=${SOURCE_FILE}`);
    expect(source.exportCount()).toBe(1);
  });

  it('downloads past the cache of Cloudflare, which may leave from outside Thailand', async () => {
    const inits: (RequestInit | undefined)[] = [];
    const source = makeSource({ failedDownloads: 0, onDownload: (_url, init) => inits.push(init) });

    await fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });

    expect(inits).toHaveLength(1);
    expect(inits[0]?.cache).toBe('no-store');
  });

  it('still reports a 522 when the attempts after it get no answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 30, 1, 0, 0) });
    try {
      const source = makeSource({
        failedDownloads: 1,
        onExport: () => vi.setSystemTime(Date.now() + 17_000),
      });
      let downloads = 0;
      const fetchFn: typeof fetch = async (input, init) => {
        const url = String(input);
        if (url.includes('/main/generate_excel')) {
          downloads += 1;
          vi.setSystemTime(Date.now() + 9_000);
          if (downloads > 1) throw new DOMException('timed out', 'TimeoutError');
        }
        return source.fetchFn(input, init);
      };

      const result = await fetchModuleRawExcel({ ...request, moduleKey: 'ELDERLY_OK', fetchFn });

      expect(downloads).toBe(3);
      expect(result).toMatchObject({
        ok: false,
        message: 'Upstream Excel download HTTP 522: error code: 522',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  describe('when a download hangs without any answer, as on 2026-12-31', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    /** Each download answers after its delay in ms, unless the Worker gives it up before. */
    function makeSlowSource(delays: number[], exportMs = 0, failedDownloads = 0) {
      const source = makeSource({ failedDownloads });
      const signals: (AbortSignal | null | undefined)[] = [];
      const fetchFn: typeof fetch = async (input, init) => {
        const isDownload = String(input).includes('/main/generate_excel');
        if (isDownload) signals.push(init?.signal);
        const delay = isDownload
          ? (delays[signals.length - 1] ?? 0)
          : String(input).includes('/main/export-')
            ? exportMs
            : 0;
        await new Promise<void>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          if (delay === 0) resolve();
          else if (delay !== Infinity) setTimeout(resolve, delay);
        });
        return source.fetchFn(input, init);
      };
      return { fetchFn, signals };
    }

    it('gives it up after 10 s and gets the file from the next attempt', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const source = makeSlowSource([Infinity, 0]);
        const pending = fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });
        await vi.advanceTimersByTimeAsync(10_000);

        expect(source.signals).toHaveLength(2);
        expect((await pending).ok).toBe(true);
        expect(log).toHaveBeenCalledWith(
          expect.objectContaining({
            step: 'download',
            attempt: 1,
            error: 'TimeoutError',
            ms: 10_000,
          }),
        );
      } finally {
        log.mockRestore();
      }
    });

    it('leaves the last attempt the rest of the time', async () => {
      const source = makeSlowSource([Infinity, Infinity, 25_000]);
      const pending = fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });
      await vi.advanceTimersByTimeAsync(45_000);

      expect(source.signals).toHaveLength(3);
      expect((await pending).ok).toBe(true);
    });

    it('does not give up a download when no time is left for another one', async () => {
      const source = makeSlowSource([15_000], 36_000);
      const pending = fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });
      await vi.advanceTimersByTimeAsync(51_000);

      expect(source.signals).toHaveLength(1);
      expect((await pending).ok).toBe(true);
    });

    it('tries again also when the timer fires a little late', async () => {
      const source = makeSlowSource([Infinity, 0], 35_000);
      const pending = fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });
      await vi.advanceTimersByTimeAsync(35_000);
      vi.setSystemTime(Date.now() + 5);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(source.signals).toHaveLength(2);
      expect((await pending).ok).toBe(true);
    });

    it('answers with the 522 of the last attempt before the sync runner stops at 60 s', async () => {
      const startedAt = Date.now();
      // Cloudflare waits 19 s for the source to accept a connection
      const source = makeSlowSource([Infinity, Infinity, 19_000], 8_000, Infinity);
      const pending = fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });
      const answeredAt = pending.then(() => Date.now());
      await vi.advanceTimersByTimeAsync(55_000);

      expect((await answeredAt) - startedAt).toBe(47_000);
      expect(await pending).toMatchObject({
        ok: false,
        code: 'UPSTREAM_DOWNLOAD_FAILED',
        message: 'Upstream Excel download HTTP 522: error code: 522',
      });
    });

    it('does not cut a file whose answer has begun', async () => {
      const source = makeSlowSource([0]);
      expect((await fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn })).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(20_000);

      expect(source.signals[0]?.aborted).toBe(false);
    });
  });

  it.each([
    ['login page', '/main/login', { ok: false, code: 'UPSTREAM_LOGIN_FAILED' }],
    ['login', '/main/checkLogin', { ok: false, code: 'UPSTREAM_LOGIN_FAILED' }],
    // Without a new token the export goes on with the one of the login
    ['CSRF refresh', '/main/csrf/refresh', {}],
    ['export', '/main/export-osm-ncds', { ok: false, code: 'UPSTREAM_EXPORT_FAILED' }],
    ['download', '/main/generate_excel', { ok: false, code: 'UPSTREAM_DOWNLOAD_FAILED' }],
  ])(
    'stops a %s that never answers when the time of the request is over',
    async (_, path, expected) => {
      const source = makeSource({ failedDownloads: 0 });
      const answer: typeof fetch = async (input, init) => {
        if (String(input).endsWith('/main/login')) {
          return makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {}, [
            '3doctor_ci4_session=s1; Path=/',
          ]);
        }
        if (String(input).endsWith('/main/checkLogin')) {
          return makeMultiCookieResponse('{"status":true}', 200, {});
        }
        return source.fetchFn(input, init);
      };
      const fetchFn: typeof fetch = (input, init) =>
        init?.signal?.aborted
          ? Promise.reject(init.signal.reason)
          : new URL(String(input)).pathname === path
            ? new Promise((_resolve, reject) => {
                init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
              })
            : answer(input, init);

      const result = await fetchModuleRawExcel({
        ...request,
        existingSession: undefined,
        fetchFn,
        deadlineAt: Date.now() + 200,
      });

      expect(result).toMatchObject(expected);
    },
  );

  it('logs the step, status, duration and ray of every attempt, and nothing that is private', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 30, 1, 0, 0) });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const source = makeSource({
        failedDownloads: 1,
        onDownload: () => vi.setSystemTime(Date.now() + 9_000),
      });

      await fetchModuleRawExcel({ ...request, fetchFn: source.fetchFn });

      const base = { event: 'upstream', moduleKey: 'NCDS', attempt: 1, cacheStatus: null };
      expect(log.mock.calls.map(([entry]) => entry)).toEqual([
        { ...base, step: 'csrf', status: 200, ms: 0, cfRay: null },
        { ...base, step: 'export', status: 200, ms: 0, cfRay: null },
        { ...base, step: 'download', status: 522, ms: 9_000, cfRay: 'synthetic-ray-1' },
        { ...base, step: 'download', attempt: 2, status: 200, ms: 9_000, cfRay: null },
      ]);
    } finally {
      log.mockRestore();
      vi.useRealTimers();
    }
  });

  it('logs a call that got no answer by the name of the error only', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const source = makeSource({ failedDownloads: 0 });
      const fetchFn: typeof fetch = async (input, init) => {
        if (String(input).includes('/main/export-')) {
          throw new TypeError(`cannot reach ${String(input)} with synthetic-session`);
        }
        return source.fetchFn(input, init);
      };

      await fetchModuleRawExcel({ ...request, fetchFn });

      expect(log).toHaveBeenLastCalledWith(
        expect.objectContaining({ step: 'export', attempt: 1, error: 'TypeError' }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/synthetic-session|cannot reach|https?:/);
    } finally {
      log.mockRestore();
    }
  });

  it('logs both steps of a login without the account', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const fetchFn: typeof fetch = async (input) =>
        String(input).endsWith('/main/login')
          ? makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {})
          : makeMultiCookieResponse('error code: 522', 522, {});

      await fetchModuleRawExcel({ ...request, existingSession: undefined, fetchFn });

      expect(log.mock.calls.map(([entry]) => [entry.step, entry.status])).toEqual([
        ['login-page', 200],
        ['login', 522],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/1234567890123|synthetic-password/);
    } finally {
      log.mockRestore();
    }
  });
});
