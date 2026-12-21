import { describe, expect, it } from 'vitest';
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

  it('retries GET /main/generate_excel on transient Cloudflare HTTP 522 without re-running login or export', async () => {
    let downloadAttempts = 0;
    let exportCalls = 0;
    const fakeXlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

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
        exportCalls += 1;
        return makeMultiCookieResponse(
          '{"filePath":"ncds_2570.xlsx","fileName":"ncds_2570.xlsx"}',
          200,
          {},
        );
      }
      downloadAttempts += 1;
      if (downloadAttempts === 1) {
        return makeMultiCookieResponse('error code: 522', 522, { 'Content-Type': 'text/plain' });
      }
      return makeMultiCookieResponse(fakeXlsxBytes, 200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    };

    const result = await fetchModuleRawExcel({
      moduleKey: 'NCDS',
      budgetYear: '2570',
      pid: '1234567890123',
      password: 'synthetic-password',
      fetchFn: mockFetch,
      downloadDelayMs: 0,
      retryDelayMs: 0,
    });

    expect(result.ok).toBe(true);
    expect(exportCalls).toBe(1);
    expect(downloadAttempts).toBe(2);
  });
});
