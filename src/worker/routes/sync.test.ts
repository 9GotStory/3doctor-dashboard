import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  syncAbortResponseSchema,
  syncChunkResponseSchema,
  syncCommitResponseSchema,
  syncStageResponseSchema,
  syncStatusResponseSchema,
  syncTouchResponseSchema,
  type SyncElderlyOkChunkRow,
} from '@shared/index';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../middleware/auth';
import { CSRF_COOKIE_NAME } from '../services/moph-ci4-client';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://sync-test.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T10:30:45+07:00'); // Thai fiscal year 2570
const RUNNER_TOKEN = 'synthetic-runner-token-sync-suite';
const HASH_V1 = '1'.repeat(64);
const HASH_V2 = '2'.repeat(64);
const HASH_ELDERLY = '3'.repeat(64);
const HASH_ABORT = '4'.repeat(64);

function sessionHeaders(rawToken: string, withCsrf = false): Record<string, string> {
  const headers: Record<string, string> = {
    Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}`,
  };
  if (withCsrf) {
    headers.Origin = HTTPS_ORIGIN;
    headers[CSRF_HEADER_NAME] = CSRF_HEADER_VALUE;
  }
  return headers;
}

function runnerHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${RUNNER_TOKEN}`,
  };
}

function makeRequestWithColo(path: string, init: RequestInit, colo?: string): Request {
  const req = new Request(`${HTTPS_ORIGIN}${path}`, init);
  if (colo) {
    Object.defineProperty(req, 'cf', {
      value: { colo },
      configurable: true,
    });
  }
  return req;
}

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

describe('Worker Sync API routes (/api/sync/*)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
    LOGIN_PID: '1234567890123',
    LOGIN_PASSWORD: 'synthetic-moph-password',
  };

  let superAdminCookie = '';
  let unitAdminCookie = '';
  let staffCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM audit_log'),
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM ncds_records'),
      env.DB.prepare('DELETE FROM carb_records'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM elderly_ok_records'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('sync-super@example.test', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('sync-unit@example.test', 'บ้านกลาง', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('sync-staff@example.test', 'บ้านกลาง', 'STAFF', 1)",
      ),
    ]);

    superAdminCookie = (await createSession(env.DB, 'sync-super@example.test', FIXED_NOW_MS))
      .rawToken;
    unitAdminCookie = (await createSession(env.DB, 'sync-unit@example.test', FIXED_NOW_MS))
      .rawToken;
    staffCookie = (await createSession(env.DB, 'sync-staff@example.test', FIXED_NOW_MS)).rawToken;
  });

  it('enforces SUPER_ADMIN / SYNC_RUNNER_TOKEN access control and CSRF protection', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // Unauthenticated -> 401
    const unauth = await app.fetch(new Request(`${HTTPS_ORIGIN}/api/sync/status`), testEnv);
    expect(unauth.status).toBe(401);

    // STAFF -> 403
    const staffRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status`, { headers: sessionHeaders(staffCookie) }),
      testEnv,
    );
    expect(staffRes.status).toBe(403);

    // UNIT_ADMIN -> 403
    const unitRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status`, { headers: sessionHeaders(unitAdminCookie) }),
      testEnv,
    );
    expect(unitRes.status).toBe(403);

    // Invalid SYNC_RUNNER_TOKEN -> 401
    const badBearer = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status`, {
        headers: { Authorization: 'Bearer wrong-token' },
      }),
      testEnv,
    );
    expect(badBearer.status).toBe(401);

    // SUPER_ADMIN POST without CSRF headers -> 403 CSRF_REJECTED
    const noCsrf = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/touch`, {
        method: 'POST',
        headers: {
          ...sessionHeaders(superAdminCookie, false),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          moduleKey: 'NCDS',
          budgetYear: '2569',
          contentHash: HASH_V1,
        }),
      }),
      testEnv,
    );
    expect(noCsrf.status).toBe(403);
    expect(apiErrorEnvelopeSchema.parse(await noCsrf.json()).error.code).toBe('CSRF_REJECTED');

    // Valid SYNC_RUNNER_TOKEN works without cookies or CSRF headers
    const runnerOk = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status?budgetYear=2569`, {
        headers: runnerHeaders(),
      }),
      testEnv,
    );
    expect(runnerOk.status).toBe(200);
  });

  it('GET /api/sync/status validates budgetYear and logs VIEW_SYNC_STATUS only for console users', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    const invalidYear = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status?budgetYear=2026`, {
        headers: sessionHeaders(superAdminCookie),
      }),
      testEnv,
    );
    expect(invalidYear.status).toBe(400);

    // Runner call should NOT write VIEW_SYNC_STATUS
    const beforeCount = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM audit_log WHERE action = 'VIEW_SYNC_STATUS'",
    ).first<{ cnt: number }>();

    const runnerRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status?budgetYear=2569`, {
        headers: runnerHeaders(),
      }),
      testEnv,
    );
    expect(runnerRes.status).toBe(200);
    const runnerBody = syncStatusResponseSchema.parse(await runnerRes.json());
    expect(runnerBody.budgetYear).toBe('2569');
    expect(runnerBody.NCDS?.lastStatus).toBe('unknown');

    const afterRunnerCount = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM audit_log WHERE action = 'VIEW_SYNC_STATUS'",
    ).first<{ cnt: number }>();
    expect(afterRunnerCount?.cnt).toBe(beforeCount?.cnt);

    // Console SUPER_ADMIN session call MUST write VIEW_SYNC_STATUS
    const consoleRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/status?budgetYear=2569`, {
        headers: sessionHeaders(superAdminCookie),
      }),
      testEnv,
    );
    expect(consoleRes.status).toBe(200);

    const afterConsoleCount = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM audit_log WHERE action = 'VIEW_SYNC_STATUS' AND email = 'sync-super@example.test' AND details = '2569'",
    ).first<{ cnt: number }>();
    expect(afterConsoleCount?.cnt).toBe((beforeCount?.cnt ?? 0) + 1);
  });

  it('POST /api/sync/fetch-raw executes CI4 CSRF rotation and streams raw xlsx with X-CF-Colo & X-Upstream-FileName', async () => {
    const fakeXlsx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x0a, 0x0b, 0x0c, 0x0d]);
    const upstreamCalls: Array<{ url: string; cookie: string; body: string }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers);
      upstreamCalls.push({
        url,
        cookie: headers.get('Cookie') ?? '',
        body: typeof init?.body === 'string' ? init.body : '',
      });

      if (url.endsWith('/main/login')) {
        return makeMultiCookieResponse(
          '<input type="hidden" name="csrf_test_name" value="ci4-csrf-1" />',
          200,
          {},
          ['3doctor_ci4_session=s-login-1; Path=/', `${CSRF_COOKIE_NAME}=ci4-csrf-1; Path=/`],
        );
      }
      if (url.endsWith('/main/checkLogin')) {
        return makeMultiCookieResponse('{"status":true}', 200, {}, [
          '3doctor_ci4_session=s-auth-2; Path=/',
          `${CSRF_COOKIE_NAME}=ci4-csrf-2; Path=/`,
        ]);
      }
      if (url.endsWith('/main/csrf/refresh')) {
        return makeMultiCookieResponse('{"csrf_test_name":"ci4-csrf-3"}', 200, {}, [
          '3doctor_ci4_session=s-refresh-3; Path=/',
          `${CSRF_COOKIE_NAME}=ci4-csrf-3; Path=/`,
        ]);
      }
      if (url.endsWith('/main/export-osm-ncds')) {
        return makeMultiCookieResponse(
          JSON.stringify({ filePath: '/tmp/ncds_2570.xlsx', fileName: 'ncds_2570.xlsx' }),
          200,
          {},
          ['3doctor_ci4_session=s-export-4; Path=/'],
        );
      }
      if (url.includes('/main/generate_excel?download=1&file=')) {
        return makeMultiCookieResponse(fakeXlsx, 200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });

    const res = await app.fetch(
      makeRequestWithColo(
        '/api/sync/fetch-raw',
        {
          method: 'POST',
          headers: {
            ...runnerHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2570' }),
        },
        'BKK',
      ),
      testEnv,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-CF-Colo')).toBe('BKK');
    expect(res.headers.get('X-Upstream-FileName')).toBe('ncds_2570.xlsx');
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes).toEqual(fakeXlsx);

    expect(upstreamCalls).toHaveLength(5);
    expect(upstreamCalls[3]?.cookie).toContain('3doctor_ci4_session=s-refresh-3');
    expect(upstreamCalls[3]?.body).toContain('report_budget=2570');
    expect(upstreamCalls[3]?.body).toContain('csrf_test_name=ci4-csrf-3');
    expect(upstreamCalls[4]?.cookie).toContain('3doctor_ci4_session=s-export-4');

    // Browser SUPER_ADMIN session call preserves rolling Set-Cookie header on streaming response
    const browserRes = await app.fetch(
      makeRequestWithColo(
        '/api/sync/fetch-raw',
        {
          method: 'POST',
          headers: {
            ...sessionHeaders(superAdminCookie, true),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2570' }),
        },
        'BKK',
      ),
      testEnv,
    );
    expect(browserRes.status).toBe(200);
    expect(browserRes.headers.get('X-CF-Colo')).toBe('BKK');
    expect(browserRes.headers.get('Set-Cookie')).toContain(`${HTTPS_SESSION_COOKIE_NAME}=`);

    // Missing MOPH credentials fails closed with 503 + X-CF-Colo
    const missingCredsRes = await app.fetch(
      makeRequestWithColo(
        '/api/sync/fetch-raw',
        {
          method: 'POST',
          headers: {
            ...runnerHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2570' }),
        },
        'BKK',
      ),
      { ...testEnv, LOGIN_PID: '', LOGIN_PASSWORD: '' },
    );
    expect(missingCredsRes.status).toBe(503);
    expect(missingCredsRes.headers.get('X-CF-Colo')).toBe('BKK');
  });

  it('POST /api/sync/fetch-raw counts a slow login in the time that the sync runner waits', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW_MS });
    try {
      let downloads = 0;
      const mockFetch: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith('/main/login')) {
          vi.setSystemTime(Date.now() + 14_000);
          return makeMultiCookieResponse('<input name="csrf_test_name" value="c1" />', 200, {}, [
            '3doctor_ci4_session=s-slow-1; Path=/',
          ]);
        }
        if (url.endsWith('/main/checkLogin')) {
          vi.setSystemTime(Date.now() + 14_000);
          return makeMultiCookieResponse('{"status":true}', 200, {});
        }
        if (url.endsWith('/main/csrf/refresh')) {
          return makeMultiCookieResponse('{"csrf_test_name":"c2"}', 200, {});
        }
        if (url.endsWith('/main/export-osm-ncds')) {
          vi.setSystemTime(Date.now() + 8_000);
          return makeMultiCookieResponse(
            '{"filePath":"ncds.xlsx","fileName":"ncds.xlsx"}',
            200,
            {},
          );
        }
        downloads += 1;
        vi.setSystemTime(Date.now() + 19_000);
        return makeMultiCookieResponse('error code: 522', 522, {});
      };
      const app = createApp({ fetchFn: mockFetch, now: () => FIXED_NOW_MS });

      const res = await app.fetch(
        makeRequestWithColo(
          '/api/sync/fetch-raw',
          {
            method: 'POST',
            headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2570' }),
          },
          'BKK',
        ),
        // Without the key no session is kept, so this request has to log in
        { ...testEnv, PERSONAL_PII_KEY: '' },
      );

      expect(res.status).toBe(502);
      const { error } = apiErrorEnvelopeSchema.parse(await res.json());
      expect(error.message).toContain('522');
      // 28 s of login and 8 s of export leave the download 19 s: room for one attempt only
      expect(downloads).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses to commit when one rowIndex was ingested under two tambons', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });
    const post = (path: string, body: unknown) =>
      app.fetch(
        new Request(`${HTTPS_ORIGIN}${path}`, {
          method: 'POST',
          headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        testEnv,
      );

    const stage = syncStageResponseSchema.parse(
      await (
        await post('/api/sync/stage', {
          moduleKey: 'NCDS',
          budgetYear: '2569',
          contentHash: HASH_V1,
          expectedRows: 1,
        })
      ).json(),
    );

    for (const tambon of ['บ้านกลาง', 'บ้านหนุน']) {
      const chunk = await post('/api/sync/chunk', {
        runId: stage.runId,
        moduleKey: 'NCDS',
        rows: [{ rowIndex: 0, tambon, record: { ตำบล: tambon } }],
      });
      expect(chunk.status).toBe(200);
    }

    const commit = await post('/api/sync/commit', { runId: stage.runId });
    expect(commit.status).toBe(409);
    expect(apiErrorEnvelopeSchema.parse(await commit.json()).error.code).toBe('ROW_COUNT_MISMATCH');
  });

  it('supports atomic staging swap, content-hash skip (0 data row writes), old run pruning, and RUN_FETCH audit', async () => {
    let nowMs = FIXED_NOW_MS;
    const app = createApp({ now: () => nowMs });

    // 1. Initial touch misses
    const touchMiss = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/touch`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2569', contentHash: HASH_V1 }),
      }),
      testEnv,
    );
    expect(touchMiss.status).toBe(200);
    expect(syncTouchResponseSchema.parse(await touchMiss.json())).toMatchObject({
      matched: false,
      skipped: false,
    });

    // 2. Stage v1 (expectedRows = 2)
    const stage1Res = await app.fetch(
      makeRequestWithColo(
        '/api/sync/stage',
        {
          method: 'POST',
          headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            moduleKey: 'NCDS',
            budgetYear: '2569',
            contentHash: HASH_V1,
            expectedRows: 2,
          }),
        },
        'BKK',
      ),
      testEnv,
    );
    expect(stage1Res.status).toBe(201);
    const stage1 = syncStageResponseSchema.parse(await stage1Res.json());

    // 3. Upload 1 of 2 rows and verify premature commit is rejected (409 ROW_COUNT_MISMATCH)
    const chunk1a = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: stage1.runId,
          moduleKey: 'NCDS',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              record: { 'ชื่อ-นามสกุล': 'ทดสอบ หนึ่ง', ตำบล: 'บ้านกลาง' },
            },
          ],
        }),
      }),
      testEnv,
    );
    expect(chunk1a.status).toBe(200);
    expect(syncChunkResponseSchema.parse(await chunk1a.json())).toEqual({
      runId: stage1.runId,
      inserted: 1,
      receivedRows: 1,
    });

    const prematureCommit = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/commit`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId: stage1.runId }),
      }),
      testEnv,
    );
    expect(prematureCommit.status).toBe(409);
    expect(apiErrorEnvelopeSchema.parse(await prematureCommit.json()).error.code).toBe(
      'ROW_COUNT_MISMATCH',
    );

    // 4. Retry row 0 (idempotent) + send row 1
    const chunk1b = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: stage1.runId,
          moduleKey: 'NCDS',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              record: { 'ชื่อ-นามสกุล': 'ทดสอบ หนึ่ง', ตำบล: 'บ้านกลาง' },
            },
            {
              rowIndex: 1,
              tambon: 'บ้านหนุน',
              record: { 'ชื่อ-นามสกุล': 'ทดสอบ สอง', ตำบล: 'บ้านหนุน' },
            },
          ],
        }),
      }),
      testEnv,
    );
    expect(chunk1b.status).toBe(200);
    expect(syncChunkResponseSchema.parse(await chunk1b.json())).toEqual({
      runId: stage1.runId,
      inserted: 1,
      receivedRows: 2,
    });

    // 5. Commit v1 -> active_run_id flips & RUN_FETCH logged
    const commit1Res = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/commit`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId: stage1.runId }),
      }),
      testEnv,
    );
    expect(commit1Res.status).toBe(200);
    const commit1 = syncCommitResponseSchema.parse(await commit1Res.json());
    expect(commit1.rowCount).toBe(2);
    expect(commit1.contentHash).toBe(HASH_V1);

    const runFetchAudit = await env.DB.prepare(
      "SELECT action, details FROM audit_log WHERE action = 'RUN_FETCH' ORDER BY id DESC LIMIT 1",
    ).first<{ action: string; details: string }>();
    expect(runFetchAudit?.action).toBe('RUN_FETCH');
    expect(runFetchAudit?.details).toContain('NCDS [2569]');

    // 6. Content-hash skip via /api/sync/touch (0 data row writes, updatedAt preserved)
    const rowsBeforeTouch = await env.DB.prepare(
      'SELECT row_index, sync_run_id FROM ncds_records WHERE budget_year = ? ORDER BY row_index ASC',
    )
      .bind('2569')
      .all<{ row_index: number; sync_run_id: string }>();

    nowMs += 60_000;
    const touchHit = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/touch`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleKey: 'NCDS', budgetYear: '2569', contentHash: HASH_V1 }),
      }),
      testEnv,
    );
    expect(touchHit.status).toBe(200);
    const touchData = syncTouchResponseSchema.parse(await touchHit.json());
    expect(touchData.matched).toBe(true);
    expect(touchData.skipped).toBe(true);
    expect(touchData.updatedAt).toBe(commit1.updatedAt);
    expect(touchData.lastRun).not.toBe(commit1.lastRun);

    const rowsAfterTouch = await env.DB.prepare(
      'SELECT row_index, sync_run_id FROM ncds_records WHERE budget_year = ? ORDER BY row_index ASC',
    )
      .bind('2569')
      .all<{ row_index: number; sync_run_id: string }>();
    expect(rowsAfterTouch.results).toEqual(rowsBeforeTouch.results);

    // 7. Commit v2 -> swaps active_run_id and prunes v1 rows & v1 sync_runs record
    nowMs += 60_000;
    const stage2 = syncStageResponseSchema.parse(
      await (
        await app.fetch(
          new Request(`${HTTPS_ORIGIN}/api/sync/stage`, {
            method: 'POST',
            headers: {
              ...sessionHeaders(superAdminCookie, true),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              moduleKey: 'NCDS',
              budgetYear: '2569',
              contentHash: HASH_V2,
              expectedRows: 1,
            }),
          }),
          testEnv,
        )
      ).json(),
    );

    const chunk2 = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: {
          ...sessionHeaders(superAdminCookie, true),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          runId: stage2.runId,
          moduleKey: 'NCDS',
          rows: [
            {
              rowIndex: 0,
              tambon: 'เตาปูน',
              record: { 'ชื่อ-นามสกุล': 'ทดสอบ ใหม่', ตำบล: 'เตาปูน' },
            },
          ],
        }),
      }),
      testEnv,
    );
    expect(chunk2.status).toBe(200);

    const commit2 = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/commit`, {
        method: 'POST',
        headers: {
          ...sessionHeaders(superAdminCookie, true),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ runId: stage2.runId }),
      }),
      testEnv,
    );
    expect(commit2.status).toBe(200);

    // Verify v1 rows and v1 sync_run were pruned
    const v1RowsLeft = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM ncds_records WHERE sync_run_id = ?',
    )
      .bind(stage1.runId)
      .first<{ cnt: number }>();
    expect(v1RowsLeft?.cnt).toBe(0);

    const v1RunLeft = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM sync_runs WHERE run_id = ?')
      .bind(stage1.runId)
      .first<{ cnt: number }>();
    expect(v1RunLeft?.cnt).toBe(0);

    // Dashboard API immediately serves v2 data
    const ncdsDash = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/ncds?budgetYear=2569`, {
        headers: sessionHeaders(superAdminCookie),
      }),
      testEnv,
    );
    expect(ncdsDash.status).toBe(200);
    const dashBody = (await ncdsDash.json()) as {
      total: number;
      records: Array<Record<string, unknown>>;
    };
    expect(dashBody.total).toBe(1);
    expect(dashBody.records[0]?.['ตำบล']).toBe('เตาปูน');
  });

  it('ingests ELDERLY_OK chunks respecting D1 100-bound-parameter limit (20 params/row -> <= 4 rows/stmt)', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // 23 rows * 20 params = 460 params -> must split across 6 statements inside 1 db.batch()
    const elderlyRows: SyncElderlyOkChunkRow[] = Array.from({ length: 23 }, (_, idx) => ({
      rowIndex: idx,
      tambon: idx % 2 === 0 ? 'บ้านกลาง' : 'บ้านหนุน',
      prefix: 'นาง',
      full_name: `ผู้สูงอายุ ทดสอบ${idx}`,
      birth_year_be: '2495',
      summary_result: idx % 3 === 0 ? 'เสี่ยง' : 'ปกติ',
      screener: 'ผู้คัดกรอง หนึ่ง',
      dim1: 'ปกติ',
      dim2: idx % 3 === 0 ? 'เสี่ยง' : 'ปกติ',
      dim3: 'ปกติ',
      dim4: 'ปกติ',
      dim5: 'ปกติ',
      dim6: 'ปกติ',
      dim7: 'ปกติ',
      dim8: 'ปกติ',
      dim9: 'ปกติ',
    }));

    const stage = syncStageResponseSchema.parse(
      await (
        await app.fetch(
          new Request(`${HTTPS_ORIGIN}/api/sync/stage`, {
            method: 'POST',
            headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              moduleKey: 'ELDERLY_OK',
              budgetYear: '2570',
              contentHash: HASH_ELDERLY,
              expectedRows: elderlyRows.length,
            }),
          }),
          testEnv,
        )
      ).json(),
    );

    const chunkRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: stage.runId,
          moduleKey: 'ELDERLY_OK',
          rows: elderlyRows,
        }),
      }),
      testEnv,
    );
    expect(chunkRes.status).toBe(200);
    expect(syncChunkResponseSchema.parse(await chunkRes.json())).toEqual({
      runId: stage.runId,
      inserted: 23,
      receivedRows: 23,
    });

    const commitRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/commit`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId: stage.runId }),
      }),
      testEnv,
    );
    expect(commitRes.status).toBe(200);
    expect(syncCommitResponseSchema.parse(await commitRes.json()).rowCount).toBe(23);
  });

  it('aborts a mid-sync run cleanly while preserving existing active data and recording fallback status', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS + 180_000 });

    const metaBefore = await env.DB.prepare(
      "SELECT active_run_id, content_hash, row_count, updated_at FROM sync_meta WHERE budget_year = '2569' AND module_key = 'NCDS'",
    ).first<{
      active_run_id: string;
      content_hash: string;
      row_count: number;
      updated_at: string;
    }>();
    expect(metaBefore?.active_run_id).toBeTruthy();

    // Stage a new run and upload a partial chunk
    const staged = syncStageResponseSchema.parse(
      await (
        await app.fetch(
          new Request(`${HTTPS_ORIGIN}/api/sync/stage`, {
            method: 'POST',
            headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              moduleKey: 'NCDS',
              budgetYear: '2569',
              contentHash: HASH_ABORT,
              expectedRows: 5,
            }),
          }),
          testEnv,
        )
      ).json(),
    );

    await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: staged.runId,
          moduleKey: 'NCDS',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              record: { 'ชื่อ-นามสกุล': 'ค้างกลางทาง', ตำบล: 'บ้านกลาง' },
            },
          ],
        }),
      }),
      testEnv,
    );

    // Abort mid-sync (with PII in reason to verify maskPII scrubbing)
    const abortRes = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/abort`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: staged.runId,
          reason: 'Network timeout while syncing 1234567890123',
        }),
      }),
      testEnv,
    );
    expect(abortRes.status).toBe(200);
    expect(syncAbortResponseSchema.parse(await abortRes.json())).toEqual({
      runId: staged.runId,
      status: 'aborted',
    });

    // Staged rows must be deleted
    const stagedLeft = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM ncds_records WHERE sync_run_id = ?',
    )
      .bind(staged.runId)
      .first<{ cnt: number }>();
    expect(stagedLeft?.cnt).toBe(0);

    // Error message in sync_runs must be PII-masked
    const abortedRun = await env.DB.prepare(
      'SELECT status, error_message FROM sync_runs WHERE run_id = ?',
    )
      .bind(staged.runId)
      .first<{ status: string; error_message: string }>();
    expect(abortedRun?.status).toBe('aborted');
    expect(abortedRun?.error_message).not.toContain('1234567890123');

    // Existing active_run_id, updated_at, content_hash, row_count must be 100% preserved
    const metaAfter = await env.DB.prepare(
      "SELECT active_run_id, content_hash, row_count, updated_at, last_status FROM sync_meta WHERE budget_year = '2569' AND module_key = 'NCDS'",
    ).first<{
      active_run_id: string;
      content_hash: string;
      row_count: number;
      updated_at: string;
      last_status: string;
    }>();
    expect(metaAfter?.active_run_id).toBe(metaBefore?.active_run_id);
    expect(metaAfter?.content_hash).toBe(metaBefore?.content_hash);
    expect(metaAfter?.row_count).toBe(metaBefore?.row_count);
    expect(metaAfter?.updated_at).toBe(metaBefore?.updated_at);
    expect(metaAfter?.last_status).toContain('ใช้ข้อมูลเก่า');

    // Cannot abort an already committed run
    const abortCommitted = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/abort`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId: metaBefore?.active_run_id }),
      }),
      testEnv,
    );
    expect(abortCommitted.status).toBe(409);
  });

  it('rejects a full เลขบัตรประชาชน in POST /api/sync/chunk', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    const stagedWait = syncStageResponseSchema.parse(
      await (
        await app.fetch(
          new Request(`${HTTPS_ORIGIN}/api/sync/stage`, {
            method: 'POST',
            headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              moduleKey: 'ELDERLY_WAIT',
              budgetYear: '2569',
              contentHash: '5'.repeat(64),
              expectedRows: 1,
            }),
          }),
          testEnv,
        )
      ).json(),
    );

    const rejectedWait = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: stagedWait.runId,
          moduleKey: 'ELDERLY_WAIT',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              record: {
                'ชื่อ-นามสกุล': 'ตัวอย่าง รอคัดกรอง',
                เลขบัตรประชาชน: '1234567890123',
                ตำบล: 'บ้านกลาง',
              },
            },
          ],
        }),
      }),
      testEnv,
    );
    expect(rejectedWait.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await rejectedWait.json()).error.code).toBe(
      'FORBIDDEN_PII_FIELD',
    );

    const waitRowsInDb = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM elderly_wait_records WHERE sync_run_id = ?',
    )
      .bind(stagedWait.runId)
      .first<{ cnt: number }>();
    expect(waitRowsInDb?.cnt).toBe(0);

    // ELDERLY_OK .strict() also rejects unexpected เลขบัตรประชาชน property
    const stagedOk = syncStageResponseSchema.parse(
      await (
        await app.fetch(
          new Request(`${HTTPS_ORIGIN}/api/sync/stage`, {
            method: 'POST',
            headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              moduleKey: 'ELDERLY_OK',
              budgetYear: '2569',
              contentHash: '6'.repeat(64),
              expectedRows: 1,
            }),
          }),
          testEnv,
        )
      ).json(),
    );

    const rejectedOk = await app.fetch(
      new Request(`${HTTPS_ORIGIN}/api/sync/chunk`, {
        method: 'POST',
        headers: { ...runnerHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: stagedOk.runId,
          moduleKey: 'ELDERLY_OK',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              prefix: 'นาย',
              full_name: 'ตัวอย่าง คัดกรอง',
              birth_year_be: '2495',
              summary_result: 'ปกติ',
              screener: 'ผู้คัดกรอง หนึ่ง',
              dim1: 'ปกติ',
              dim2: 'ปกติ',
              dim3: 'ปกติ',
              dim4: 'ปกติ',
              dim5: 'ปกติ',
              dim6: 'ปกติ',
              dim7: 'ปกติ',
              dim8: 'ปกติ',
              dim9: 'ปกติ',
              เลขบัตรประชาชน: '1234567890123',
            },
          ],
        }),
      }),
      testEnv,
    );
    expect(rejectedOk.status).toBe(400);
  });
});
