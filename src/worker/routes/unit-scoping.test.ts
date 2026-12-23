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
        `${HTTPS_ORIGIN}/api/carb?budgetYear=2570`,
        { headers: cookieHeader(wangdinCookie) },
        testEnv,
      )
    ).json()) as { total: number };
    expect(carbW.total).toBe(1);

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
});
