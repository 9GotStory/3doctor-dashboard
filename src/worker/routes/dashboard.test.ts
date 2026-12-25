import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  budgetYearsResponseSchema,
  elderlyJsonResponseSchema,
  elderlyScreenedListResponseSchema,
  ncdsResponseSchema,
  tambonsResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T09:00:00+07:00'); // Thai fiscal year 2570
const SYNTH_HASH_2569 = 'a'.repeat(64);
const SYNTH_HASH_2570 = 'b'.repeat(64);

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}` };
}

describe('Dashboard API routes (/api/budget-years, /tambons, /ncds, /elderly, /elderly/screened)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: 'synthetic-runner-token-dashboard-test',
  };

  let adminCookie = '';
  let unitAdminCookie = '';
  let staffCookie = '';
  let noTambonStaffCookie = '';
  let revocableStaffCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM ncds_records'),
      env.DB.prepare('DELETE FROM carb_records'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM elderly_ok_records'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare('DELETE FROM villages'),
      env.DB.prepare('DELETE FROM units'),

      // Units for ADR-0009 service-unit scoping
      env.DB.prepare(
        "INSERT OR REPLACE INTO units (code, name, tambon, active) VALUES ('U-BK', 'รพ.สต.บ้านกลาง', 'บ้านกลาง', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO units (code, name, tambon, active) VALUES ('U-BN', 'รพ.สต.บ้านหนุน', 'บ้านหนุน', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO units (code, name, tambon, active) VALUES ('U-HM', 'รพ.สต.ห้วยหม้าย', 'ห้วยหม้าย', 1)",
      ),

      // Users covering all RBAC + scoping tiers (ADR-0009 unit_code binding)
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('dash-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('dash-unit@example.test', 'บ้านกลาง, บ้านหนุน', 'U-BK, U-BN', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('dash-staff@example.test', 'บ้านกลาง', 'U-BK', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('dash-notambon@example.test', '', '', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('dash-revoke@example.test', 'บ้านกลาง', 'U-BK', 'STAFF', 1)",
      ),

      // Sync runs (2569 complete, 2570 CARB + ELDERLY_OK active, 2570 NCDS staged only)
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-ncds-69', '2569', 'NCDS', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-carb-69', '2569', 'CARB', 'committed', ?, 2, 2)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-wait-69', '2569', 'ELDERLY_WAIT', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-ok-69', '2569', 'ELDERLY_OK', 'committed', ?, 4, 4)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-carb-70', '2570', 'CARB', 'committed', ?, 1, 1)",
      ).bind(SYNTH_HASH_2570),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('r-ok-70', '2570', 'ELDERLY_OK', 'committed', ?, 105, 105)",
      ).bind(SYNTH_HASH_2570),

      // sync_meta
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'NCDS', 'r-ncds-69', ?, 3, '30/09/2569 17:00', '✅ สำเร็จ — 3 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'CARB', 'r-carb-69', ?, 2, '30/09/2569 17:01', '✅ สำเร็จ — 2 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'ELDERLY_WAIT', 'r-wait-69', ?, 3, '30/09/2569 17:02', '✅ สำเร็จ — 3 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'ELDERLY_OK', 'r-ok-69', ?, 4, '30/09/2569 17:03', '✅ สำเร็จ — 4 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2570', 'CARB', 'r-carb-70', ?, 1, '05/10/2570 08:00', '✅ สำเร็จ — 1 แถว')",
      ).bind(SYNTH_HASH_2570),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2570', 'ELDERLY_OK', 'r-ok-70', ?, 105, '05/10/2570 08:05', '✅ สำเร็จ — 105 แถว')",
      ).bind(SYNTH_HASH_2570),

      // 2569 NCDS
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-ncds-69', 0, 'บ้านกลาง', 'U-BK', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'กานดา ใจดีมาก',
          ผู้คัดกรอง: 'พยาบาล หนึ่ง',
          'อสม.รับผิดชอบ': 'อาสาสมัคร กข',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-ncds-69', 1, 'บ้านหนุน', 'U-BN', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'ประเสริฐ บ้านหนุน',
          ชื่อ: 'ประเสริฐ',
          ตำบล: 'บ้านหนุน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-ncds-69', 2, 'ห้วยหม้าย', 'U-HM', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นางสาว',
          'ชื่อ-นามสกุล': 'สุดารัตน์ ห้วยหม้าย',
          ตำบล: 'ห้วยหม้าย',
        }),
      ),

      // 2569 & 2570 CARB
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-carb-69', 0, 'บ้านกลาง', 'U-BK', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'วิไลวรรณ คาร์บหกเก้า',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-carb-69', 1, 'ห้วยหม้าย', 'U-HM', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'สมศักดิ์ ห้วยหม้าย',
          ตำบล: 'ห้วยหม้าย',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'r-carb-70', 0, 'บ้านกลาง', 'U-BK', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'วิไลวรรณ คาร์บเจ็ดศูนย์',
          ตำบล: 'บ้านกลาง',
        }),
      ),

      // 2569 ELDERLY_WAIT
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-wait-69', 0, 'บ้านกลาง', 'U-BK', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'คุณตา รอบ้านกลาง',
          'อสม.รับผิดชอบ': 'อสม บ้านกลาง',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-wait-69', 1, 'บ้านหนุน', 'U-BN', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'คุณยาย รอบ้านหนุน',
          'อสม.รับผิดชอบ': 'อสม บ้านหนุน',
          ตำบล: 'บ้านหนุน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'r-wait-69', 2, 'ห้วยหม้าย', 'U-HM', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'คุณปู่ รอห้วยหม้าย',
          ตำบล: 'ห้วยหม้าย',
        }),
      ),

      // 2569 ELDERLY_OK (4 rows across 3 tambons, testing all 9 dims)
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'r-ok-69', 0, 'บ้านกลาง', 'U-BK', 'นาง', 'สมศรี บ้านกลางหนึ่ง', '2494', 'ปกติ', 'ผู้คัดกรอง บ้านกลาง', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'r-ok-69', 1, 'บ้านกลาง', 'U-BK', 'นาย', 'สมหมาย บ้านกลางสอง', '2489', 'เสี่ยง', 'ผู้คัดกรอง บ้านกลาง', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'r-ok-69', 2, 'บ้านหนุน', 'U-BN', 'นางสาว', 'สมปอง บ้านหนุน', '2491', 'เสี่ยง', 'ผู้คัดกรอง บ้านหนุน', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'r-ok-69', 3, 'ห้วยหม้าย', 'U-HM', 'นาย', 'สมบัติ ห้วยหม้าย', '2487', 'ปกติ', 'ผู้คัดกรอง ห้วยหม้าย', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'เสี่ยง')",
      ),
    ]);

    // 105 rows for 2570 ELDERLY_OK (pagination tests)
    await env.DB.batch(
      Array.from({ length: 105 }, (_, i) => {
        const tambon = i < 70 ? 'บ้านกลาง' : 'บ้านหนุน';
        const unitCode = i < 70 ? 'U-BK' : 'U-BN';
        const summary = i % 2 === 0 ? 'ปกติ' : 'เสี่ยง';
        return env.DB.prepare(
          "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'r-ok-70', ?, ?, ?, 'นาง', ?, '2492', ?, ?, 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ')",
        ).bind(
          i,
          tambon,
          unitCode,
          `ผู้สูงอายุสองเจ็ดศูนย์ รายที่${i + 1}`,
          summary,
          `ผู้คัดกรอง รายที่${i + 1}`,
        );
      }),
    );

    adminCookie = (await createSession(env.DB, 'dash-super@example.test', FIXED_NOW_MS)).rawToken;
    unitAdminCookie = (await createSession(env.DB, 'dash-unit@example.test', FIXED_NOW_MS))
      .rawToken;
    staffCookie = (await createSession(env.DB, 'dash-staff@example.test', FIXED_NOW_MS)).rawToken;
    noTambonStaffCookie = (await createSession(env.DB, 'dash-notambon@example.test', FIXED_NOW_MS))
      .rawToken;
    revocableStaffCookie = (await createSession(env.DB, 'dash-revoke@example.test', FIXED_NOW_MS))
      .rawToken;
  });

  it('rejects unauthenticated requests, Bearer runner tokens, and revoked users across all dashboard routes', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });
    const paths = [
      '/api/budget-years',
      '/api/tambons',
      '/api/ncds',
      '/api/carb/summary',
      '/api/elderly',
      '/api/elderly/screened',
    ];

    for (const path of paths) {
      const unauth = await app.request(`${HTTPS_ORIGIN}${path}`, {}, testEnv);
      expect(unauth.status).toBe(401);
      expect(apiErrorEnvelopeSchema.parse(await unauth.json()).error.code).toBe('UNAUTHORIZED');

      // Sync runner bearer token must NEVER access dashboard read endpoints
      const bearer = await app.request(
        `${HTTPS_ORIGIN}${path}`,
        { headers: { Authorization: `Bearer ${testEnv.SYNC_RUNNER_TOKEN}` } },
        testEnv,
      );
      expect(bearer.status).toBe(401);
    }

    // Revoking user immediately denies access on dashboard endpoints
    await env.DB.prepare(
      "UPDATE users SET active = 0 WHERE email = 'dash-revoke@example.test'",
    ).run();
    const revokedRes = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=2569`,
      { headers: cookieHeader(revocableStaffCookie) },
      testEnv,
    );
    expect(revokedRes.status).toBe(401);
  });

  it('GET /api/budget-years returns descending fiscal years and sets Cache-Control: no-store', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    const res = await app.request(
      `${HTTPS_ORIGIN}/api/budget-years`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    expect(budgetYearsResponseSchema.parse(await res.json())).toEqual({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2569'],
      syncedYears: ['2570', '2569'],
    });
  });

  it('GET /api/tambons validates budgetYear, applies scope, and falls back to newest synced NCDS year', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // Invalid budgetYear -> 400 fail-closed
    for (const badYear of ['2026', '2564', '2651', 'abc', '2569;DROP']) {
      const bad = await app.request(
        `${HTTPS_ORIGIN}/api/tambons?budgetYear=${encodeURIComponent(badYear)}`,
        { headers: cookieHeader(adminCookie) },
        testEnv,
      );
      expect(bad.status).toBe(400);
      expect(apiErrorEnvelopeSchema.parse(await bad.json()).error.code).toBe('BAD_REQUEST');
    }

    // SUPER_ADMIN for 2570 (no active 2570 NCDS) falls back to 2569 NCDS
    const adminRes = await app.request(
      `${HTTPS_ORIGIN}/api/tambons?budgetYear=2570`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(adminRes.status).toBe(200);
    expect(tambonsResponseSchema.parse(await adminRes.json())).toEqual({
      budgetYear: '2570',
      tambons: ['บ้านกลาง', 'บ้านหนุน', 'ห้วยหม้าย'],
    });

    // UNIT_ADMIN sees only their 2 assigned tambons
    const unitRes = await app.request(
      `${HTTPS_ORIGIN}/api/tambons?budgetYear=2569`,
      { headers: cookieHeader(unitAdminCookie) },
      testEnv,
    );
    expect(tambonsResponseSchema.parse(await unitRes.json())).toEqual({
      budgetYear: '2569',
      tambons: ['บ้านกลาง', 'บ้านหนุน'],
    });

    // Fail-closed STAFF with empty tambon gets []
    const noTambonRes = await app.request(
      `${HTTPS_ORIGIN}/api/tambons?budgetYear=2569`,
      { headers: cookieHeader(noTambonStaffCookie) },
      testEnv,
    );
    expect(tambonsResponseSchema.parse(await noTambonRes.json())).toEqual({
      budgetYear: '2569',
      tambons: [],
    });
  });

  it('GET /api/ncds enforces the fiscal year and Service-Unit Scoping, and gives unit users the names of their own units', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // Invalid budgetYear -> 400
    const badNcds = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=invalid`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(badNcds.status).toBe(400);

    // SUPER_ADMIN sees 2569 NCDS across all 3 tambons
    const superNcdsRes = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=2569`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(superNcdsRes.status).toBe(200);
    const superNcds = ncdsResponseSchema.parse(await superNcdsRes.json());
    expect(superNcds.total).toBe(3);
    expect(superNcds.records[0]?.['ชื่อ-นามสกุล']).toBe('กานดา ใจดีมาก');

    // UNIT_ADMIN sees only บ้านกลาง + บ้านหนุน with full names, and nothing of ห้วยหม้าย
    const unitNcdsRes = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=2569`,
      { headers: cookieHeader(unitAdminCookie) },
      testEnv,
    );
    expect(unitNcdsRes.status).toBe(200);
    const unitRawText = await unitNcdsRes.text();
    expect(unitRawText).not.toContain('ห้วยหม้าย');

    const unitNcds = ncdsResponseSchema.parse(JSON.parse(unitRawText));
    expect(unitNcds.total).toBe(2);
    expect(unitNcds.records[0]?.['คำนำหน้า']).toBe('นาง');
    expect(unitNcds.records[0]?.['ชื่อ-นามสกุล']).toBe('กานดา ใจดีมาก');
    expect(unitNcds.records[0]?.['ผู้คัดกรอง']).toBe('พยาบาล หนึ่ง');
    expect(unitNcds.records[0]?.['อสม.รับผิดชอบ']).toBe('อาสาสมัคร กข');
    expect(unitNcds.records[1]?.['ชื่อ']).toBe('ประเสริฐ');

    // Fail-closed STAFF with empty tambon gets 0 rows
    const noTambonRes = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=2569`,
      { headers: cookieHeader(noTambonStaffCookie) },
      testEnv,
    );
    expect(ncdsResponseSchema.parse(await noTambonRes.json())).toMatchObject({
      budgetYear: '2569',
      total: 0,
      records: [],
    });
  });

  it('GET /api/elderly aggregates SQL 9-dim summary, returns no names, preserves allTambons before UI filter, and blocks scope escape', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // UNIT_ADMIN (บ้านกลาง, บ้านหนุน) filters UI to บ้านกลาง -> allTambons keeps both, data narrows to บ้านกลาง
    const res = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2569&tambon=${encodeURIComponent('บ้านกลาง')}`,
      { headers: cookieHeader(unitAdminCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain('คุณตา รอบ้านกลาง');
    expect(rawText).not.toContain('อสม บ้านกลาง');
    expect(rawText).not.toContain('ห้วยหม้าย');
    expect(rawText).not.toContain('เลขบัตรประชาชน');

    const body = elderlyJsonResponseSchema.parse(JSON.parse(rawText));
    expect(body.budgetYear).toBe('2569');
    expect(body.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน']);
    expect(body.screened.total).toBe(2);
    expect(body.screened.summary?.normal).toBe(1);
    expect(body.screened.summary?.risk).toBe(1);
    expect(body.screened.summary?.tambons).toEqual([{ name: 'บ้านกลาง', normal: 1, risk: 1 }]);
    expect(body.screened.summary?.dimCounts['ด้านที่ 1']).toEqual({ total: 2, risk: 1 });
    expect(body.screened.summary?.dimCounts['ด้านที่ 9']).toEqual({ total: 2, risk: 1 });
    if ('records' in body.wait) {
      expect(body.wait.total).toBe(1);
      expect(body.wait.records).toEqual([]);
    } else {
      expect.unreachable('Expected wait summary');
    }

    // Lazy GET /api/elderly/wait returns the wait record with the full name
    const waitRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2569&tambon=${encodeURIComponent('บ้านกลาง')}`,
      { headers: cookieHeader(unitAdminCookie) },
      testEnv,
    );
    expect(waitRes.status).toBe(200);
    const waitBody = (await waitRes.json()) as {
      total: number;
      records: Array<Record<string, unknown>>;
    };
    expect(waitBody.total).toBe(1);
    expect(waitBody.records[0]?.['ชื่อ-นามสกุล']).toBe('คุณตา รอบ้านกลาง');

    // Scope escape attempt: STAFF (บ้านกลาง) asks for ?tambon=ห้วยหม้าย -> 0 rows, never widens scope
    const escapeRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2569&tambon=${encodeURIComponent('ห้วยหม้าย')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(escapeRes.status).toBe(200);
    const escapeBody = elderlyJsonResponseSchema.parse(await escapeRes.json());
    expect(escapeBody.allTambons).toEqual(['บ้านกลาง']);
    expect(escapeBody.screened.total).toBe(0);
    expect(escapeBody.screened.summary?.tambons).toEqual([]);
    if ('records' in escapeBody.wait) {
      expect(escapeBody.wait.total).toBe(0);
    }

    // Multi-tambon comma-separated AND repeated ?tambon=A&tambon=B filter for SUPER_ADMIN
    const multiRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2569&tambon=${encodeURIComponent('บ้านกลาง,ห้วยหม้าย')}`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const multiBody = elderlyJsonResponseSchema.parse(await multiRes.json());
    expect(multiBody.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน', 'ห้วยหม้าย']);
    expect(multiBody.screened.total).toBe(3);
    expect(multiBody.screened.summary?.dimCounts['ด้านที่ 9']).toEqual({ total: 3, risk: 2 });

    const repeatedRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2569&tambon=${encodeURIComponent('บ้านกลาง')}&tambon=${encodeURIComponent('ห้วยหม้าย')}`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const repeatedBody = elderlyJsonResponseSchema.parse(await repeatedRes.json());
    expect(repeatedBody.screened.total).toBe(3);
    expect(repeatedBody.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน', 'ห้วยหม้าย']);

    // Partial sync (2570 has ELDERLY_OK active, ELDERLY_WAIT unsynced) & unsynced year (2568)
    const partialRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const partialBody = elderlyJsonResponseSchema.parse(await partialRes.json());
    expect(partialBody.screened.total).toBe(105);
    expect('records' in partialBody.wait && partialBody.wait.total).toBe(0);

    const unsyncedRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2568`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const unsyncedBody = elderlyJsonResponseSchema.parse(await unsyncedRes.json());
    expect(unsyncedBody.screened.summary).toBeNull();
    expect(unsyncedBody.allTambons).toEqual([]);

    // Oversized tambon list (> 50) rejected with 400
    const tooManyTambons = Array.from({ length: 51 }, (_, i) => `ตำบล${i}`).join(',');
    const tooManyRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2569&tambon=${encodeURIComponent(tooManyTambons)}`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(tooManyRes.status).toBe(400);
  });

  it('GET /api/elderly/screened validates params, paginates 50/page in SQL, and keeps STAFF inside their own unit', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // Invalid params -> 400
    for (const qs of [
      'budgetYear=2025',
      'page=0',
      'page=-1',
      'page=abc',
      'page=1.5',
      'resultFilter=invalid',
    ]) {
      const bad = await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?${qs}`,
        { headers: cookieHeader(adminCookie) },
        testEnv,
      );
      expect(bad.status).toBe(400);
      expect(apiErrorEnvelopeSchema.parse(await bad.json()).error.code).toBe('BAD_REQUEST');
    }

    // SUPER_ADMIN default page (omitted -> page 1), middle page (page=2), and last page (page=3)
    const pDefaultRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const pDefault = elderlyScreenedListResponseSchema.parse(await pDefaultRes.json());
    expect(pDefault.page).toBe(1);
    expect(pDefault.records).toHaveLength(50);
    expect(pDefault.records[0]?.name).toBe('ผู้สูงอายุสองเจ็ดศูนย์ รายที่1');

    const p2Res = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&page=2`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const p2 = elderlyScreenedListResponseSchema.parse(await p2Res.json());
    expect(p2.page).toBe(2);
    expect(p2.records).toHaveLength(50);
    expect(p2.records[0]?.name).toBe('ผู้สูงอายุสองเจ็ดศูนย์ รายที่51');

    const p3Res = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&page=3`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(p3Res.status).toBe(200);
    const p3 = elderlyScreenedListResponseSchema.parse(await p3Res.json());
    expect(p3.total).toBe(105);
    expect(p3.page).toBe(3);
    expect(p3.pages).toBe(3);
    expect(p3.records).toHaveLength(5);
    expect(p3.records[0]?.name).toBe('ผู้สูงอายุสองเจ็ดศูนย์ รายที่101');

    // tambon filter + resultFilter=ปกติ + scope escape block on /api/elderly/screened
    const normalUnitRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2569&tambon=${encodeURIComponent('บ้านกลาง')}&resultFilter=${encodeURIComponent('ปกติ')}`,
      { headers: cookieHeader(unitAdminCookie) },
      testEnv,
    );
    const normalUnit = elderlyScreenedListResponseSchema.parse(await normalUnitRes.json());
    expect(normalUnit.total).toBe(1);
    expect(normalUnit.records[0]?.name).toBe('สมศรี บ้านกลางหนึ่ง');

    const escapeScreenedRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2569&tambon=${encodeURIComponent('ห้วยหม้าย')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(elderlyScreenedListResponseSchema.parse(await escapeScreenedRes.json())).toEqual({
      budgetYear: '2569',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    });

    // Page beyond max clamps to last page
    const clampRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&page=500`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    const clamped = elderlyScreenedListResponseSchema.parse(await clampRes.json());
    expect(clamped.page).toBe(3);
    expect(clamped.records).toHaveLength(5);

    // STAFF scoped to บ้านกลาง + resultFilter=เสี่ยง in 2569 -> 1 row with full names, nothing of another unit
    const staffRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2569&page=1&resultFilter=${encodeURIComponent('เสี่ยง')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(staffRes.status).toBe(200);
    const staffRaw = await staffRes.text();
    expect(staffRaw).not.toContain('บ้านหนุน');

    const staffBody = elderlyScreenedListResponseSchema.parse(JSON.parse(staffRaw));
    expect(staffBody).toEqual({
      budgetYear: '2569',
      total: 1,
      page: 1,
      pages: 1,
      records: [
        {
          prefix: 'นาย',
          name: 'สมหมาย บ้านกลางสอง',
          birth: '2489',
          tambon: 'บ้านกลาง',
          screener: 'ผู้คัดกรอง บ้านกลาง',
          unitCode: 'U-BK',
          unitName: 'รพ.สต.บ้านกลาง',
        },
      ],
    });

    // Fail-closed STAFF with empty tambon gets 0 rows, page: 1, pages: 0
    const deniedRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&page=1`,
      { headers: cookieHeader(noTambonStaffCookie) },
      testEnv,
    );
    expect(elderlyScreenedListResponseSchema.parse(await deniedRes.json())).toEqual({
      budgetYear: '2570',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    });
  });

  // One name per service unit on each endpoint that returns names (ADR-0019)
  it.each([
    {
      path: '/api/ncds',
      names: { 'U-BK': 'กานดา ใจดีมาก', 'U-BN': 'ประเสริฐ บ้านหนุน', 'U-HM': 'สุดารัตน์ ห้วยหม้าย' },
    },
    {
      path: '/api/elderly/wait',
      names: { 'U-BK': 'คุณตา รอบ้านกลาง', 'U-BN': 'คุณยาย รอบ้านหนุน', 'U-HM': 'คุณปู่ รอห้วยหม้าย' },
    },
    {
      path: '/api/elderly/screened',
      names: { 'U-BK': 'ผู้คัดกรอง บ้านกลาง', 'U-HM': 'ผู้คัดกรอง ห้วยหม้าย' },
    },
    {
      path: '/api/elderly/action-plan',
      names: { 'U-BK': 'อสม บ้านกลาง', 'U-BN': 'อสม บ้านหนุน' },
    },
  ])(
    'GET $path gives each role full names inside its scope and none outside it',
    async ({ path, names }) => {
      const app = createApp({ now: () => FIXED_NOW_MS });
      const readers = [
        { cookie: adminCookie, units: ['U-BK', 'U-BN', 'U-HM'] },
        { cookie: unitAdminCookie, units: ['U-BK', 'U-BN'] },
        { cookie: staffCookie, units: ['U-BK'] },
        { cookie: noTambonStaffCookie, units: [] },
      ];
      for (const { cookie, units } of readers) {
        const res = await app.request(
          `${HTTPS_ORIGIN}${path}?budgetYear=2569`,
          { headers: cookieHeader(cookie) },
          testEnv,
        );
        expect(res.status).toBe(200);
        const text = await res.text();
        const seen = Object.entries(names).filter(([, name]) => text.includes(name));
        expect(seen.map(([unit]) => unit)).toEqual(
          Object.keys(names).filter((unit) => units.includes(unit)),
        );
        expect(text).not.toContain('**');
      }
    },
  );

  it('no longer serves GET /api/carb, which listed every volunteer by name', async () => {
    const res = await createApp({ now: () => FIXED_NOW_MS }).request(
      `${HTTPS_ORIGIN}/api/carb?budgetYear=2569`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(res.status).toBe(404);
  });
});
