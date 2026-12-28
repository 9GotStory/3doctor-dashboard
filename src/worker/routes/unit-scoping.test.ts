import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T09:00:00+07:00');
const RUNNER_TOKEN = 'synthetic-unit-scoping-runner-token';

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}` };
}

describe('Service-Unit Scoping & Inline unit_code Resolution (ADR-0009, #28)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
  };

  let superCookie = '';
  let wangdinCookie = '';
  let songHospCookie = '';
  let thungNaoCookie = '';
  let inactiveUnitCookie = '';

  const app = createApp({ now: () => FIXED_NOW_MS });

  async function syncModule(
    moduleKey: 'NCDS' | 'CARB' | 'ELDERLY_WAIT' | 'ELDERLY_OK',
    rows: unknown[],
    hashChar: string,
  ) {
    const hash = hashChar.repeat(64);
    const stageRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/stage`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RUNNER_TOKEN}`,
        },
        body: JSON.stringify({
          budgetYear: '2570',
          moduleKey,
          contentHash: hash,
          expectedRows: rows.length,
        }),
      },
      testEnv,
    );
    expect(stageRes.status).toBe(201);
    const { runId } = (await stageRes.json()) as { runId: string };

    const chunkRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/chunk`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ runId, moduleKey, rows }),
      },
      testEnv,
    );
    expect(chunkRes.status).toBe(200);

    const commitRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/commit`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RUNNER_TOKEN}`,
        },
        body: JSON.stringify({ runId }),
      },
      testEnv,
    );
    expect(commitRes.status).toBe(200);
  }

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
      env.DB.prepare('DELETE FROM sessions'),
      env.DB.prepare('DELETE FROM users'),

      // 3 units: two sharing บ้านกลาง (11170 รพ.สอง + 6415 รพ.สต.บ้านวังดิน), one sole unit in ทุ่งน้าว (6414), one inactive (9999)
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('11170', 'โรงพยาบาลสอง', 'บ้านหนุน', 'EA0011170', '11170', 'โรงพยาบาลชุมชน', '540601', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('6415', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน', 'บ้านกลาง', 'GA0006415', '06415', 'ศูนย์บริการสาธารณสุข อปท.', '540602', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('6414', 'โรงพยาบาลส่งเสริมสุขภาพตำบลทุ่งน้าว', 'ทุ่งน้าว', 'GA0006414', '06414', 'ศูนย์บริการสาธารณสุข อปท.', '540608', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES ('9999', 'หน่วยปิดใช้งาน', 'บ้านกลาง', 'GA0009999', '09999', 'ศูนย์บริการสาธารณสุข อปท.', '540602', 0)",
      ),

      // Villages mapping: บ้านกลาง หมู่ 1 -> 11170 (รพ.สอง), บ้านกลาง หมู่ 9 -> 6415 (รพ.สต.บ้านวังดิน), ทุ่งน้าว หมู่ 2 -> 6414
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602001', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านกลาง', '11170', 0, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540608002', '54060802', '540608', 'ทุ่งน้าว', 2, 'บ้านทุ่งน้าว', '6414', 1, 1)",
      ),

      // Users
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('scope-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('scope-wangdin@example.test', 'บ้านกลาง', '6415', 'UNIT_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('scope-songhosp@example.test', 'บ้านกลาง', '11170', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('scope-thungnao@example.test', 'ทุ่งน้าว', '6414', 'STAFF', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO users (email, tambon, unit_code, role, active) VALUES ('scope-inactive-unit@example.test', 'บ้านกลาง', '9999', 'STAFF', 1)",
      ),
    ]);

    superCookie = (await createSession(env.DB, 'scope-super@example.test', FIXED_NOW_MS)).rawToken;
    wangdinCookie = (await createSession(env.DB, 'scope-wangdin@example.test', FIXED_NOW_MS))
      .rawToken;
    songHospCookie = (await createSession(env.DB, 'scope-songhosp@example.test', FIXED_NOW_MS))
      .rawToken;
    thungNaoCookie = (await createSession(env.DB, 'scope-thungnao@example.test', FIXED_NOW_MS))
      .rawToken;
    inactiveUnitCookie = (
      await createSession(env.DB, 'scope-inactive-unit@example.test', FIXED_NOW_MS)
    ).rawToken;

    // Sync NCDS first so ELDERLY_OK can resolve screener -> unit_code
    await syncModule(
      'NCDS',
      [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม รพสอง',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลสอง',
          },
        },
        {
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม วังดิน',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          },
        },
      ],
      '1',
    );

    await syncModule(
      'CARB',
      [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม รพสอง',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลสอง',
          },
        },
        {
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม วังดิน',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          },
        },
      ],
      '2',
    );

    await syncModule(
      'ELDERLY_WAIT',
      [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: {
            ลำดับ: 1,
            คำนำหน้า: 'นาย',
            'ชื่อ-นามสกุล': 'ผู้สูงอายุ หมู่หนึ่ง',
            หมู่ที่: "'01",
            ตำบล: 'บ้านกลาง',
          },
        },
        {
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          record: {
            ลำดับ: 2,
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'ผู้สูงอายุ หมู่เก้า',
            หมู่ที่: "'09",
            ตำบล: 'บ้านกลาง',
          },
        },
      ],
      '3',
    );

    await syncModule(
      'ELDERLY_OK',
      [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          prefix: 'นาย',
          full_name: 'คัดกรอง รพสอง',
          birth_year_be: '2495',
          summary_result: 'ปกติ',
          screener: 'นางอสม รพสอง',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          prefix: 'นาง',
          full_name: 'คัดกรอง วังดิน',
          birth_year_be: '2494',
          summary_result: 'เสี่ยง',
          screener: 'อสม วังดิน',
          dim1: 'เสี่ยง',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Unmatched screener in multi-unit tambon (บ้านกลาง) -> MUST be fail-closed (unit_code = '')
          rowIndex: 2,
          tambon: 'บ้านกลาง',
          prefix: 'นาย',
          full_name: 'คัดกรอง ไม่ทราบหน่วย',
          birth_year_be: '2493',
          summary_result: 'ปกติ',
          screener: 'เจ้าหน้าที่ ไม่ทราบสังกัด',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Unmatched screener in sole-unit tambon (ทุ่งน้าว) -> MUST resolve to 6414
          rowIndex: 3,
          tambon: 'ทุ่งน้าว',
          prefix: 'นาง',
          full_name: 'คัดกรอง ทุ่งน้าว',
          birth_year_be: '2496',
          summary_result: 'ปกติ',
          screener: 'เจ้าหน้าที่ ทุ่งน้าว',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
      ],
      '4',
    );
  });

  it('isolates two units sharing บ้านกลาง across NCDS, CARB, ELDERLY_WAIT, and ELDERLY_OK', async () => {
    // 1. Wangdin (6415) sees ONLY 1 NCDS, 1 CARB, 1 ELDERLY_WAIT (moo 9), 1 ELDERLY_OK
    const ncdsW = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/ncds?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { total: number; records: Array<Record<string, unknown>> };
    expect(ncdsW.total).toBe(1);
    expect(ncdsW.records[0]?.['สังกัดหน่วยบริการ']).toBe('โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน');

    const carbW = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/carb/summary?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { total: { volunteers: number } };
    expect(carbW.total.volunteers).toBe(1);

    const elderlyW = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as {
      wait: { total: number; records: Array<Record<string, unknown>> };
      screened: { total: number };
    };
    expect(elderlyW.wait.total).toBe(1);
    expect(elderlyW.wait.records).toEqual([]);
    expect(elderlyW.screened.total).toBe(1);

    const waitW = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { total: number; records: Array<Record<string, unknown>> };
    expect(waitW.total).toBe(1);
    expect(waitW.records[0]?.['หมู่ที่']).toBe("'09");

    // 2. Song Hospital (11170) sees ONLY 1 NCDS, 1 ELDERLY_WAIT (moo 1), 1 ELDERLY_OK (NOT unresolved row!)
    const elderlyH = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
        { headers: cookieHeader(songHospCookie) },
        testEnv,
      )
    ).json()) as {
      wait: { total: number; records: Array<Record<string, unknown>> };
      screened: { total: number };
    };
    expect(elderlyH.wait.total).toBe(1);
    expect(elderlyH.wait.records).toEqual([]);
    expect(elderlyH.screened.total).toBe(1);

    const waitH = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/wait?budgetYear=2570`,
        { headers: cookieHeader(songHospCookie) },
        testEnv,
      )
    ).json()) as { total: number; records: Array<Record<string, unknown>> };
    expect(waitH.total).toBe(1);
    expect(waitH.records[0]?.['หมู่ที่']).toBe("'01");

    // 3. SUPER_ADMIN sees ALL 4 ELDERLY_OK rows including the unresolved one
    const elderlySuper = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly?budgetYear=2570`,
        { headers: cookieHeader(superCookie) },
        testEnv,
      )
    ).json()) as { wait: { total: number }; screened: { total: number } };
    expect(elderlySuper.wait.total).toBe(2);
    expect(elderlySuper.screened.total).toBe(4);

    // 4. Sole-unit tambon fallback: ทุ่งน้าว (6414) sees its 1 ELDERLY_OK row
    const elderlyTN = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(thungNaoCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(elderlyTN.total).toBe(1);

    // 5. Inactive unit (9999) fails closed to 0 rows
    const ncdsInactive = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/ncds?budgetYear=2570`,
        { headers: cookieHeader(inactiveUnitCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(ncdsInactive.total).toBe(0);

    // 6. /api/auth/me exposes unitCode and unitNames for UI scope display
    const meW = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/auth/me`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { unitCode?: string; unitNames?: string[] };
    expect(meW.unitCode).toBe('6415');
    expect(meW.unitNames).toEqual(['โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน']);
  });

  it('resolves unmapped ELDERLY_OK rows via personal_records doctor1_name + hospcode fallback fail-closed (ADR-0013, #36)', async () => {
    // Re-sync NCDS with an ambiguous screener spanning BOTH 11170 & 6415 to verify NCDS ambiguity
    // stays fail-closed even when partially-backfilled personal_records lists only 6415.
    await syncModule(
      'NCDS',
      [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม ซ้ำในเอ็นซีดี',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลสอง',
          },
        },
        {
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          record: {
            คำนำหน้า: 'นาง',
            'ชื่อ-นามสกุล': 'อสม ซ้ำในเอ็นซีดี',
            ตำบล: 'บ้านกลาง',
            สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          },
        },
      ],
      '6',
    );

    await env.DB.batch([
      env.DB.prepare('DELETE FROM personal_records'),
      env.DB.prepare(
        `INSERT INTO personal_records (
           personal_id, hospcode, tambon, doctor1_name, is_active, detail_synced_at
         ) VALUES
         ('700001', 'GA0006415', 'บ้านกลาง', 'นางอสม ทะเบียนบ้านวังดิน', 1, '2026-12-23T01:00:00Z'),
         ('700002', 'EA0011170', 'บ้านกลาง', 'นายอสม ซ้ำสองหน่วย', 1, '2026-12-23T01:00:00Z'),
         ('700003', 'GA0006415', 'บ้านกลาง', 'นายอสม ซ้ำสองหน่วย', 1, '2026-12-23T01:00:00Z'),
         ('700004', 'GA0009999', 'บ้านกลาง', 'นายอสม หน่วยปิด', 1, '2026-12-23T01:00:00Z'),
         ('700005', 'GA0006415', 'บ้านกลาง', 'นางอสม ซ้ำในเอ็นซีดี', 1, '2026-12-23T01:00:00Z')`,
      ),
    ]);

    await syncModule(
      'ELDERLY_OK',
      [
        {
          // Matches personal_records doctor1_name exactly -> 6415
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          prefix: 'นาย',
          full_name: 'คัดกรอง ผ่านทะเบียนตรง',
          birth_year_be: '2495',
          summary_result: 'ปกติ',
          screener: 'นางอสม ทะเบียนบ้านวังดิน',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Matches personal_records doctor1_name after Thai prefix stripping -> 6415
          rowIndex: 1,
          tambon: 'บ้านกลาง',
          prefix: 'นาง',
          full_name: 'คัดกรอง ผ่านทะเบียนตัดคำนำหน้า',
          birth_year_be: '2494',
          summary_result: 'ปกติ',
          screener: 'อสม ทะเบียนบ้านวังดิน',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Ambiguous doctor1_name spanning 11170 & 6415 -> MUST stay fail-closed ('')
          rowIndex: 2,
          tambon: 'บ้านกลาง',
          prefix: 'นาย',
          full_name: 'คัดกรอง อสมซ้ำหน่วย',
          birth_year_be: '2493',
          summary_result: 'ปกติ',
          screener: 'นายอสม ซ้ำสองหน่วย',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Inactive unit hospcode (GA0009999) -> MUST stay fail-closed ('')
          rowIndex: 3,
          tambon: 'บ้านกลาง',
          prefix: 'นาง',
          full_name: 'คัดกรอง หน่วยปิด',
          birth_year_be: '2492',
          summary_result: 'ปกติ',
          screener: 'นายอสม หน่วยปิด',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
        {
          // Known NCDS-ambiguous screener (11170 & 6415) -> MUST NOT fall through to partial personal_records (6415)
          rowIndex: 4,
          tambon: 'บ้านกลาง',
          prefix: 'นาย',
          full_name: 'คัดกรอง ซ้ำในเอ็นซีดี',
          birth_year_be: '2491',
          summary_result: 'ปกติ',
          screener: 'นางอสม ซ้ำในเอ็นซีดี',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
      ],
      '5',
    );

    // Wangdin (6415) sees ONLY the 2 unambiguous personal-resolved rows (NOT NCDS-ambiguous, personal-ambiguous, or inactive)
    const wangdinRes = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(wangdinRes.total).toBe(2);

    // Song Hospital (11170) sees 0 rows (ambiguous row did not leak!)
    const songRes = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(songHospCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(songRes.total).toBe(0);

    // SUPER_ADMIN sees all 5 rows
    const superRes = (await (
      await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(superCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(superRes.total).toBe(5);
  });

  it('fills an empty unit_code when an identical ELDERLY_OK dataset is re-ingested after the registry gains a match (Forced Re-Resolve, #48)', async () => {
    const rows = [
      {
        rowIndex: 0,
        tambon: 'บ้านกลาง',
        prefix: 'นาย',
        full_name: 'คัดกรอง จับคู่ใหม่',
        birth_year_be: '2490',
        summary_result: 'ปกติ',
        screener: 'นางอสม เพิ่งเข้าทะเบียน',
        dim1: 'ปกติ',
        dim2: 'ปกติ',
        dim3: 'ปกติ',
        dim4: 'ปกติ',
        dim5: 'ปกติ',
        dim6: 'ปกติ',
        dim7: 'ปกติ',
        dim8: 'ปกติ',
        dim9: 'ปกติ',
      },
    ];
    const screenedTotal = async (cookie: string) => {
      const res = await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(cookie) },
        testEnv,
      );
      return ((await res.json()) as { total: number }).total;
    };

    await env.DB.prepare('DELETE FROM personal_records').run();
    await syncModule('ELDERLY_OK', rows, '4');
    expect(await screenedTotal(wangdinCookie)).toBe(0);
    expect(await screenedTotal(superCookie)).toBe(1);

    await env.DB.prepare(
      `INSERT INTO personal_records (
         personal_id, hospcode, tambon, doctor1_name, is_active, detail_synced_at
       ) VALUES ('700010', 'GA0006415', 'บ้านกลาง', 'นางอสม เพิ่งเข้าทะเบียน', 1, '2026-12-24T01:00:00Z')`,
    ).run();
    await syncModule('ELDERLY_OK', rows, '4');

    expect(await screenedTotal(wangdinCookie)).toBe(1);
    expect(await screenedTotal(songHospCookie)).toBe(0);
    expect(await screenedTotal(superCookie)).toBe(1);
  });

  it('takes the unit from the village of the screened person when the screener is no help (#121, ADR-0023)', async () => {
    const volunteer = (rowIndex: number, name: string, unitName: string) => ({
      rowIndex,
      tambon: 'บ้านกลาง',
      record: { 'ชื่อ-นามสกุล': name, ตำบล: 'บ้านกลาง', สังกัดหน่วยบริการ: unitName },
    });
    await syncModule(
      'NCDS',
      [
        volunteer(0, 'อสม รพสอง', 'โรงพยาบาลสอง'),
        volunteer(1, 'อสม สองหน่วย', 'โรงพยาบาลสอง'),
        volunteer(2, 'อสม สองหน่วย', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน'),
        { ...volunteer(3, 'อสม รพสอง', 'โรงพยาบาลสอง'), tambon: 'ทุ่งน้าว' },
        { ...volunteer(4, 'อสม สองหน่วย', 'โรงพยาบาลสอง'), tambon: 'ทุ่งน้าว' },
        {
          ...volunteer(5, 'อสม สองหน่วย', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน'),
          tambon: 'ทุ่งน้าว',
        },
      ],
      '8',
    );
    const person = env.DB.prepare(
      'INSERT INTO personal_records (personal_id, first_name, last_name, tambon, moo, hospcode, doctor1_name, is_active, detail_synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const synced = '2026-12-23T01:00:00Z';
    await env.DB.batch([
      env.DB.prepare('DELETE FROM personal_records'),
      // The village decides, not the unit code of the registry (ADR-0021)
      person.bind('v1', 'หนึ่งหมู่', 'ตัวอย่าง', 'บ้านกลาง', '09', 'EA0011170', '', 1, synced),
      // A no-break space in one namesake must not hide that there are two
      person.bind('n1', 'เว้นวรรค', 'ตัวอย่าง', 'บ้านกลาง', '1', '', '', 1, synced),
      person.bind('n2', 'เว้นวรรค\u00a0', 'ตัวอย่าง', 'บ้านกลาง', '9', '', '', 1, synced),
      person.bind('t1', 'หมู่ไม่ชัด', 'ตัวอย่าง', 'ทุ่งน้าว', '77', '', '', 1, synced),
      person.bind('v2', 'ลำดับ', 'ตัวอย่าง', 'บ้านกลาง', '9', 'GA0006415', '', 1, synced),
      person.bind('v3', 'ซ้ำชื่อ', 'ตัวอย่าง', 'บ้านกลาง', '1', '', '', 1, synced),
      person.bind('v4', 'ซ้ำชื่อ', 'ตัวอย่าง', 'บ้านกลาง', '9', '', '', 1, synced),
      person.bind('v5', 'บางหมู่', 'ตัวอย่าง', 'บ้านกลาง', '9', '', '', 1, synced),
      person.bind('v6', 'บางหมู่', 'ตัวอย่าง', 'บ้านกลาง', '77', '', '', 1, synced),
      person.bind('v7', 'ย้ายแล้ว', 'ตัวอย่าง', 'บ้านกลาง', '9', '', '', 0, synced),
      person.bind('v8', 'คนละตำบล', 'ตัวอย่าง', 'ทุ่งน้าว', '2', '', '', 1, synced),
      // No details yet: the list already gives name and village
      person.bind('v9', 'รอรายละเอียด', 'ตัวอย่าง', 'บ้านกลาง', '1', '', '', 1, null),
      person.bind(
        'd1',
        'ผู้อื่น',
        'ตัวอย่าง',
        'บ้านกลาง',
        '1',
        'GA0006415',
        'นางหมอหนึ่ง ตัวอย่าง',
        1,
        synced,
      ),
    ]);

    const cases: Array<[string, string, string, string]> = [
      ['หนึ่งหมู่  ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', '6415'],
      // An ambiguous screener may use the village
      ['หนึ่งหมู่ ตัวอย่าง', 'บ้านกลาง', 'อสม สองหน่วย', '6415'],
      // The screener comes first: from NCDs, then as doctor 1
      ['ลำดับ ตัวอย่าง', 'บ้านกลาง', 'อสม รพสอง', '11170'],
      ['รอรายละเอียด ตัวอย่าง', 'บ้านกลาง', 'หมอหนึ่ง ตัวอย่าง', '6415'],
      ['รอรายละเอียด ตัวอย่าง', 'บ้านกลาง', '', '11170'],
      // Namesakes in two units, or one without a known village
      ['ซ้ำชื่อ ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      ['บางหมู่ ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      ['เว้นวรรค ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      ['ย้ายแล้ว ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      ['คนละตำบล ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      ['ไม่มีในทะเบียน ตัวอย่าง', 'บ้านกลาง', 'ไม่รู้จัก ตัวอย่าง', ''],
      // The only unit of a tambon takes an unknown screener, never one known in two units
      ['ไม่มีในทะเบียน ตัวอย่าง', 'ทุ่งน้าว', 'ไม่รู้จัก ตัวอย่าง', '6414'],
      ['หมู่ไม่ชัด ตัวอย่าง', 'ทุ่งน้าว', 'ไม่รู้จัก ตัวอย่าง', '6414'],
      ['ไม่มีในทะเบียน ตัวอย่าง', 'ทุ่งน้าว', 'อสม สองหน่วย', ''],
      ['คนละตำบล ตัวอย่าง', 'ทุ่งน้าว', 'อสม สองหน่วย', '6414'],
    ];
    const dims = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, 'ปกติ'] as const),
    );
    await syncModule(
      'ELDERLY_OK',
      cases.map(([full_name, tambon, screener], rowIndex) => ({
        rowIndex,
        tambon,
        prefix: 'นาย',
        full_name,
        birth_year_be: '2495',
        summary_result: 'ปกติ',
        screener,
        ...dims,
      })),
      '9',
    );
    const { results } = await env.DB.prepare(
      `SELECT full_name, tambon, screener, unit_code FROM elderly_ok_records
       WHERE sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = '2570' AND module_key = 'ELDERLY_OK')
       ORDER BY row_index`,
    ).all<{ full_name: string; tambon: string; screener: string; unit_code: string }>();
    expect(results.map((r) => [r.full_name, r.tambon, r.screener, r.unit_code])).toEqual(cases);
  });

  it('takes the unit from the village in the file before that of the registry, also for rows that are stored again (#187, ADR-0027)', async () => {
    const wangdin = 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน';
    const volunteers: Array<[string, string, string]> = [
      ['อสม รพสอง', 'บ้านกลาง', 'โรงพยาบาลสอง'],
      ['อสม สองหน่วย', 'บ้านกลาง', 'โรงพยาบาลสอง'],
      ['อสม สองหน่วย', 'บ้านกลาง', wangdin],
      ['อสม สองหน่วย', 'ทุ่งน้าว', 'โรงพยาบาลสอง'],
      ['อสม สองหน่วย', 'ทุ่งน้าว', wangdin],
    ];
    await syncModule(
      'NCDS',
      volunteers.map(([name, tambon, unitName], rowIndex) => ({
        rowIndex,
        tambon,
        record: { 'ชื่อ-นามสกุล': name, ตำบล: tambon, สังกัดหน่วยบริการ: unitName },
      })),
      'a',
    );
    const person = env.DB.prepare(
      `INSERT INTO personal_records (personal_id, first_name, last_name, tambon, moo, hospcode, doctor1_name, is_active, detail_synced_at)
       VALUES (?, ?, 'ตัวอย่าง', 'บ้านกลาง', ?, ?, ?, 1, '2026-12-23T01:00:00Z')`,
    );
    await env.DB.batch([
      env.DB.prepare('DELETE FROM personal_records'),
      person.bind('f1', 'ในทะเบียน', '1', '', ''),
      person.bind('f2', 'ผู้อื่น', '1', 'GA0006415', 'นางหมอหนึ่ง ตัวอย่าง'),
      // บ้านกลาง หมู่ 5 is known, but thaiphc names no unit for it. หมู่ 6 belongs to a closed unit
      env.DB.prepare(
        `INSERT INTO villages (code, subdistrict_code, tambon, village_no, name_th, unit_code)
         VALUES ('540602005', '540602', 'บ้านกลาง', 5, 'บ้านไม่มีหน่วย', ''),
                ('540602006', '540602', 'บ้านกลาง', 6, 'บ้านหน่วยปิด', '9999'),
                ('540608005', '540608', 'ทุ่งน้าว', 5, 'บ้านไม่มีหน่วย', '')`,
      ),
    ]);

    const known = 'ในทะเบียน ตัวอย่าง';
    const unknown = 'ไม่มีในทะเบียน ตัวอย่าง';
    const nobody = 'ไม่รู้จัก ตัวอย่าง';
    // Person, tambon and หมู่ที่ of the file, screener; the unit without the source row, then with it
    const cases: Array<[string, string, unknown, string, string, string]> = [
      // The screener comes first: from NCDs, then as doctor 1
      [unknown, 'บ้านกลาง', "'09", 'อสม รพสอง', '11170', '11170'],
      [unknown, 'บ้านกลาง', "'01", 'หมอหนึ่ง ตัวอย่าง', '6415', '6415'],
      // The village in the file, also for a screener known in two units
      [unknown, 'บ้านกลาง', "'09", nobody, '', '6415'],
      [unknown, 'บ้านกลาง', 1, '', '', '11170'],
      [unknown, 'บ้านกลาง', "'09", 'อสม สองหน่วย', '', '6415'],
      [unknown, 'ทุ่งน้าว', "'02", 'อสม สองหน่วย', '', '6414'],
      // It comes before the village of the registry
      [known, 'บ้านกลาง', "'09", nobody, '11170', '6415'],
      // Without a unit of that village, the registry is asked next
      [known, 'บ้านกลาง', "'05", nobody, '11170', '11170'],
      [known, 'บ้านกลาง', "'06", nobody, '11170', '11170'],
      [known, 'บ้านกลาง', "'77", nobody, '11170', '11170'],
      [known, 'บ้านกลาง', '-', nobody, '11170', '11170'],
      [unknown, 'บ้านกลาง', "'05", nobody, '', ''],
      // Last the only unit of the tambon, never for a screener known in two units
      [unknown, 'ทุ่งน้าว', "'05", nobody, '6414', '6414'],
      [unknown, 'ทุ่งน้าว', "'05", 'อสม สองหน่วย', '', ''],
    ];
    const rowsOf = (withSource: boolean) =>
      cases.map(([full_name, tambon, villageNo, screener], rowIndex) => ({
        rowIndex,
        tambon,
        prefix: 'นาย',
        full_name,
        birth_year_be: '2495',
        summary_result: 'ปกติ',
        screener,
        ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, 'ปกติ'])),
        ...(withSource && { record: { 'ชื่อ-นามสกุล': full_name, หมู่ที่: villageNo } }),
      }));
    const storedUnits = async () => {
      const { results } = await env.DB.prepare(
        `SELECT unit_code FROM elderly_ok_records
         WHERE sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = '2570' AND module_key = 'ELDERLY_OK')
         ORDER BY row_index`,
      ).all<{ unit_code: string }>();
      return results.map((r) => r.unit_code);
    };
    const screenedTotal = async (cookie: string) => {
      const res = await app.request(
        `${HTTPS_ORIGIN}/api/elderly/screened?budgetYear=2570`,
        { headers: cookieHeader(cookie) },
        testEnv,
      );
      return ((await res.json()) as { total: number }).total;
    };

    await syncModule('ELDERLY_OK', rowsOf(false), 'b');
    expect(await storedUnits()).toEqual(cases.map((c) => c[4]));

    await syncModule('ELDERLY_OK', rowsOf(true), 'b');
    expect(await storedUnits()).toEqual(cases.map((c) => c[5]));

    // Each unit reads its own rows only; the two without a unit stay with the district roles
    expect(await screenedTotal(wangdinCookie)).toBe(4);
    expect(await screenedTotal(songHospCookie)).toBe(6);
    expect(await screenedTotal(thungNaoCookie)).toBe(2);
    expect(await screenedTotal(superCookie)).toBe(14);
  });
  it('finds the person of the registry step by the digits and the birth date (#220, ADR-0029)', async () => {
    const person = env.DB.prepare(
      `INSERT INTO personal_records (personal_id, first_name, last_name, tambon, moo, cid_masked, birth_day, birth_month, birth_year_be, is_active)
       VALUES (?, ?, 'ตัวอย่าง', 'บ้านกลาง', ?, ?, ?, ?, ?, 1)`,
    );
    const [idA, idB] = ['1-1111-1111X-XX-X', '2-2222-2222X-XX-X'];
    // หมู่ 1 belongs to 11170 and หมู่ 9 to 6415
    await env.DB.batch([
      env.DB.prepare('DELETE FROM personal_records'),
      person.bind('p1', 'เลขแยกคน', '1', idA, '', '', '2495'),
      person.bind('p2', 'เลขแยกคน', '9', idB, '', '', '2495'),
      person.bind('p3', 'เลขต่าง', '9', idB, '', '', '2495'),
      person.bind('p4', 'วันเกิดแยกคน', '1', '', '30', '11', '2495'),
      person.bind('p5', 'วันเกิดแยกคน', '9', '', '1', '2', '2495'),
      person.bind('p6', 'ปีเกิดแยกคน', '1', '', '', '', '2494'),
      person.bind('p7', 'ปีเกิดแยกคน', '9', '', '', '', '2495'),
      person.bind('p8', 'ห่างหลายปี', '9', '', '', '', '2530'),
      person.bind('p9', 'สองหน่วย', '1', '', '', '', '2495'),
      person.bind('p10', 'สองหน่วย', '9', '', '', '', '2495'),
      person.bind('p11', 'สองคนหน่วยเดียว', '9', '', '', '', '2495'),
      person.bind('p12', 'สองคนหน่วยเดียว', '9', '', '', '', '2495'),
      person.bind('p13', 'ไม่มีปีเกิด', '9', idA, '', '', ''),
    ]);
    const cases: Array<[string, string, string]> = [
      ['เลขแยกคน', '11170', 'the digits tell two namesakes apart'],
      ['เลขต่าง', '', 'other digits are another person'],
      ['วันเกิดแยกคน', '11170', 'an equal birth date beats an equal year'],
      ['ปีเกิดแยกคน', '6415', 'an equal year beats one a year apart'],
      ['ห่างหลายปี', '', 'another birth year is another person'],
      ['สองหน่วย', '', 'two people of two units still fit'],
      ['สองคนหน่วยเดียว', '6415', 'whichever of the two it is, the unit is the same'],
      ['ไม่มีปีเกิด', '6415', 'name and tambon decide without a birth year'],
    ];
    await syncModule(
      'ELDERLY_OK',
      cases.map(([name], rowIndex) => ({
        rowIndex,
        tambon: 'บ้านกลาง',
        prefix: 'นาย',
        full_name: `${name} ตัวอย่าง`,
        birth_year_be: '2495',
        summary_result: 'ปกติ',
        screener: '',
        ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, 'ปกติ'])),
        record: { เลขบัตรประชาชน: '11111111XXXXX', 'วัน/เดือน/ปี(เกิด)': '30-11-2495' },
      })),
      'c',
    );
    const { results } = await env.DB.prepare(
      `SELECT unit_code FROM elderly_ok_records
       WHERE sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = '2570' AND module_key = 'ELDERLY_OK')
       ORDER BY row_index`,
    ).all<{ unit_code: string }>();
    expect(cases.map(([name, , why], i) => [name, results[i]?.unit_code, why])).toEqual(cases);
  });
});
