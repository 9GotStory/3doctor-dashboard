import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  personalAnalyticsResponseSchema,
  personalDetailResponseSchema,
  personalListResponseSchema,
  personalSummaryResponseSchema,
  personalSyncDetailBatchResponseSchema,
  personalSyncListBatchResponseSchema,
  personalSyncStatusResponseSchema,
} from '@shared/index';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '../middleware/auth';
import { createSession, LOCAL_HTTP_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const TEST_ORIGIN = 'http://localhost:5173';
const FIXED_NOW_MS = Date.UTC(2026, 11, 21, 10, 0, 0);
const TEST_PII_KEY = '01'.repeat(32);
const TEST_RUNNER_TOKEN = 'synthetic-personal-runner-token-xyz';

const SYNTHETIC_CITIZEN_1_CID = '1234567890123';
const SYNTHETIC_CITIZEN_2_CID = '9876543210987';
const SYNTHETIC_OSM_CID = '1111111111111';

function buildPersonalEnv(overrides: Partial<WorkerBindings> = {}): WorkerBindings {
  return {
    ...env,
    LOGIN_PID: 'synthetic-pid',
    LOGIN_PASSWORD: 'synthetic-password',
    SYNC_RUNNER_TOKEN: TEST_RUNNER_TOKEN,
    PERSONAL_PII_KEY: TEST_PII_KEY,
    ...overrides,
  };
}

function makeModalHtml(opts: {
  id: string;
  cid: string;
  hospcode: string;
  firstName: string;
  lastName: string;
  tambon: string;
  doctor1Cid: string;
  elderlyVal: '1' | '2' | '3' | '4';
  oskVal: '1' | '2';
  diabetes?: boolean;
}) {
  return `
<div class="modal fade doc-modal" id="formPersonal">
  <form id="myForm">
    <input type="hidden" name="no" value="${opts.id}">
    <input type="hidden" name="inputCid" value="${opts.cid}">
    <input type="text" name="hospcode" value="${opts.hospcode}">
    <select name="prename"><option value="005" selected>นาง</option></select>
    <input type="text" name="inputName" value="${opts.firstName}">
    <input type="text" name="inputLastName" value="${opts.lastName}">
    <select name="sex"><option value="2" selected>หญิง</option></select>
    <select name="bday"><option value="14" selected>14</option></select>
    <select name="bmouth"><option value="04" selected>เม.ย.</option></select>
    <select name="byear"><option value="2506" selected>2506</option></select>
    <input type="text" name="inputTelephone" value="0812345678">
    <input type="text" name="inputAddress" value="10/1">
    <input type="text" name="inputMoo" value="04">
    <input type="text" name="inputSoi" value="">
    <input type="text" name="inputRoad" value="">
    <select name="select_pv"><option value="54-แพร่" selected>แพร่</option></select>
    <select name="select_ap"><option value="5406-สอง" selected>สอง</option></select>
    <select name="select_tb"><option value="540602-${opts.tambon}" selected>${opts.tambon}</option></select>
    <input type="hidden" name="cidDoctor1" value="${opts.doctor1Cid}">
    <input type="text" name="nameDoctor1" value="นายอสม ทดสอบ">
    <input type="text" name="telDoctor1" value="0612345678">
    <input type="text" name="nameDoctor2" value="นางสาวรพสต ทดสอบ">
    <input type="text" name="telDoctor2" value="">
    <input type="text" name="nameDoctor3" value="นพ.ทดสอบ รพสอง">
    <input type="text" name="telDoctor3" value="054000000">
    <input type="radio" name="disease_group" value="${opts.elderlyVal}" checked>
    <input type="radio" name="osk_status" value="${opts.oskVal}" checked>
    ${opts.diabetes ? '<input type="checkbox" name="dise7" value="d7" checked>' : '<input type="checkbox" name="dise_no" value="d0" checked>'}
  </form>
</div>`;
}

function makeListRow(opts: {
  id: string;
  cid: string;
  maskedCid: string;
  firstNameMasked: string;
  lastNameMasked: string;
  tambon: string;
  status: string;
}) {
  return [
    `<div class="text-center psn-cell-cid">${opts.maskedCid}</div>`,
    'นาง',
    opts.firstNameMasked,
    opts.lastNameMasked,
    opts.tambon,
    'สอง',
    'แพร่',
    `<button class="btn-personal-detail" data-id="${opts.id}" data-cid="${opts.cid}">รายละเอียด</button>`,
    `<span class="doc-status">${opts.status}</span>`,
    `<button class="btn-personal-delete" data-id="${opts.id}" data-cid="${opts.cid}">ลบ</button>`,
  ];
}

async function seedRolesAndUnits() {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM personal_records'),
    env.DB.prepare(
      "UPDATE personal_sync_meta SET records_total = 0, active_count = 0, detail_synced_count = 0, last_list_sync_at = '-', last_detail_sync_at = '-', last_status = 'unknown', last_colo = '' WHERE id = 1",
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('psn-super@example.test', '', 'SUPER_ADMIN', 1)",
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('psn-admin@example.test', '', 'ADMIN', 1)",
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('psn-unit@example.test', 'บ้านกลาง', 'UNIT_ADMIN', 1)",
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('psn-staff@example.test', 'บ้านกลาง', 'STAFF', 1)",
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO units (code, name, tambon, hospcode9, active) VALUES ('00588', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง', 'บ้านกลาง', 'GA0000588', 1)",
    ),
  ]);

  const [superSess, adminSess, unitSess, staffSess] = await Promise.all([
    createSession(env.DB, 'psn-super@example.test', FIXED_NOW_MS),
    createSession(env.DB, 'psn-admin@example.test', FIXED_NOW_MS),
    createSession(env.DB, 'psn-unit@example.test', FIXED_NOW_MS),
    createSession(env.DB, 'psn-staff@example.test', FIXED_NOW_MS),
  ]);

  return {
    superCookie: `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${superSess.rawToken}`,
    adminCookie: `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${adminSess.rawToken}`,
    unitCookie: `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${unitSess.rawToken}`,
    staffCookie: `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${staffSess.rawToken}`,
  };
}

function createMockUpstreamFetch(
  allRows: unknown[][],
  modalMap: Record<string, string>,
): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes('/main/login')) {
      return new Response('<input type="hidden" name="csrf_test_name" value="mock-csrf-1">', {
        status: 200,
        headers: { 'Set-Cookie': '3doctor_ci4_session=mock-sess-1; Path=/' },
      });
    }

    if (url.includes('/main/checkLogin')) {
      return new Response(JSON.stringify({ status: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': '3doctor_ci4_session=mock-sess-2; Path=/',
        },
      });
    }

    if (url.includes('/main/PersonalController/fetch_personal')) {
      const parsed = new URL(url);
      const start = Number.parseInt(parsed.searchParams.get('start') ?? '0', 10);
      const length = Number.parseInt(parsed.searchParams.get('length') ?? '25', 10);
      const slice = allRows.slice(start, start + length);
      return new Response(
        JSON.stringify({
          draw: parsed.searchParams.get('draw') ?? '1',
          recordsTotal: allRows.length,
          recordsFiltered: allRows.length,
          data: slice,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('/main/PersonalController/modalPersonal')) {
      const parsed = new URL(url);
      const id = parsed.searchParams.get('id') ?? '';
      const html = modalMap[id];
      if (!html) return new Response('Not Found', { status: 404 });
      return new Response(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    return new Response('Unexpected URL', { status: 500 });
  }) as typeof fetch;
}

describe('Personal Registry sync & read-only routes + 4-tier RBAC (ADR-0008)', () => {
  it('enforces 4-tier RBAC across /api/sync/personal/*, /api/personal/*, and /api/ncds', async () => {
    const cookies = await seedRolesAndUnits();
    const app = createApp({ now: () => FIXED_NOW_MS });
    const testEnv = buildPersonalEnv();

    // Sync status: SUPER_ADMIN & runner allowed; ADMIN, UNIT_ADMIN, STAFF -> 403
    expect(
      (
        await app.request(
          '/api/sync/personal/status',
          { headers: { Cookie: cookies.superCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          '/api/sync/personal/status',
          { headers: { Authorization: `Bearer ${TEST_RUNNER_TOKEN}` } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          '/api/sync/personal/status',
          { headers: { Cookie: cookies.adminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/sync/personal/status',
          { headers: { Cookie: cookies.unitCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/sync/personal/status',
          { headers: { Cookie: cookies.staffCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);

    // Read-only /api/personal/summary: SUPER_ADMIN & ADMIN allowed; UNIT_ADMIN, STAFF -> 403; runner -> 401
    expect(
      (
        await app.request(
          '/api/personal/summary',
          { headers: { Cookie: cookies.superCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          '/api/personal/summary',
          { headers: { Cookie: cookies.adminCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          '/api/personal/summary',
          { headers: { Cookie: cookies.unitCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/personal/summary',
          { headers: { Cookie: cookies.staffCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/personal/summary',
          { headers: { Authorization: `Bearer ${TEST_RUNNER_TOKEN}` } },
          testEnv,
        )
      ).status,
    ).toBe(401);
  });

  it('executes 2-stage sync, encrypts CIDs in D1 (zero plaintext), supports HMAC search & audited detail view', async () => {
    const cookies = await seedRolesAndUnits();
    const listRows = [
      makeListRow({
        id: '900001',
        cid: SYNTHETIC_CITIZEN_1_CID,
        maskedCid: '1-2345-6789X-XX-X',
        firstNameMasked: 'ทด**',
        lastNameMasked: 'หนึ**',
        tambon: 'บ้านกลาง',
        status: 'ดำเนินการแล้ว',
      }),
      makeListRow({
        id: '900002',
        cid: SYNTHETIC_CITIZEN_2_CID,
        maskedCid: '9-8765-4321X-XX-X',
        firstNameMasked: 'ทด**',
        lastNameMasked: 'สอ**',
        tambon: 'หัวเมือง',
        status: 'รอดำเนินการ',
      }),
    ];
    const modals: Record<string, string> = {
      '900001': makeModalHtml({
        id: '900001',
        cid: SYNTHETIC_CITIZEN_1_CID,
        hospcode: 'GA0000588',
        firstName: 'ทดสอบ',
        lastName: 'หนึ่ง',
        tambon: 'บ้านกลาง',
        doctor1Cid: SYNTHETIC_OSM_CID,
        elderlyVal: '1',
        oskVal: '1',
        diabetes: true,
      }),
      '900002': makeModalHtml({
        id: '900002',
        cid: SYNTHETIC_CITIZEN_2_CID,
        hospcode: 'GA9999999',
        firstName: 'ทดสอบ',
        lastName: 'สอง',
        tambon: 'หัวเมือง',
        doctor1Cid: '',
        elderlyVal: '4',
        oskVal: '2',
        diabetes: false,
      }),
    };

    const app = createApp({
      fetchFn: createMockUpstreamFetch(listRows, modals),
      now: () => FIXED_NOW_MS,
    });
    const testEnv = buildPersonalEnv();

    // 1. Stage 1 List Sync (via SUPER_ADMIN cookie + CSRF)
    const listSyncRes = await app.request(
      `${TEST_ORIGIN}/api/sync/personal/sync-list-batch`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookies.superCookie,
          Origin: TEST_ORIGIN,
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 3, fullScan: true }),
      },
      testEnv,
    );
    expect(listSyncRes.status).toBe(200);
    const listSyncBody = personalSyncListBatchResponseSchema.parse(await listSyncRes.json());
    expect(listSyncBody.completed).toBe(true);
    expect(listSyncBody.rowsScanned).toBe(2);
    expect(listSyncBody.rowsWritten).toBe(2);

    // Verify ZERO plaintext 13-digit CIDs stored in D1
    const rawDbRow = await env.DB.prepare(
      "SELECT cid_masked, cid_encrypted, cid_hmac FROM personal_records WHERE personal_id = '900001'",
    ).first<{ cid_masked: string; cid_encrypted: string; cid_hmac: string }>();
    expect(rawDbRow?.cid_masked).toBe('1-2345-6789X-XX-X');
    expect(rawDbRow?.cid_encrypted).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
    expect(rawDbRow?.cid_encrypted).not.toContain(SYNTHETIC_CITIZEN_1_CID);
    expect(rawDbRow?.cid_hmac).toMatch(/^[0-9a-f]{64}$/);

    // 2. Stage 2 Detail Sync (1 modal first, then the next call continues with the rest)
    const detailBatch1Res = await app.request(
      '/api/sync/personal/sync-detail-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, maxModals: 1 }),
      },
      testEnv,
    );
    expect(detailBatch1Res.status).toBe(200);
    const detailBatch1 = personalSyncDetailBatchResponseSchema.parse(await detailBatch1Res.json());
    expect(detailBatch1.enrichedCount).toBe(1);
    expect(detailBatch1.nextStart).toBe(0);
    expect(detailBatch1.hasMore).toBe(true);

    // Check unassigned hospcode filter before batch 2 runs
    const unassignedListRes = await app.request(
      '/api/personal?hospcode=__UNASSIGNED__',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(unassignedListRes.status).toBe(200);
    const unassignedList = personalListResponseSchema.parse(await unassignedListRes.json());
    expect(unassignedList.total).toBe(1);
    expect(unassignedList.records[0]?.personalId).toBe('900002');

    // Run Stage 2 batch 2 from the returned nextStart
    const detailBatch2Res = await app.request(
      '/api/sync/personal/sync-detail-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: detailBatch1.nextStart, maxModals: 5 }),
      },
      testEnv,
    );
    expect(detailBatch2Res.status).toBe(200);
    const detailBatch2 = personalSyncDetailBatchResponseSchema.parse(await detailBatch2Res.json());
    expect(detailBatch2.enrichedCount).toBe(1);
    expect(detailBatch2.hasMore).toBe(false);

    // Verify doctor1_cid_encrypted is also AES-GCM encrypted (zero plaintext)
    const rawDoc1 = await env.DB.prepare(
      "SELECT doctor1_cid_encrypted FROM personal_records WHERE personal_id = '900001'",
    ).first<{ doctor1_cid_encrypted: string }>();
    expect(rawDoc1?.doctor1_cid_encrypted).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
    expect(rawDoc1?.doctor1_cid_encrypted).not.toContain(SYNTHETIC_OSM_CID);

    // 3. Summary endpoint resolves units.hospcode9 Thai name + unmapped fallback
    const summaryRes = await app.request(
      '/api/personal/summary',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(summaryRes.status).toBe(200);
    const summary = personalSummaryResponseSchema.parse(await summaryRes.json());
    expect(summary.syncMeta.activeCount).toBe(2);
    expect(summary.syncMeta.detailSyncedCount).toBe(2);
    expect(summary.hospcodes).toEqual([
      { hospcode: 'GA0000588', unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง', count: 1 },
    ]);
    // No unit has the code GA9999999, and its village is not in the master data
    expect(summary.unassignedHospcodeCount).toBe(1);

    // 4. List endpoint: exact 13-digit CID search via HMAC, ZERO plaintext CID in list JSON
    const searchRes = await app.request(
      `/api/personal?search=${SYNTHETIC_CITIZEN_1_CID}`,
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(searchRes.status).toBe(200);
    const searchRawText = await searchRes.text();
    expect(searchRawText).not.toContain(SYNTHETIC_CITIZEN_1_CID);
    const searchBody = personalListResponseSchema.parse(JSON.parse(searchRawText));
    expect(searchBody.total).toBe(1);
    expect(searchBody.records[0]).toMatchObject({
      personalId: '900001',
      cidMasked: '1-2345-6789X-XX-X',
      hospcode: 'GA0000588',
      unitName: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
      firstName: 'ทดสอบ',
      lastName: 'หนึ่ง',
      diseaseCount: 1,
    });

    // 5. Detail endpoint: decrypts CID & doctor1Cid for ADMIN + writes VIEW_PERSONAL_DETAIL without PII
    const detailRes = await app.request(
      '/api/personal/900001',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(detailRes.status).toBe(200);
    const detail = personalDetailResponseSchema.parse(await detailRes.json());
    expect(detail.cid).toBe(SYNTHETIC_CITIZEN_1_CID);
    expect(detail.doctor1Cid).toBe(SYNTHETIC_OSM_CID);
    expect(detail.diseases).toEqual(['โรคเบาหวาน']);

    const auditRow = await env.DB.prepare(
      "SELECT email, action, details FROM audit_log WHERE action = 'VIEW_PERSONAL_DETAIL' ORDER BY id DESC LIMIT 1",
    ).first<{ email: string; action: string; details: string }>();
    expect(auditRow).toEqual({
      email: 'psn-admin@example.test',
      action: 'VIEW_PERSONAL_DETAIL',
      details: 'personal_id=900001',
    });

    // 6. Stage 1 re-sync with 900002 removed from upstream -> soft-deactivates 900002, preserves unmasked name of 900001
    const appAfterDelete = createApp({
      fetchFn: createMockUpstreamFetch([listRows[0]!], modals),
      now: () => FIXED_NOW_MS + 60_000,
    });
    const resyncRes = await appAfterDelete.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 3, fullScan: true }),
      },
      testEnv,
    );
    expect(resyncRes.status).toBe(200);
    const resyncBody = personalSyncListBatchResponseSchema.parse(await resyncRes.json());
    expect(resyncBody.completed).toBe(true);
    expect(resyncBody.deactivatedCount).toBe(1);

    const statusAfter = personalSyncStatusResponseSchema.parse(
      await (
        await appAfterDelete.request(
          '/api/sync/personal/status',
          { headers: { Authorization: `Bearer ${TEST_RUNNER_TOKEN}` } },
          testEnv,
        )
      ).json(),
    );
    expect(statusAfter.activeCount).toBe(1);
    expect(statusAfter.inactiveCount).toBe(1);

    // Unmasked name of 900001 must NOT be overwritten by masked list name
    const checkName = await env.DB.prepare(
      "SELECT first_name, last_name, is_active FROM personal_records WHERE personal_id = '900001'",
    ).first<{ first_name: string; last_name: string; is_active: number }>();
    expect(checkName).toEqual({ first_name: 'ทดสอบ', last_name: 'หนึ่ง', is_active: 1 });

    // 7. Regression guard: partial/non-fullScan OR empty upstream scan must NEVER deactivate active rows,
    //    and repeated Stage 1 hash changes before Stage 2 runs must NOT overwrite unmasked Stage 2 names
    const changedListRow = makeListRow({
      id: '900001',
      cid: SYNTHETIC_CITIZEN_1_CID,
      maskedCid: '1-2345-6789X-XX-X',
      firstNameMasked: 'ทด**',
      lastNameMasked: 'หนึ**',
      tambon: 'บ้านกลาง',
      status: 'อัปเดตสถานะใหม่',
    });
    const appChanged = createApp({
      fetchFn: createMockUpstreamFetch([changedListRow], modals),
      now: () => FIXED_NOW_MS + 120_000,
    });
    await appChanged.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 3, fullScan: false }),
      },
      testEnv,
    );
    // Second hash change before Stage 2 re-runs
    const changedListRow2 = makeListRow({
      id: '900001',
      cid: SYNTHETIC_CITIZEN_1_CID,
      maskedCid: '1-2345-6789X-XX-X',
      firstNameMasked: 'ทด**',
      lastNameMasked: 'หนึ**',
      tambon: 'บ้านกลาง',
      status: 'อัปเดตสถานะรอบสอง',
    });
    const appChanged2 = createApp({
      fetchFn: createMockUpstreamFetch([changedListRow2], modals),
      now: () => FIXED_NOW_MS + 180_000,
    });
    await appChanged2.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 3, fullScan: false }),
      },
      testEnv,
    );
    const preservedRow = await env.DB.prepare(
      "SELECT first_name, last_name, detail_synced_at, is_active FROM personal_records WHERE personal_id = '900001'",
    ).first<{
      first_name: string;
      last_name: string;
      detail_synced_at: string | null;
      is_active: number;
    }>();
    expect(preservedRow).toEqual({
      first_name: 'ทดสอบ',
      last_name: 'หนึ่ง',
      detail_synced_at: null,
      is_active: 1,
    });

    // Empty upstream scan must NEVER wipe active rows even with fullScan=true
    const appEmpty = createApp({
      fetchFn: createMockUpstreamFetch([], modals),
      now: () => FIXED_NOW_MS + 240_000,
    });
    const emptyRes = await appEmpty.request(
      '/api/sync/personal/sync-list-batch',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ start: 0, length: 25, maxPages: 3, fullScan: true }),
      },
      testEnv,
    );
    expect(emptyRes.status).toBe(200);
    const emptyBody = personalSyncListBatchResponseSchema.parse(await emptyRes.json());
    expect(emptyBody.deactivatedCount).toBe(0);
    const stillActive = await env.DB.prepare(
      "SELECT is_active FROM personal_records WHERE personal_id = '900001'",
    ).first<{ is_active: number }>();
    expect(stillActive?.is_active).toBe(1);

    // 8. Fails closed with 503 when PERSONAL_PII_KEY is missing
    const noKeyEnv = buildPersonalEnv({ PERSONAL_PII_KEY: '' });
    const noKeyRes = await app.request(
      '/api/personal/900001',
      { headers: { Cookie: cookies.adminCookie } },
      noKeyEnv,
    );
    expect(noKeyRes.status).toBe(503);
  });

  it('serves GET /api/personal/analytics (detail-synced denominator, zero PII, 4-tier RBAC) and GET /api/personal?doctorGap=...', async () => {
    const cookies = await seedRolesAndUnits();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO units (code, name, tambon, hospcode9, active) VALUES ('00589', 'โรงพยาบาลส่งเสริมสุขภาพตำบลหัวเมือง', 'หัวเมือง', 'GA0000589', 1)",
      ),
      // 4 detail-synced active rows (including 1 unassigned hospcode) + 1 pending Stage 1 active row + 1 inactive row
      env.DB.prepare(
        `INSERT INTO personal_records (
           personal_id, cid_masked, hospcode, prefix, first_name, last_name, tambon,
           doctor1_name, doctor2_name, doctor3_name,
           elderly_group, osk_status, diseases_json, is_active, detail_synced_at
         ) VALUES
         ('800001', '1-1111-1111X-XX-X', 'GA0000588', 'นาง', 'ผู้สูงอายุ', 'ติดเตียง', 'บ้านกลาง',
          '', 'นางสาวหมอสอง', 'นพ.หมอสาม', 'กลุ่มติดเตียง', 'เป็นสมาชิก', '["โรคเบาหวาน","โรคความดันโลหิตสูง"]', 1, '2026-12-23T01:00:00Z'),
         ('800002', '2-2222-2222X-XX-X', 'GA0000588', 'นาย', 'ผู้สูงอายุ', 'ติดบ้าน', 'บ้านกลาง',
          'นายอสม หนึ่ง', '', 'นพ.หมอสาม', 'กลุ่มติดบ้าน', 'ไม่เป็นสมาชิก', '["โรคเบาหวาน"]', 1, '2026-12-23T01:00:00Z'),
         ('800003', '3-3333-3333X-XX-X', 'GA0000589', 'นาง', 'ผู้สูงอายุ', 'ติดสังคม', 'หัวเมือง',
          'นายอสม สอง', 'นางสาวหมอสอง', '', 'กลุ่มติดสังคม', 'เป็นสมาชิก', '["ไม่ทราบ / ไม่ระบุ"]', 1, '2026-12-23T01:00:00Z'),
         ('800004', '4-4444-4444X-XX-X', '', 'นาย', 'รอรายละเอียด', 'ยังไม่ซิงก์', 'บ้านกลาง',
          '', '', '', '', '', '[]', 1, NULL),
         ('800005', '5-5555-5555X-XX-X', 'GA0000588', 'นาย', 'ไม่ใช้งาน', 'ปิดแล้ว', 'บ้านกลาง',
          '', '', '', 'กลุ่มติดเตียง', 'เป็นสมาชิก', '["โรคเบาหวาน"]', 0, '2026-12-23T01:00:00Z'),
         ('800006', '6-6666-6666X-XX-X', '', 'นาย', 'ไม่มีสังกัด', 'ซิงก์แล้ว', 'หัวเมือง',
          'นายอสม สาม', 'นางสาวหมอสอง', 'นพ.หมอสาม', 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ', 'ไม่เป็นสมาชิก', '["ไม่ทราบ / ไม่ระบุ"]', 1, '2026-12-23T01:00:00Z')`,
      ),
    ]);

    const app = createApp({ now: () => FIXED_NOW_MS });
    const testEnv = buildPersonalEnv();

    // RBAC: UNIT_ADMIN / STAFF -> 403; runner -> 401; SUPER_ADMIN & ADMIN -> 200
    expect(
      (
        await app.request(
          '/api/personal/analytics',
          { headers: { Cookie: cookies.superCookie } },
          testEnv,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          '/api/personal/analytics',
          { headers: { Cookie: cookies.unitCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/personal/analytics',
          { headers: { Cookie: cookies.staffCookie } },
          testEnv,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          '/api/personal/analytics',
          { headers: { Authorization: `Bearer ${TEST_RUNNER_TOKEN}` } },
          testEnv,
        )
      ).status,
    ).toBe(401);

    const analyticsRes = await app.request(
      '/api/personal/analytics',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(analyticsRes.status).toBe(200);
    const rawText = await analyticsRes.text();
    // Zero citizen names or masked CIDs in analytics JSON
    expect(rawText).not.toContain('ติดเตียง');
    expect(rawText).not.toContain('รอรายละเอียด');
    expect(rawText).not.toContain('1-1111-1111X-XX-X');

    const analytics = personalAnalyticsResponseSchema.parse(JSON.parse(rawText));
    expect(analytics.totals).toEqual({
      activeTotal: 5,
      detailSyncedTotal: 4,
      detailPendingTotal: 1,
      detailCoveragePercent: 80,
      elderlySocial: 1,
      elderlyHome: 1,
      elderlyBedridden: 1,
      elderlyUnspecified: 1,
      oskMember: 2,
      oskNonMember: 2,
      withChronicDisease: 2,
      missingDoctor1: 1,
      missingDoctor2: 1,
      missingDoctor3: 1,
      missingAnyDoctor: 3,
    });

    const diabetesRow = analytics.diseases.find((d) => d.label === 'โรคเบาหวาน');
    const htRow = analytics.diseases.find((d) => d.label === 'โรคความดันโลหิตสูง');
    expect(diabetesRow).toMatchObject({ count: 2, percent: 50 });
    expect(htRow).toMatchObject({ count: 1, percent: 25 });

    const unit588 = analytics.byUnit.find((u) => u.key === 'GA0000588');
    expect(unit588).toMatchObject({
      key: 'GA0000588',
      label: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง',
      total: 2,
      elderlyBedridden: 1,
      elderlyHome: 1,
      oskMember: 1,
      withChronicDisease: 2,
      missingDoctor1: 1,
      missingDoctor2: 1,
      missingDoctor3: 0,
      missingAnyDoctor: 2,
    });
    // Trailing unassigned hospcode row appears last in byUnit
    const lastUnit = analytics.byUnit[analytics.byUnit.length - 1];
    expect(lastUnit).toMatchObject({
      key: '__UNASSIGNED__',
      isUnassigned: true,
      total: 1,
    });

    const tambonHuamuang = analytics.byTambon.find((t) => t.key === 'หัวเมือง');
    expect(tambonHuamuang).toMatchObject({
      key: 'หัวเมือง',
      total: 2,
      elderlySocial: 1,
      missingDoctor3: 1,
      missingAnyDoctor: 1,
    });

    // doctorGap filters exclude pending row (800004) and filter each doctor tier accurately
    const d1Res = await app.request(
      '/api/personal?doctorGap=missing_doctor1',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(d1Res.status).toBe(200);
    expect(
      personalListResponseSchema.parse(await d1Res.json()).records.map((r) => r.personalId),
    ).toEqual(['800001']);

    const d2Res = await app.request(
      '/api/personal?doctorGap=missing_doctor2',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(d2Res.status).toBe(200);
    expect(
      personalListResponseSchema.parse(await d2Res.json()).records.map((r) => r.personalId),
    ).toEqual(['800002']);

    const d3Res = await app.request(
      '/api/personal?doctorGap=missing_doctor3',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(d3Res.status).toBe(200);
    expect(
      personalListResponseSchema.parse(await d3Res.json()).records.map((r) => r.personalId),
    ).toEqual(['800003']);

    const anyRes = await app.request(
      '/api/personal?doctorGap=missing_any',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(anyRes.status).toBe(200);
    const anyList = personalListResponseSchema.parse(await anyRes.json());
    expect(anyList.total).toBe(3);
    expect(anyList.records.map((r) => r.personalId).sort()).toEqual(['800001', '800002', '800003']);

    // Invalid doctorGap fails closed with 400 BAD_REQUEST
    const badGap = await app.request(
      '/api/personal?doctorGap=invalid_gap',
      { headers: { Cookie: cookies.adminCookie } },
      testEnv,
    );
    expect(badGap.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await badGap.json()).error.code).toBe('BAD_REQUEST');
  });
});
