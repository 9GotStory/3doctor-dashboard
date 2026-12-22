import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { isUpstreamSessionExpiredSignal } from '../services/moph-ci4-client';
import { clearCachedMophSession } from '../services/moph-session-cache';
import type { WorkerBindings } from '../types';

const FIXED_NOW_MS = Date.UTC(2026, 11, 22, 10, 0, 0);
const TEST_PII_KEY = '01'.repeat(32);
const TEST_RUNNER_TOKEN = 'synthetic-session-reuse-runner-token';

function buildEnv(overrides: Partial<WorkerBindings> = {}): WorkerBindings {
  return {
    ...env,
    LOGIN_PID: 'synthetic-pid',
    LOGIN_PASSWORD: 'synthetic-password',
    SYNC_RUNNER_TOKEN: TEST_RUNNER_TOKEN,
    PERSONAL_PII_KEY: TEST_PII_KEY,
    ...overrides,
  };
}

describe('MOPH upstream session reuse & auto re-login (#24)', () => {
  it('reuses ONE upstream login across all 4 sequential /api/sync/fetch-raw module exports', async () => {
    await clearCachedMophSession(env.DB);

    let loginPostCount = 0;
    const seenExportCookies: string[] = [];

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const cookieHeader = headers.get('cookie') ?? '';

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=initial-sess; Path=/' },
        });
      }

      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=authed-sess-${loginPostCount}; Path=/, csrf_cookie_name=csrf-0; Path=/`,
          },
        });
      }

      if (url.includes('/main/csrf/refresh')) {
        return new Response(JSON.stringify({ csrf_test_name: 'rotated-csrf' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': 'csrf_cookie_name=rotated-csrf; Path=/',
          },
        });
      }

      if (url.includes('/main/export-')) {
        seenExportCookies.push(cookieHeader);
        return new Response(JSON.stringify({ filePath: 'tmp/export.xlsx', fileName: 'out.xlsx' }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `csrf_cookie_name=post-csrf-${seenExportCookies.length}; Path=/`,
          },
        });
      }

      if (url.includes('/main/generate_excel')) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        });
      }

      return new Response('Unexpected URL', { status: 500 });
    }) as typeof fetch;

    let clockMs = FIXED_NOW_MS;
    const app = createApp({ fetchFn: mockFetch, now: () => clockMs });
    const testEnv = buildEnv();

    for (const moduleKey of ['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'] as const) {
      clockMs += 5_000;
      const res = await app.request(
        '/api/sync/fetch-raw',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
          },
          body: JSON.stringify({ moduleKey, budgetYear: '2569' }),
        },
        testEnv,
      );
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }

    // All 4 modules must share ONE login
    expect(loginPostCount).toBe(1);
    expect(seenExportCookies).toHaveLength(4);
    for (const cookie of seenExportCookies) {
      expect(cookie).toContain('3doctor_ci4_session=authed-sess-1');
    }
  });

  it('automatically invalidates cache, re-logins once, and succeeds when cached session expires upstream', async () => {
    await clearCachedMophSession(env.DB);

    let loginPostCount = 0;
    let exportCalls = 0;

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const cookieHeader = headers.get('cookie') ?? '';

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-sess; Path=/' },
        });
      }

      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=sess-${loginPostCount}; Path=/`,
          },
        });
      }

      if (url.includes('/main/csrf/refresh')) {
        return new Response(JSON.stringify({ csrf_test_name: 'fresh-csrf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/main/export-')) {
        exportCalls += 1;
        // Simulate upstream expiring sess-1 on the second module call
        if (exportCalls === 2 && cookieHeader.includes('3doctor_ci4_session=sess-1')) {
          return new Response(
            '<html><form action="/main/checkLogin"><input name="pid"><input name="password"></form></html>',
            { status: 200, headers: { 'Content-Type': 'text/html' } },
          );
        }
        return new Response(JSON.stringify({ filePath: 'tmp/ok.xlsx', fileName: 'ok.xlsx' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/main/generate_excel')) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        });
      }

      return new Response('Unexpected URL', { status: 500 });
    }) as typeof fetch;

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });
    const testEnv = buildEnv();

    // First call logs in (sess-1) and caches it
    const res1 = await app.request(
      '/api/sync/fetch-raw',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2569' }),
      },
      testEnv,
    );
    expect(res1.status).toBe(200);
    await res1.arrayBuffer();
    expect(loginPostCount).toBe(1);

    // Second call uses cached sess-1 -> gets HTML login page -> auto re-logins (sess-2) -> succeeds
    const res2 = await app.request(
      '/api/sync/fetch-raw',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ moduleKey: 'CARB', budgetYear: '2569' }),
      },
      testEnv,
    );
    expect(res2.status).toBe(200);
    await res2.arrayBuffer();
    expect(loginPostCount).toBe(2);
  });

  it('reuses ONE upstream login across multiple Personal Registry list and detail batches', async () => {
    await clearCachedMophSession(env.DB);
    await env.DB.prepare('DELETE FROM personal_records').run();

    let loginPostCount = 0;

    const rows = [
      [
        '<div class="psn-cell-cid">1-2345-6789X-XX-X</div>',
        'นาง',
        'ทด**',
        'หนึ**',
        'บ้านกลาง',
        'สอง',
        'แพร่',
        '<button data-id="910001" data-cid="1234567890123">รายละเอียด</button>',
        '<span>ดำเนินการแล้ว</span>',
        '<button data-id="910001" data-cid="1234567890123">ลบ</button>',
      ],
    ];

    const modalHtml = `<div id="formPersonal"><form id="myForm">
      <input type="hidden" name="no" value="910001">
      <input type="hidden" name="inputCid" value="1234567890123">
      <input type="text" name="hospcode" value="GA0000588">
      <select name="prename"><option value="005" selected>นาง</option></select>
      <input type="text" name="inputName" value="ทดสอบ">
      <input type="text" name="inputLastName" value="หนึ่ง">
      <select name="sex"><option value="2" selected>หญิง</option></select>
      <select name="select_tb"><option value="540602-บ้านกลาง" selected>บ้านกลาง</option></select>
    </form></div>`;

    const mockFetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-psn; Path=/' },
        });
      }
      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=psn-sess-${loginPostCount}; Path=/`,
          },
        });
      }
      if (url.includes('/main/PersonalController/fetch_personal')) {
        return new Response(
          JSON.stringify({ draw: '1', recordsTotal: 1, recordsFiltered: 1, data: rows }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/main/PersonalController/modalPersonal')) {
        return new Response(modalHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Unexpected', { status: 500 });
    }) as typeof fetch;

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });
    const testEnv = buildEnv();

    // Batch 1: Stage 1 list sync
    const listRes = await app.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 1, fullScan: false }),
      },
      testEnv,
    );
    expect(listRes.status).toBe(200);

    // Batch 2: Stage 2 detail sync -> must reuse the cached session (0 additional logins!)
    const detailRes = await app.request(
      '/api/sync/personal/sync-detail-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxModals: 5 }),
      },
      testEnv,
    );
    expect(detailRes.status).toBe(200);

    expect(loginPostCount).toBe(1);
  });

  it('auto re-logins once when cached session expires during /api/sync/personal/sync-list-batch', async () => {
    await clearCachedMophSession(env.DB);
    await env.DB.prepare('DELETE FROM personal_records').run();

    let loginPostCount = 0;
    let listCalls = 0;

    const rows = [
      [
        '<div class="psn-cell-cid">1-2345-6789X-XX-X</div>',
        'นาง',
        'ทด**',
        'หนึ**',
        'บ้านกลาง',
        'สอง',
        'แพร่',
        '<button data-id="910002" data-cid="1234567890123">รายละเอียด</button>',
        '<span>ดำเนินการแล้ว</span>',
        '<button data-id="910002" data-cid="1234567890123">ลบ</button>',
      ],
    ];

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const cookieHeader = new Headers(init?.headers).get('cookie') ?? '';

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-psn-exp; Path=/' },
        });
      }
      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=psn-exp-sess-${loginPostCount}; Path=/`,
          },
        });
      }
      if (url.includes('/main/PersonalController/fetch_personal')) {
        listCalls += 1;
        if (listCalls === 2 && cookieHeader.includes('3doctor_ci4_session=psn-exp-sess-1')) {
          return new Response(
            '<html><form action="/main/checkLogin"><input name="pid"><input name="password"></form></html>',
            { status: 200, headers: { 'Content-Type': 'text/html' } },
          );
        }
        return new Response(
          JSON.stringify({ draw: '1', recordsTotal: 1, recordsFiltered: 1, data: rows }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Unexpected', { status: 500 });
    }) as typeof fetch;

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });
    const testEnv = buildEnv();

    // First call logs in and caches psn-exp-sess-1
    const res1 = await app.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 1, fullScan: false }),
      },
      testEnv,
    );
    expect(res1.status).toBe(200);
    expect(loginPostCount).toBe(1);

    // Second call uses cached session -> gets login HTML -> auto re-logins once -> succeeds
    const res2 = await app.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 1, fullScan: false }),
      },
      testEnv,
    );
    expect(res2.status).toBe(200);
    expect(loginPostCount).toBe(2);
  });

  it('falls back gracefully to uncached login on /api/sync/fetch-raw when PERSONAL_PII_KEY is omitted', async () => {
    await clearCachedMophSession(env.DB);

    let loginPostCount = 0;

    const mockFetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-nocache; Path=/' },
        });
      }
      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=nocache-${loginPostCount}; Path=/`,
          },
        });
      }
      if (url.includes('/main/csrf/refresh')) {
        return new Response(JSON.stringify({ csrf_test_name: 'csrf-ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/main/export-')) {
        return new Response(JSON.stringify({ filePath: 'tmp/a.xlsx', fileName: 'a.xlsx' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/main/generate_excel')) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        });
      }
      return new Response('Unexpected', { status: 500 });
    }) as typeof fetch;

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });
    const testEnv = buildEnv({ PERSONAL_PII_KEY: '' });

    for (const moduleKey of ['NCDS', 'CARB'] as const) {
      const res = await app.request(
        '/api/sync/fetch-raw',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
          },
          body: JSON.stringify({ moduleKey, budgetYear: '2569' }),
        },
        testEnv,
      );
      expect(res.status).toBe(200);
      await res.arrayBuffer();
    }

    expect(loginPostCount).toBe(2);
    const cachedRow = await env.DB.prepare(
      'SELECT id FROM moph_upstream_session WHERE id = 1',
    ).first();
    expect(cachedRow).toBeNull();
  });

  it('detects all upstream expired-session signals (401, 403, /login redirect, 302 Location, login HTML) without false positives on 500', () => {
    expect(isUpstreamSessionExpiredSignal(401, '', '')).toBe(true);
    expect(isUpstreamSessionExpiredSignal(403, '', '')).toBe(true);
    expect(
      isUpstreamSessionExpiredSignal(200, 'https://3doctor.hss.moph.go.th/main/login', ''),
    ).toBe(true);
    expect(
      isUpstreamSessionExpiredSignal(302, '', '', 'https://3doctor.hss.moph.go.th/main/login'),
    ).toBe(true);
    expect(
      isUpstreamSessionExpiredSignal(
        200,
        '',
        '<form action="/main/checkLogin"><input name="pid"><input name="password"></form>',
      ),
    ).toBe(true);
    expect(
      isUpstreamSessionExpiredSignal(500, 'https://3doctor.hss.moph.go.th/main/export', 'err'),
    ).toBe(false);
  });

  it('short-circuits on 401 during /main/csrf/refresh, auto re-logins once, and completes export cleanly', async () => {
    await clearCachedMophSession(env.DB);

    let loginPostCount = 0;
    let exportCalls = 0;

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const cookieHeader = new Headers(init?.headers).get('cookie') ?? '';

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-csrf-exp; Path=/' },
        });
      }
      if (url.includes('/main/checkLogin')) {
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=csrf-exp-sess-${loginPostCount}; Path=/`,
          },
        });
      }
      if (url.includes('/main/csrf/refresh')) {
        if (cookieHeader.includes('3doctor_ci4_session=csrf-exp-sess-1') && exportCalls >= 1) {
          return new Response('Unauthorized', { status: 401 });
        }
        return new Response(JSON.stringify({ csrf_test_name: 'fresh-csrf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/main/export-')) {
        exportCalls += 1;
        return new Response(JSON.stringify({ filePath: 'tmp/ok.xlsx', fileName: 'ok.xlsx' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/main/generate_excel')) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        });
      }
      return new Response('Unexpected', { status: 500 });
    }) as typeof fetch;

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });
    const testEnv = buildEnv();

    const r1 = await app.request(
      '/api/sync/fetch-raw',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2569' }),
      },
      testEnv,
    );
    expect(r1.status).toBe(200);
    await r1.arrayBuffer();

    const r2 = await app.request(
      '/api/sync/fetch-raw',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ moduleKey: 'CARB', budgetYear: '2569' }),
      },
      testEnv,
    );
    expect(r2.status).toBe(200);
    await r2.arrayBuffer();

    expect(loginPostCount).toBe(2);
    // Short-circuited on csrf/refresh 401 so only 2 export POSTs occurred (1 per module), not 3
    expect(exportCalls).toBe(2);
  });

  it('recovers from modal expiry in /api/sync/personal/sync-detail-batch, skips D1 write when cookies unchanged, and never poisons D1 on failed refresh', async () => {
    await clearCachedMophSession(env.DB);
    await env.DB.prepare('DELETE FROM personal_records').run();

    let loginPostCount = 0;
    let failLogin = false;
    let expireDetailForSess1 = false;
    let expireDetailForSess2 = false;

    const rows = [
      [
        '<div class="psn-cell-cid">1-2345-6789X-XX-X</div>',
        'นาง',
        'ทด**',
        'หนึ**',
        'บ้านกลาง',
        'สอง',
        'แพร่',
        '<button data-id="910010" data-cid="1234567890123">รายละเอียด</button>',
        '<span>ดำเนินการแล้ว</span>',
        '<button data-id="910010" data-cid="1234567890123">ลบ</button>',
      ],
    ];

    const modalHtml = `<div id="formPersonal"><form id="myForm">
      <input type="hidden" name="no" value="910010">
      <input type="hidden" name="inputCid" value="1234567890123">
      <input type="text" name="hospcode" value="GA0000588">
      <select name="prename"><option value="005" selected>นาง</option></select>
      <input type="text" name="inputName" value="ทดสอบ">
      <input type="text" name="inputLastName" value="หนึ่ง">
      <select name="sex"><option value="2" selected>หญิง</option></select>
      <select name="select_tb"><option value="540602-บ้านกลาง" selected>บ้านกลาง</option></select>
    </form></div>`;

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const cookieHeader = new Headers(init?.headers).get('cookie') ?? '';

      if (url.includes('/main/login')) {
        return new Response('<input type="hidden" name="csrf_test_name" value="login-csrf">', {
          status: 200,
          headers: { 'Set-Cookie': '3doctor_ci4_session=pre-detail; Path=/' },
        });
      }
      if (url.includes('/main/checkLogin')) {
        if (failLogin) {
          return new Response(JSON.stringify({ status: false, message: 'WAF blocked' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        loginPostCount += 1;
        return new Response(JSON.stringify({ status: true }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Set-Cookie': `3doctor_ci4_session=detail-sess-${loginPostCount}; Path=/`,
          },
        });
      }
      if (url.includes('/main/PersonalController/fetch_personal')) {
        return new Response(
          JSON.stringify({ draw: '1', recordsTotal: 1, recordsFiltered: 1, data: rows }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/main/PersonalController/modalPersonal')) {
        if (
          (expireDetailForSess1 && cookieHeader.includes('detail-sess-1')) ||
          (expireDetailForSess2 && cookieHeader.includes('detail-sess-2'))
        ) {
          return new Response(
            '<html><form action="/main/checkLogin"><input name="pid"><input name="password"></form></html>',
            {
              status: 200,
              headers: {
                'Content-Type': 'text/html',
                'Set-Cookie': '3doctor_ci4_session=guest-unauth-poison; Path=/',
              },
            },
          );
        }
        return new Response(modalHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Unexpected', { status: 500 });
    }) as typeof fetch;

    let clockMs = FIXED_NOW_MS;
    const app = createApp({ fetchFn: mockFetch, now: () => clockMs });
    const testEnv = buildEnv();

    // 1. Seed session via list batch (detail-sess-1)
    const list1 = await app.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 1, fullScan: false }),
      },
      testEnv,
    );
    expect(list1.status).toBe(200);
    const cachedAfterList1 = await env.DB.prepare(
      'SELECT cookies_encrypted, updated_at FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string; updated_at: string }>();

    // 2. Read-only list batch with no Set-Cookie must skip D1 write (updated_at unchanged)
    clockMs += 30_000;
    const list2 = await app.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 1, fullScan: false }),
      },
      testEnv,
    );
    expect(list2.status).toBe(200);
    const cachedAfterList2 = await env.DB.prepare(
      'SELECT cookies_encrypted, updated_at FROM moph_upstream_session WHERE id = 1',
    ).first<{ cookies_encrypted: string; updated_at: string }>();
    expect(cachedAfterList2).toEqual(cachedAfterList1);
    expect(loginPostCount).toBe(1);

    // 3. Modal wave sees expired detail-sess-1 -> auto re-logins once (detail-sess-2) -> succeeds
    clockMs += 30_000;
    expireDetailForSess1 = true;
    const detail1 = await app.request(
      '/api/sync/personal/sync-detail-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxModals: 5, forceRefresh: true }),
      },
      testEnv,
    );
    expect(detail1.status).toBe(200);
    const detail1Json = (await detail1.json()) as { enrichedCount: number; failedCount: number };
    expect(detail1Json.enrichedCount).toBe(1);
    expect(detail1Json.failedCount).toBe(0);
    expect(loginPostCount).toBe(2);

    // 4. Modal wave expires on detail-sess-2 AND re-login fails -> D1 cache cleared, NOT poisoned with guest cookie
    clockMs += 30_000;
    expireDetailForSess2 = true;
    failLogin = true;
    const detail2 = await app.request(
      '/api/sync/personal/sync-detail-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxModals: 5, forceRefresh: true }),
      },
      testEnv,
    );
    expect(detail2.status).toBe(200);
    const detail2Json = (await detail2.json()) as { enrichedCount: number; failedCount: number };
    expect(detail2Json.enrichedCount).toBe(0);
    expect(detail2Json.failedCount).toBe(1);

    const poisonedCheck = await env.DB.prepare(
      'SELECT id FROM moph_upstream_session WHERE id = 1',
    ).first();
    expect(poisonedCheck).toBeNull();
  });
});
