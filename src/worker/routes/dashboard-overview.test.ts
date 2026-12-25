import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  carbResponseSchema,
  dashboardOverviewResponseSchema,
  dashboardUnitsResponseSchema,
  elderlyJsonResponseSchema,
  elderlyScreenedListResponseSchema,
  maskName,
  ncdsResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T09:00:00+07:00'); // Thai fiscal year 2570
const SYNTH_HASH = 'c'.repeat(64);

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}` };
}

describe('Phase 3 Dashboard Unit Analytics & Executive Overview APIs (#30, ADR-0010)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: 'synthetic-runner-token-phase3-test',
  };

  let superAdminCookie = '';
  let adminCookie = '';
  let multiUnitCookie = '';
  let singleStaffCookie = '';
  let unscopedStaffCookie = '';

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

      // Units (2 units in บ้านกลาง + 1 unit in บ้านหนุน + 1 inactive unit)
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6415', 'รพ.สต.บ้านวังดิน', 'บ้านกลาง', 'GA0006415', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6416', 'รพ.สต.บ้านกลาง', 'บ้านกลาง', 'GA0006416', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6411', 'รพ.สต.บ้านหนุน', 'บ้านหนุน', 'GA0006411', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('9999', 'รพ.สต.ปิดใช้งาน', 'บ้านกลาง', '', 0)",
      ),

      // Villages mapped 1:1 to units
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602001', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านกลางเหนือ', '6416', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540601002', '54060102', '540601', 'บ้านหนุน', 2, 'บ้านหนุนใต้', '6411', 1, 1)",
      ),

      // Users
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p3-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p3-admin@example.test', '', '', 'ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p3-multi@example.test', 'บ้านกลาง,บ้านหนุน', '6415,6411', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p3-staff@example.test', 'บ้านกลาง', '6415', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p3-unscoped@example.test', '', '', 'STAFF', 1)",
      ),

      // Sync runs & sync_meta for 2570
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p3-ncds', '2570', 'NCDS', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p3-carb', '2570', 'CARB', 'committed', ?, 2, 2)",
      ).bind(SYNTH_HASH),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p3-wait', '2570', 'ELDERLY_WAIT', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('p3-ok', '2570', 'ELDERLY_OK', 'committed', ?, 5, 5)",
      ).bind(SYNTH_HASH),

      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'NCDS', 'p3-ncds', '2026-10-15T08:00:00Z', 'ok')",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'CARB', 'p3-carb', '2026-10-15T08:05:00Z', 'ok')",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'ELDERLY_WAIT', 'p3-wait', '2026-10-15T08:10:00Z', 'ok')",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', 'ELDERLY_OK', 'p3-ok', '2026-10-15T08:15:00Z', 'ok')",
      ),

      // NCDS records:
      // 6415: 1 volunteer, all 6 done -> 100%
      // 6416: 1 volunteer, 3/6 done -> 50%
      // 6411: 1 volunteer, 0/6 done -> 0%
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-ncds', 0, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'สมหญิง วังดิน',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'รพ.สต.บ้านวังดิน',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
          'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป': 'ดำเนินการสำเร็จ (5 คน)',
          สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ: 'ดำเนินการสำเร็จ',
          'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)': 'ดำเนินการสำเร็จ',
          สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่: 'ดำเนินการสำเร็จ',
          'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน': 'ดำเนินการสำเร็จ',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-ncds', 1, 'บ้านกลาง', '6416', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'สมชาย กลางเหนือ',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'รพ.สต.บ้านกลาง',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
          'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป': 'ผ่าน',
          สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ: '1',
          'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)': 'รอดำเนินการ',
          สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่: '',
          'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน': 'รอดำเนินการ',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-ncds', 2, 'บ้านหนุน', '6411', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'สมใจ บ้านหนุน',
          ตำบล: 'บ้านหนุน',
          สังกัดหน่วยบริการ: 'รพ.สต.บ้านหนุน',
          สถานะการคัดกรองตนเอง: 'รอดำเนินการ',
          'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป': 'รอดำเนินการ',
          สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ: 'รอดำเนินการ',
          'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)': 'รอดำเนินการ',
          สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่: 'รอดำเนินการ',
          'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน': 'รอดำเนินการ',
        }),
      ),

      // CARB records: 6415 = 100%, 6416 = 50%
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-carb', 0, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          'ชื่อ-นามสกุล': 'สมหญิง วังดิน',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'รพ.สต.บ้านวังดิน',
          สถานะนับคาร์บตนเอง: 'ดำเนินการสำเร็จ',
          สถานะนับคาร์บประชาชน: 'ดำเนินการสำเร็จ (4 คน)',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-carb', 1, 'บ้านกลาง', '6416', ?)",
      ).bind(
        JSON.stringify({
          'ชื่อ-นามสกุล': 'สมชาย กลางเหนือ',
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: 'รพ.สต.บ้านกลาง',
          สถานะนับคาร์บตนเอง: 'ดำเนินการสำเร็จ',
          สถานะนับคาร์บประชาชน: 'รอดำเนินการ',
        }),
      ),

      // ELDERLY_WAIT records (หมู่ 9 -> 6415 บ้านวังดิน, หมู่ 1 -> 6416 บ้านกลางเหนือ, หมู่ 2 -> 6411 บ้านหนุนใต้)
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-wait', 0, 'บ้านกลาง', '6415', ?)",
      ).bind(
        JSON.stringify({
          'ชื่อ-นามสกุล': 'คุณตา วังดิน',
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '09',
          'อสม.รับผิดชอบ': 'สมหญิง วังดิน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-wait', 1, 'บ้านกลาง', '6416', ?)",
      ).bind(
        JSON.stringify({
          'ชื่อ-นามสกุล': 'คุณยาย กลางเหนือ',
          ตำบล: 'บ้านกลาง',
          หมู่ที่: '1',
          'อสม.รับผิดชอบ': 'สมชาย กลางเหนือ',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', 'p3-wait', 2, 'บ้านหนุน', '6411', ?)",
      ).bind(
        JSON.stringify({
          'ชื่อ-นามสกุล': 'คุณปู่ หนุนใต้',
          ตำบล: 'บ้านหนุน',
          หมู่ที่: '2',
          'อสม.รับผิดชอบ': 'สมใจ บ้านหนุน',
        }),
      ),

      // ELDERLY_OK records: 2 for 6415 (1 normal, 1 risk), 1 for 6416 (normal), 1 for 6411 (risk), 1 unmapped '' (normal)
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p3-ok', 0, 'บ้านกลาง', '6415', 'นาย', 'ทดสอบ หนึ่ง', '2495', 'สมหญิง วังดิน', 'ปกติ', 'ปกติ', 'ปกติ', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p3-ok', 1, 'บ้านกลาง', '6415', 'นาง', 'ทดสอบ สอง', '2498', 'สมหญิง วังดิน', 'เสี่ยง', 'เสี่ยง', 'ปกติ', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p3-ok', 2, 'บ้านกลาง', '6416', 'นาย', 'ทดสอบ สาม', '2492', 'สมชาย กลางเหนือ', 'ปกติ', 'ปกติ', 'ปกติ', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p3-ok', 3, 'บ้านหนุน', '6411', 'นาง', 'ทดสอบ สี่', '2490', 'สมใจ บ้านหนุน', 'เสี่ยง', 'เสี่ยง', 'เสี่ยง', '', '', '', '', '', '', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be, screener, summary_result, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'p3-ok', 4, 'บ้านกลาง', '', 'นาย', 'ผู้สูงอายุ ไม่ระบุหน่วย', '2494', 'ผู้คัดกรอง ภายนอก', 'ปกติ', 'ปกติ', 'ปกติ', '', '', '', '', '', '', '')",
      ),
    ]);

    superAdminCookie = (await createSession(env.DB, 'p3-super@example.test', FIXED_NOW_MS))
      .rawToken;
    adminCookie = (await createSession(env.DB, 'p3-admin@example.test', FIXED_NOW_MS)).rawToken;
    multiUnitCookie = (await createSession(env.DB, 'p3-multi@example.test', FIXED_NOW_MS)).rawToken;
    singleStaffCookie = (await createSession(env.DB, 'p3-staff@example.test', FIXED_NOW_MS))
      .rawToken;
    unscopedStaffCookie = (await createSession(env.DB, 'p3-unscoped@example.test', FIXED_NOW_MS))
      .rawToken;
  });

  it('GET /api/dashboard/units returns scoped active units, coveredTambons, and villageCount', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // SUPER_ADMIN sees all 3 active units (excludes inactive 9999)
    const superRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/units?budgetYear=2570`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(superRes.status).toBe(200);
    const superBody = dashboardUnitsResponseSchema.parse(await superRes.json());
    expect(superBody.units.map((u) => u.code).sort()).toEqual(['6411', '6415', '6416']);
    const u6415 = superBody.units.find((u) => u.code === '6415');
    expect(u6415).toMatchObject({
      name: 'รพ.สต.บ้านวังดิน',
      tambon: 'บ้านกลาง',
      coveredTambons: ['บ้านกลาง'],
      villageCount: 1,
    });

    // Multi-unit UNIT_ADMIN sees only assigned active units (6415, 6411)
    const multiRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/units?budgetYear=2570`,
      { headers: cookieHeader(multiUnitCookie) },
      testEnv,
    );
    expect(multiRes.status).toBe(200);
    const multiBody = dashboardUnitsResponseSchema.parse(await multiRes.json());
    expect(multiBody.units.map((u) => u.code).sort()).toEqual(['6411', '6415']);
    expect(multiBody.tambons).toEqual(['บ้านกลาง', 'บ้านหนุน']);

    // Unscoped STAFF fails closed to empty arrays
    const unscopedRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/units?budgetYear=2570`,
      { headers: cookieHeader(unscopedStaffCookie) },
      testEnv,
    );
    expect(unscopedRes.status).toBe(200);
    const unscopedBody = dashboardUnitsResponseSchema.parse(await unscopedRes.json());
    expect(unscopedBody.units).toEqual([]);
    expect(unscopedBody.tambons).toEqual([]);
  });

  it('GET /api/dashboard/overview aggregates all 4 datasets in SQL and appends trailing unmapped row for SUPER_ADMIN', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    const res = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    const body = dashboardOverviewResponseSchema.parse(await res.json());

    expect(body.totals.unitCount).toBe(3);
    expect(body.totals.villageCount).toBe(3);
    expect(body.totals.ncdsTotal).toBe(3);
    expect(body.totals.ncdsAvgPercent).toBe(50);
    expect(body.totals.carbTotal).toBe(2);
    expect(body.totals.carbAvgPercent).toBe(75);
    // Counts behind the averages (#82): 6415 did all six items, 6416 three, 6411 none
    expect(body.totals.ncdsDone.reduce((sum, n) => sum + n, 0)).toBe(9);
    expect(body.totals.ncdsNotStarted).toBe(1);
    expect(body.totals.carbDone).toEqual([2, 1]);
    expect(body.totals.carbNotStarted).toBe(0);
    expect(body.units.find((u) => u.unitCode === '6411')).toMatchObject({
      ncdsDone: [0, 0, 0, 0, 0, 0],
      ncdsNotStarted: 1,
    });
    expect(body.totals.elderlyScreened).toBe(5);
    expect(body.totals.elderlyWait).toBe(3);
    expect(body.totals.elderlyNormal).toBe(3);
    expect(body.totals.elderlyRisk).toBe(2);
    expect(body.totals.elderlyCoveragePercent).toBe(62.5);
    expect(body.totals.elderlyRiskPercent).toBe(40);

    // 3 active units + 1 trailing unmapped row
    expect(body.units).toHaveLength(4);
    const lastRow = body.units[body.units.length - 1];
    expect(lastRow).toMatchObject({
      unitCode: '',
      unitName: 'ยังไม่ระบุหน่วยบริการ',
      elderlyScreened: 1,
      elderlyNormal: 1,
      elderlyRisk: 0,
      elderlyWait: 0,
      isUnmapped: true,
    });

    const row6415 = body.units.find((u) => u.unitCode === '6415');
    expect(row6415).toMatchObject({
      ncdsTotal: 1,
      ncdsAvgPercent: 100,
      carbTotal: 1,
      carbAvgPercent: 100,
      elderlyScreened: 2,
      elderlyNormal: 1,
      elderlyRisk: 1,
      elderlyWait: 1,
      elderlyCoveragePercent: 66.7,
      elderlyRiskPercent: 50,
    });

    // Filtering by unit=6415 narrows cleanly and omits unmapped row
    const filteredRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570&unit=6415`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(filteredRes.status).toBe(200);
    const filteredBody = dashboardOverviewResponseSchema.parse(await filteredRes.json());
    expect(filteredBody.units).toHaveLength(1);
    expect(filteredBody.units[0]?.unitCode).toBe('6415');
    expect(filteredBody.totals.elderlyScreened).toBe(2);
  });

  it('enforces fail-closed unit narrowing on /overview, /ncds, /elderly, and /elderly/screened', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // STAFF bound to 6415 trying to spoof unit=6416 gets 0 rows (fail-closed)
    const spoofOverview = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570&unit=6416`,
      { headers: cookieHeader(singleStaffCookie) },
      testEnv,
    );
    expect(spoofOverview.status).toBe(200);
    const spoofBody = dashboardOverviewResponseSchema.parse(await spoofOverview.json());
    expect(spoofBody.units).toEqual([]);
    expect(spoofBody.totals.ncdsTotal).toBe(0);
    expect(spoofBody.totals.elderlyScreened).toBe(0);

    // STAFF bound to 6415 trying to spoof /api/ncds?unit=6416 gets 0 rows
    const spoofNcds = await app.request(
      `${HTTPS_ORIGIN}/api/ncds?budgetYear=2570&unit=6416`,
      { headers: cookieHeader(singleStaffCookie) },
      testEnv,
    );
    expect(spoofNcds.status).toBe(200);
    const spoofNcdsBody = ncdsResponseSchema.parse(await spoofNcds.json());
    expect(spoofNcdsBody.total).toBe(0);

    // Multi-unit UNIT_ADMIN (6415, 6411) narrowing to unit=6415 sees only 6415 (and NEVER unmapped '')
    const narrowOverview = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570&unit=6415`,
      { headers: cookieHeader(multiUnitCookie) },
      testEnv,
    );
    expect(narrowOverview.status).toBe(200);
    const narrowBody = dashboardOverviewResponseSchema.parse(await narrowOverview.json());
    expect(narrowBody.units.map((u) => u.unitCode)).toEqual(['6415']);
    expect(narrowBody.totals).toMatchObject({
      ncdsDone: [1, 1, 1, 1, 1, 1],
      ncdsNotStarted: 0,
    });
    expect(narrowBody.units.some((u) => u.isUnmapped)).toBe(false);
  });

  it('GET /api/elderly returns lightweight summary.units[] while GET /api/elderly/wait enriches หน่วยบริการ & ชื่อหมู่บ้าน', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    const res = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    const body = elderlyJsonResponseSchema.parse(await res.json());

    expect(body.screened.summary?.units).toHaveLength(4);
    const unmapped = body.screened.summary?.units?.find((u) => u.isUnmapped);
    expect(unmapped).toMatchObject({
      unitCode: '',
      unitName: 'ยังไม่ระบุหน่วยบริการ',
      screened: 1,
      wait: 0,
    });

    expect('records' in body.wait ? body.wait.total : 0).toBe(3);
    expect('records' in body.wait ? body.wait.records : []).toEqual([]);

    // Enriched wait records are served lazily via GET /api/elderly/wait
    const waitRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(waitRes.status).toBe(200);
    const waitBody = (await waitRes.json()) as { records: Array<Record<string, unknown>> };
    const wait6415 = waitBody.records.find((r) => r.unit_code === '6415');
    expect(wait6415?.['หน่วยบริการ']).toBe('รพ.สต.บ้านวังดิน');
    expect(wait6415?.['ชื่อหมู่บ้าน']).toBe('บ้านวังดิน');

    // Filter by unit=6415 narrows wait + screened + summary.units cleanly
    const unitRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570&unit=6415`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(unitRes.status).toBe(200);
    const unitBody = elderlyJsonResponseSchema.parse(await unitRes.json());
    expect(unitBody.screened.total).toBe(2);
    expect('records' in unitBody.wait ? unitBody.wait.total : 0).toBe(1);
    expect(unitBody.screened.summary?.units?.map((u) => u.unitCode)).toEqual(['6415']);
  });

  it('GET /api/elderly/screened supports multi-tambon & multi-unit filtering, includes unitName, and masks names for STAFF', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // SUPER_ADMIN multi-unit filter (6415 + 6411) across 2 tambons
    const superRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&unit=6415&unit=6411`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(superRes.status).toBe(200);
    const superBody = elderlyScreenedListResponseSchema.parse(await superRes.json());
    expect(superBody.total).toBe(3);
    expect(superBody.records.map((r) => r.unitCode).sort()).toEqual(['6411', '6415', '6415']);
    expect(superBody.records.find((r) => r.unitCode === '6415')?.unitName).toBe('รพ.สต.บ้านวังดิน');
    expect(superBody.records.find((r) => r.unitCode === '6415')?.name).toBe('ทดสอบ หนึ่ง');

    // STAFF bound to 6415 receives masked names & unitName
    const staffRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
      { headers: cookieHeader(singleStaffCookie) },
      testEnv,
    );
    expect(staffRes.status).toBe(200);
    const staffBody = elderlyScreenedListResponseSchema.parse(await staffRes.json());
    expect(staffBody.total).toBe(2);
    expect(staffBody.records.every((r) => r.unitCode === '6415')).toBe(true);
    expect(staffBody.records[0]?.name).toBe(maskName('ทดสอบ หนึ่ง'));
    expect(staffBody.records[0]?.screener).toBe(maskName('สมหญิง วังดิน'));

    // Multi-tambon filter on /api/elderly/screened
    const multiTambonRes = await app.request(
      `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570&tambon=${encodeURIComponent('บ้านกลาง')},${encodeURIComponent('บ้านหนุน')}&unit=6415,6411`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(multiTambonRes.status).toBe(200);
    const multiTambonBody = elderlyScreenedListResponseSchema.parse(await multiTambonRes.json());
    expect(multiTambonBody.total).toBe(3);
  });

  it('validates /api/carb?unit=, ADMIN district parity, and 400 bounds on invalid budgetYear or >25 units', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // ADMIN (rank 3) has full district overview + trailing unmapped row parity with SUPER_ADMIN
    const adminOverview = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570`,
      { headers: cookieHeader(adminCookie) },
      testEnv,
    );
    expect(adminOverview.status).toBe(200);
    const adminBody = dashboardOverviewResponseSchema.parse(await adminOverview.json());
    expect(adminBody.totals.unitCount).toBe(3);
    expect(adminBody.units.some((u) => u.isUnmapped)).toBe(true);

    // /api/carb?unit=6415 returns 1 row for SUPER_ADMIN, and 0 rows when STAFF spoofs unit=6416
    const carbOk = await app.request(
      `${HTTPS_ORIGIN}/api/carb?budgetYear=2570&unit=6415`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(carbOk.status).toBe(200);
    const carbOkBody = carbResponseSchema.parse(await carbOk.json());
    expect(carbOkBody.total).toBe(1);
    expect(carbOkBody.records[0]?.unit_code).toBe('6415');

    const carbSpoof = await app.request(
      `${HTTPS_ORIGIN}/api/carb?budgetYear=2570&unit=6416`,
      { headers: cookieHeader(singleStaffCookie) },
      testEnv,
    );
    expect(carbSpoof.status).toBe(200);
    const carbSpoofBody = carbResponseSchema.parse(await carbSpoof.json());
    expect(carbSpoofBody.total).toBe(0);

    // 400 BAD_REQUEST when unit filter exceeds MAX_UNIT_FILTER_COUNT (25)
    const tooManyUnits = Array.from({ length: 26 }, (_, i) => `U${i + 1}`).join(',');
    const tooManyRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=2570&unit=${tooManyUnits}`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(tooManyRes.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await tooManyRes.json()).error.code).toBe('BAD_REQUEST');

    // 400 BAD_REQUEST on invalid budgetYear for /api/dashboard/units and /api/dashboard/overview
    const badYearUnits = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/units?budgetYear=1999`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badYearUnits.status).toBe(400);
    const badYearOverview = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/overview?budgetYear=abc`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badYearOverview.status).toBe(400);
  });

  describe('data dates and missing data (#78)', () => {
    async function getOverview(cookie: string, query: string) {
      const res = await createApp({ now: () => FIXED_NOW_MS }).request(
        `${HTTPS_ORIGIN}/api/dashboard/overview?${query}`,
        { headers: cookieHeader(cookie) },
        testEnv,
      );
      expect(res.status).toBe(200);
      return dashboardOverviewResponseSchema.parse(await res.json());
    }

    beforeAll(async () => {
      // 2569 holds elderly data only: 6415 screened 1 of 2, 6411 screened 1 of 1, 6416 has no rows
      const elderlyOkSql =
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, full_name, screener, summary_result) VALUES ('2569', 'y69-ok', ?, ?, ?, 'ทดสอบ ปีก่อน', 'สมหญิง วังดิน', 'ปกติ')";
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('y69-wait', '2569', 'ELDERLY_WAIT', 'committed', ?, 1, 1)",
        ).bind(SYNTH_HASH),
        env.DB.prepare(
          "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('y69-ok', '2569', 'ELDERLY_OK', 'committed', ?, 2, 2)",
        ).bind(SYNTH_HASH),
        env.DB.prepare(
          "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2569', 'ELDERLY_WAIT', 'y69-wait', '31/12/2569 08:03', 'ok')",
        ),
        env.DB.prepare(
          "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2569', 'ELDERLY_OK', 'y69-ok', '01/01/2570 08:04', 'ok')",
        ),
        // A first sync that failed leaves a row with no active run and no date
        env.DB.prepare(
          "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2569', 'CARB', NULL, '-', 'failed')",
        ),
        env.DB.prepare(
          "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'y69-wait', 0, 'บ้านกลาง', '6415', '{}')",
        ),
        env.DB.prepare(elderlyOkSql).bind(0, 'บ้านกลาง', '6415'),
        env.DB.prepare(elderlyOkSql).bind(1, 'บ้านหนุน', '6411'),
      ]);
    });

    it('reports the latest date by calendar order across a Buddhist year change, and one date per module', async () => {
      const body = await getOverview(superAdminCookie, 'budgetYear=2569');
      expect(body.updatedAt).toBe('01/01/2570 08:04');
      expect(body.moduleUpdatedAt).toEqual({
        ncds: null,
        carb: null,
        elderlyWait: '31/12/2569 08:03',
        elderlyOk: '01/01/2570 08:04',
      });
    });

    it('gives no elderly coverage while only one of the two elderly datasets is loaded', async () => {
      for (const moduleKey of ['ELDERLY_WAIT', 'ELDERLY_OK']) {
        const runId = moduleKey === 'ELDERLY_WAIT' ? 'y69-wait' : 'y69-ok';
        await env.DB.prepare(
          "UPDATE sync_meta SET active_run_id = NULL WHERE budget_year = '2569' AND module_key = ?",
        )
          .bind(moduleKey)
          .run();
        const body = await getOverview(superAdminCookie, 'budgetYear=2569');
        expect(body.totals.elderlyCoveragePercent).toBeNull();
        expect(body.units.every((u) => u.elderlyCoveragePercent === null)).toBe(true);
        await env.DB.prepare(
          "UPDATE sync_meta SET active_run_id = ? WHERE budget_year = '2569' AND module_key = ?",
        )
          .bind(runId, moduleKey)
          .run();
      }
    });

    it('returns null, not 0, for percentages that have no rows behind them', async () => {
      const body = await getOverview(superAdminCookie, 'budgetYear=2569');
      expect(body.totals).toMatchObject({
        ncdsTotal: 0,
        ncdsAvgPercent: null,
        carbTotal: 0,
        carbAvgPercent: null,
        elderlyCoveragePercent: 66.7,
        elderlyRiskPercent: 0,
      });
      expect(body.units.find((u) => u.unitCode === '6416')).toMatchObject({
        ncdsAvgPercent: null,
        carbAvgPercent: null,
        elderlyCoveragePercent: null,
        elderlyRiskPercent: null,
      });
    });

    it('keeps a real 0% apart from missing data', async () => {
      const body = await getOverview(superAdminCookie, 'budgetYear=2570');
      expect(body.units.find((u) => u.unitCode === '6411')).toMatchObject({
        ncdsTotal: 1,
        ncdsAvgPercent: 0,
        carbTotal: 0,
        carbAvgPercent: null,
      });
    });

    it('orders units by the figures they have and puts a unit without data last', async () => {
      const body = await getOverview(superAdminCookie, 'budgetYear=2569');
      expect(body.units.map((u) => u.unitCode)).toEqual(['6415', '6411', '6416']);
    });

    it('stays inside the caller scope and returns null when the scope is empty', async () => {
      const staff = await getOverview(singleStaffCookie, 'budgetYear=2569');
      expect(staff.units.map((u) => u.unitCode)).toEqual(['6415']);
      expect(staff.totals.elderlyCoveragePercent).toBe(50);

      const unscoped = await getOverview(unscopedStaffCookie, 'budgetYear=2570');
      expect(unscoped.units).toEqual([]);
      expect(unscoped.totals).toMatchObject({
        ncdsAvgPercent: null,
        carbAvgPercent: null,
        elderlyCoveragePercent: null,
        elderlyRiskPercent: null,
      });
    });
  });
});
