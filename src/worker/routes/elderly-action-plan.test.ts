import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  elderlyActionPlanResponseSchema,
  elderlyJsonResponseSchema,
  elderlyWaitListResponseSchema,
  maskName,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T09:00:00+07:00');
const SYNTH_HASH = 'd'.repeat(64);

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}` };
}

describe('Phase 4A Lazy Elderly Wait Pagination & Village/อสม. Action Plan (#32, ADR-0011)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: 'synthetic-runner-token-phase4a-test',
  };

  let superAdminCookie = '';
  let staffCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM elderly_ok_records'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare('DELETE FROM villages'),
      env.DB.prepare('DELETE FROM units'),

      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6415', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน', 'บ้านกลาง', 'GA0006415', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6416', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง', 'บ้านกลาง', 'GA0006416', 1)",
      ),

      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602010', '54060210', '540602', 'บ้านกลาง', 10, 'บ้านดอนชัย', '6415', 0, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602001', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านกลางเหนือ', '6416', 1, 1)",
      ),

      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p4a-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p4a-staff@example.test', 'บ้านกลาง', '6415', 'STAFF', 1)",
      ),

      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p4a-wait', '2570', 'ELDERLY_WAIT', 'committed', ?, 4, 4)",
      ).bind(SYNTH_HASH),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p4a-ok', '2570', 'ELDERLY_OK', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH),

      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'ELDERLY_WAIT', 'p4a-wait', '2026-10-15T08:10:00Z', 'ok')",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'ELDERLY_OK', 'p4a-ok', '2026-10-15T08:15:00Z', 'ok')",
      ),

      // 3 wait records in 6415 (2 in หมู่ 9 under อสม. สมหญิง วังดิน, 1 in หมู่ 10 under อสม. สมปอง ดอนชัย) + 1 in 6416
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p4a-wait', 0, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'กิตติ วังดินหนึ่ง',
          'อายุ (ปี)': 72,
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '09',
          'อสม.รับผิดชอบ': 'นางสมหญิง วังดิน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p4a-wait', 1, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'สุดา วังดินสอง',
          'อายุ (ปี)': 68,
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '9',
          'อสม.รับผิดชอบ': 'นางสมหญิง วังดิน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p4a-wait', 2, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'มานะ ดอนชัย',
          'อายุ (ปี)': 75,
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '10',
          'อสม.รับผิดชอบ': 'สมปอง ดอนชัย',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p4a-wait', 3, 'บ้านกลาง', '6416', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'อำไพ กลางเหนือ',
          'อายุ (ปี)': 70,
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '1',
          'อสม.รับผิดชอบ': 'สมชาย กลางเหนือ',
        }),
      ),

      // 3 screened records: 2 by สมหญิง วังดิน in 6415 (prefix stripped match -> 50% coverage: 2/(2+2)), 1 in 6416
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p4a-ok', 0, 'บ้านกลาง', '6415', 'นาย', 'คัดกรอง หนึ่ง', '2495', 'สมหญิง วังดิน', 'ปกติ', 'ปกติ', '', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p4a-ok', 1, 'บ้านกลาง', '6415', 'นาง', 'คัดกรอง สอง', '2496', 'สมหญิง วังดิน', 'เสี่ยง', 'เสี่ยง', '', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p4a-ok', 2, 'บ้านกลาง', '6416', 'นาย', 'คัดกรอง สาม', '2490', 'สมชาย กลางเหนือ', 'ปกติ', 'ปกติ', '', '', '', '', '', '', '', '')",
      ),
    ]);

    superAdminCookie = (await createSession(env.DB, 'p4a-super@example.test', FIXED_NOW_MS))
      .rawToken;
    staffCookie = (await createSession(env.DB, 'p4a-staff@example.test', FIXED_NOW_MS)).rawToken;
  });

  it('GET /api/elderly returns lightweight wait summary with empty records[]', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });
    const res = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    const body = elderlyJsonResponseSchema.parse(await res.json());
    expect('records' in body.wait && body.wait.total).toBe(4);
    expect('records' in body.wait && body.wait.records).toEqual([]);
    expect(body.screened.summary?.units?.find((u) => u.unitCode === '6415')).toMatchObject({
      screened: 2,
      wait: 3,
      coveragePercent: 40,
    });
  });

  it('GET /api/elderly/action-plan aggregates villages & screeners with PDPA masking and opaque screenerHash', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // STAFF scoped strictly to unit 6415 (sees 2 villages, 2 masked screeners, zero raw names)
    const staffRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/action-plan?budgetYear=2570`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(staffRes.status).toBe(200);
    const rawText = await staffRes.text();
    expect(rawText).not.toContain('สมหญิง วังดิน');
    expect(rawText).not.toContain('สมชาย กลางเหนือ');

    const body = elderlyActionPlanResponseSchema.parse(JSON.parse(rawText));
    expect(body.totals).toEqual({
      waitTotal: 3,
      screenedTotal: 2,
      villageCount: 2,
      screenerCount: 2,
    });
    expect(body.villages[0]).toMatchObject({
      villageKey: 'บ้านกลาง|9',
      villageNo: 9,
      villageName: 'บ้านวังดิน',
      waitCount: 2,
      screenerCount: 1,
    });
    expect(body.screeners[0]).toMatchObject({
      screenerName: maskName('นางสมหญิง วังดิน'),
      unitCode: '6415',
      waitCount: 2,
      screenedCount: 2,
      coveragePercent: 50,
    });
    expect(body.screeners[0]?.screenerHash).toMatch(/^[0-9a-f]{32}$/);

    // Use opaque screenerHash on GET /api/elderly/wait to fetch strictly that volunteer's 2 masked rows
    const hash = body.screeners[0]!.screenerHash;
    const waitByHashRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&screenerHash=${hash}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(waitByHashRes.status).toBe(200);
    const waitByHashRaw = await waitByHashRes.text();
    expect(waitByHashRaw).not.toContain('กิตติ วังดินหนึ่ง');
    expect(waitByHashRaw).not.toContain('สมหญิง วังดิน');

    const waitByHash = elderlyWaitListResponseSchema.parse(JSON.parse(waitByHashRaw));
    expect(waitByHash.total).toBe(2);
    expect(waitByHash.records[0]?.['ชื่อหมู่บ้าน']).toBe('บ้านวังดิน');
    expect(waitByHash.records[0]?.['หน่วยบริการ']).toBe('โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน');
    expect(waitByHash.records[0]?.['ชื่อ-นามสกุล']).toBe(maskName('กิตติ วังดินหนึ่ง'));
  });

  it('GET /api/elderly/wait supports village SQL filter, PDPA zero-oracle search, sort, fail-closed spoofing & 400 validation', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // 1. Village SQL filter preserves full scoped villages[] dropdown options
    const villageRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&village=${encodeURIComponent('บ้านกลาง|9')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(villageRes.status).toBe(200);
    const villageBody = elderlyWaitListResponseSchema.parse(await villageRes.json());
    expect(villageBody.total).toBe(2);
    expect(villageBody.villages.map((v) => v.villageNo)).toEqual([9, 10]);

    // 2. PDPA zero-oracle search: STAFF probing unmasked substring of citizen surname gets 0 rows,
    //    while searching village name or short unit name ('รพ.สต.บ้านวังดิน') works
    const oracleProbe = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&search=${encodeURIComponent('วังดินหนึ่ง')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(elderlyWaitListResponseSchema.parse(await oracleProbe.json()).total).toBe(0);

    const shortUnitSearch = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&search=${encodeURIComponent('รพ.สต.บ้านวังดิน')}`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(elderlyWaitListResponseSchema.parse(await shortUnitSearch.json()).total).toBe(3);

    // 3. SUPER_ADMIN can search full unmasked names and sort descending
    const superSort = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&unit=6415&sort=name_desc`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    const superSortBody = elderlyWaitListResponseSchema.parse(await superSort.json());
    expect(superSortBody.total).toBe(3);
    expect(superSortBody.records[0]?.['ชื่อ-นามสกุล']).toBe('สุดา วังดินสอง');

    // 4. Fail-closed unit spoofing on /wait and /action-plan
    const spoofWait = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&unit=6416`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(elderlyWaitListResponseSchema.parse(await spoofWait.json()).total).toBe(0);

    const spoofPlan = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/action-plan?budgetYear=2570&unit=6416`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(elderlyActionPlanResponseSchema.parse(await spoofPlan.json()).totals.waitTotal).toBe(0);

    // 5. 400 validation on malformed screenerHash, invalid sort, and malformed village
    const badHash = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&screenerHash=not-valid`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badHash.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await badHash.json()).error.code).toBe('BAD_REQUEST');

    const badSort = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&sort=drop_table`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badSort.status).toBe(400);

    const badVillage1 = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&village=${encodeURIComponent('บ้านกลาง|999')}`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badVillage1.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await badVillage1.json()).error.code).toBe('BAD_REQUEST');

    const badVillage2 = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&village=invalid`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badVillage2.status).toBe(400);

    // 6. SQL fast-path tambon sort works cleanly
    const tambonSort = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570&sort=tambon_desc`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(tambonSort.status).toBe(200);
    expect(elderlyWaitListResponseSchema.parse(await tambonSort.json()).total).toBe(4);
  });
});
