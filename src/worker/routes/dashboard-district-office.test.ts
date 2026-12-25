import { env } from 'cloudflare:workers';
import {
  dashboardOverviewResponseSchema,
  dashboardUnitsResponseSchema,
  elderlyActionPlanResponseSchema,
  elderlyJsonResponseSchema,
  elderlyScreenedListResponseSchema,
  elderlyWaitListResponseSchema,
  ncdsResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { refreshActiveUnitDatasetsForUnitChange } from '../services/unit-resolution';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T09:00:00+07:00');
const RUNNER_TOKEN = 'synthetic-runner-token-district-office';
const OFFICE = 'สำนักงานสาธารณสุขอำเภอสอง';
const HOSPITAL = 'โรงพยาบาลสอง';

describe('District office is not a service-unit row (#79)', () => {
  const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };
  let cookie = '';

  async function get(path: string) {
    const res = await createApp({ now: () => FIXED_NOW_MS }).request(
      `${HTTPS_ORIGIN}${path}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookie}` } },
      testEnv,
    );
    expect(res.status).toBe(200);
    return res.json();
  }

  async function runnerPost(path: string, body: unknown) {
    const res = await createApp({ now: () => FIXED_NOW_MS }).request(
      `${HTTPS_ORIGIN}${path}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${RUNNER_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    expect(res.status).toBeLessThan(300);
    return (await res.json()) as { runId: string };
  }

  /** Commits one volunteer per name in `affiliations`, the way the TH Sync Runner does. */
  async function syncVolunteers(
    moduleKey: 'NCDS' | 'CARB',
    budgetYear: string,
    hash: string,
    affiliations: string[],
  ) {
    const { runId } = await runnerPost('/api/sync/stage', {
      moduleKey,
      budgetYear,
      contentHash: hash.repeat(64),
      expectedRows: affiliations.length,
    });
    await runnerPost('/api/sync/chunk', {
      runId,
      moduleKey,
      rows: affiliations.map((unit, rowIndex) => ({
        rowIndex,
        tambon: 'บ้านกลาง',
        record: {
          'ชื่อ-นามสกุล': `อสม ทดสอบ ${rowIndex}`,
          ตำบล: 'บ้านกลาง',
          สังกัดหน่วยบริการ: unit,
          สถานะนับคาร์บตนเอง: 'ดำเนินการสำเร็จ',
          สถานะนับคาร์บประชาชน: 'รอดำเนินการ',
        },
      })),
    });
    await runnerPost('/api/sync/commit', { runId });
  }

  beforeAll(async () => {
    const unitSql =
      'INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, ?, ?, ?, ?, 1)';
    await env.DB.batch([
      ...[
        'unit_progress_snapshots',
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(unitSql).bind('00001', OFFICE, 'บ้านกลาง', '', 'สำนักงานสาธารณสุขอำเภอ'),
      env.DB.prepare(unitSql).bind('11170', HOSPITAL, 'บ้านกลาง', 'GA0011170', 'โรงพยาบาลชุมชน'),
      env.DB.prepare(unitSql).bind(
        '6415',
        'รพ.สต.บ้านวังดิน',
        'บ้านกลาง',
        'GA0006415',
        'ศูนย์บริการสาธารณสุข อปท.',
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('office-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
    ]);
    cookie = (await createSession(env.DB, 'office-super@example.test', FIXED_NOW_MS)).rawToken;
    const affiliations = [OFFICE, OFFICE, HOSPITAL, 'รพ.สต.บ้านวังดิน'];
    await syncVolunteers('NCDS', '2569', 'c', affiliations);
    await syncVolunteers('CARB', '2569', 'a', affiliations);
  });

  it('leaves the office out of the unit filter options', async () => {
    const body = dashboardUnitsResponseSchema.parse(
      await get('/api/dashboard/units?budgetYear=2569'),
    );
    expect(body.units.map((u) => u.code).sort()).toEqual(['11170', '6415']);
  });

  it('counts volunteers recorded under the office at the district hospital when synced', async () => {
    const body = dashboardOverviewResponseSchema.parse(
      await get('/api/dashboard/overview?budgetYear=2569'),
    );
    expect(body.units.map((u) => u.unitCode).sort()).toEqual(['11170', '6415']);
    expect(body.units.find((u) => u.unitCode === '11170')?.carbTotal).toBe(3);
    expect(body.totals.carbTotal).toBe(4);
    expect(body.totals.unitCount).toBe(2);
  });

  it('names the hospital, not the office, in the NCDs records', async () => {
    const body = ncdsResponseSchema.parse(await get('/api/ncds?budgetYear=2569'));
    expect(body.total).toBe(4);
    expect(body.records.map((r) => r['สังกัดหน่วยบริการ'])).not.toContain(OFFICE);
    expect(body.records.filter((r) => r['สังกัดหน่วยบริการ'] === HOSPITAL)).toHaveLength(3);
  });

  it('keeps rows stored before this rule in the district total as unmapped, never as an office row', async () => {
    await env.DB.prepare(
      "UPDATE carb_records SET unit_code = '00001' WHERE budget_year = '2569' AND row_index < 2",
    ).run();
    const body = dashboardOverviewResponseSchema.parse(
      await get('/api/dashboard/overview?budgetYear=2569'),
    );
    expect(body.units.map((u) => u.unitCode)).not.toContain('00001');
    expect(body.units.find((u) => u.isUnmapped)?.carbTotal).toBe(2);
    expect(body.totals.carbTotal).toBe(4);
  });

  it('shows the same rows as unmapped in the NCDs records until the dataset is re-resolved', async () => {
    await env.DB.prepare(
      "UPDATE ncds_records SET unit_code = '00001' WHERE budget_year = '2569' AND row_index < 2",
    ).run();
    const body = ncdsResponseSchema.parse(await get('/api/ncds?budgetYear=2569'));
    const unmapped = body.records.filter((r) => r['สังกัดหน่วยบริการ'] === 'ยังไม่ระบุหน่วยบริการ');
    expect(unmapped).toHaveLength(2);
    expect(unmapped.every((r) => r.unit_code === undefined)).toBe(true);
  });

  it('gives the rows back to the hospital when the hospital is switched off and on again', async () => {
    const rowsOf = async (code: string) =>
      (
        await env.DB.prepare('SELECT COUNT(*) AS n FROM carb_records WHERE unit_code = ?')
          .bind(code)
          .first<{ n: number }>()
      )?.n;
    await env.DB.prepare("UPDATE units SET active = 0 WHERE code = '11170'").run();
    await refreshActiveUnitDatasetsForUnitChange(env.DB, '11170', HOSPITAL, false);
    expect(await rowsOf('11170')).toBe(0);
    await env.DB.prepare("UPDATE units SET active = 1 WHERE code = '11170'").run();
    await refreshActiveUnitDatasetsForUnitChange(env.DB, '11170', HOSPITAL, true);
    expect(await rowsOf('11170')).toBe(3);
  });

  it('still counts the volunteers at the hospital when the office is inactive', async () => {
    await env.DB.prepare("UPDATE units SET active = 0 WHERE code = '00001'").run();
    await syncVolunteers('NCDS', '2567', 'd', [OFFICE, HOSPITAL]);
    const body = ncdsResponseSchema.parse(await get('/api/ncds?budgetYear=2567'));
    expect(body.records.map((r) => r['สังกัดหน่วยบริการ'])).toEqual([HOSPITAL, HOSPITAL]);
    await env.DB.prepare("UPDATE units SET active = 1 WHERE code = '00001'").run();
  });

  it('never lists the office on the elderly tab, even for rows stored with its code', async () => {
    const run = (id: string, moduleKey: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, '2569', ?, 'committed', ?, 1, 1)",
      ).bind(id, moduleKey, 'e'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2569', ?, ?, '30/09/2569 08:04', 'ok')",
      ).bind(moduleKey, id),
    ];
    await env.DB.batch([
      ...run('office-wait', 'ELDERLY_WAIT'),
      ...run('office-ok', 'ELDERLY_OK'),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'office-wait', 0, 'บ้านกลาง', '00001', ?)",
      ).bind(JSON.stringify({ 'ชื่อ-นามสกุล': 'ผู้สูงอายุ ทดสอบ', ตำบล: 'บ้านกลาง', หมู่ที่: '1' })),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, full_name, summary_result) VALUES ('2569', 'office-ok', 0, 'บ้านกลาง', '00001', 'ผู้สูงอายุ ทดสอบ', 'ปกติ')",
      ),
    ]);
    const bodies = [
      elderlyJsonResponseSchema.parse(await get('/api/elderly?budgetYear=2569')),
      elderlyWaitListResponseSchema.parse(await get('/api/elderly/wait?budgetYear=2569')),
      elderlyScreenedListResponseSchema.parse(await get('/api/elderly/screened?budgetYear=2569')),
      elderlyActionPlanResponseSchema.parse(await get('/api/elderly/action-plan?budgetYear=2569')),
    ];
    for (const body of bodies) {
      expect(JSON.stringify(body)).not.toContain(OFFICE);
      expect(JSON.stringify(body)).not.toContain('00001');
    }
  });

  it('gives no unit user the names in rows of the office, of no unit, or of an inactive unit', async () => {
    const wait = (row: number, unitCode: string, name: string) =>
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2569', 'office-wait', ?, 'บ้านกลาง', ?, ?)",
      ).bind(row, unitCode, JSON.stringify({ 'ชื่อ-นามสกุล': name, ตำบล: 'บ้านกลาง' }));
    const screened = (row: number, unitCode: string, name: string) =>
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, full_name, summary_result) VALUES ('2569', 'office-ok', ?, 'บ้านกลาง', ?, ?, 'ปกติ')",
      ).bind(row, unitCode, name);
    const volunteer = (row: number, unitCode: string, name: string) =>
      env.DB.prepare(
        "UPDATE ncds_records SET unit_code = ?, record_json = ? WHERE budget_year = '2569' AND row_index = ?",
      ).bind(unitCode, JSON.stringify({ 'ชื่อ-นามสกุล': name, ตำบล: 'บ้านกลาง' }), row);
    const rows = [
      ['00001', 'ลับ สำนักงาน'],
      ['', 'ลับ ไม่ระบุหน่วย'],
      ['9999', 'ลับ หน่วยปิด'],
    ] as const;
    const user = (email: string, unitCode: string) =>
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, 'บ้านกลาง', ?, 'STAFF', 1)",
      ).bind(email, unitCode);
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, service_type, active) VALUES ('9999', 'หน่วยที่ปิดแล้ว', 'บ้านกลาง', '', 0)",
      ),
      ...rows.flatMap(([unitCode, name], i) => [
        wait(10 + i, unitCode, name),
        screened(10 + i, unitCode, name),
        volunteer(i, unitCode, name),
      ]),
      user('office-only@example.test', '00001'),
      user('office-mixed@example.test', '00001, 9999, 6415'),
    ]);

    const paths = ['ncds', 'elderly/wait', 'elderly/screened', 'elderly/action-plan'];
    const superCookie = cookie;
    expect(JSON.stringify(await get('/api/ncds?budgetYear=2569'))).toContain('ลับ สำนักงาน');
    try {
      for (const email of ['office-only@example.test', 'office-mixed@example.test']) {
        cookie = (await createSession(env.DB, email, FIXED_NOW_MS)).rawToken;
        for (const path of paths) {
          for (const filter of ['', '&unit=00001', '&unit=9999']) {
            const text = JSON.stringify(await get(`/api/${path}?budgetYear=2569${filter}`));
            expect(text).not.toContain('ลับ');
          }
        }
      }
    } finally {
      cookie = superCookie;
    }
  });

  it('does not hand rows back to the office when the office is edited in /admin', async () => {
    await env.DB.prepare(
      "UPDATE carb_records SET unit_code = '11170' WHERE budget_year = '2569' AND row_index < 2",
    ).run();
    await refreshActiveUnitDatasetsForUnitChange(env.DB, '00001', OFFICE, true);
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM carb_records WHERE unit_code = '00001'",
    ).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it('leaves the rows unmapped when no single district hospital exists', async () => {
    await env.DB.prepare("UPDATE units SET active = 0 WHERE code = '11170'").run();
    await syncVolunteers('CARB', '2568', 'b', [OFFICE, 'รพ.สต.บ้านวังดิน']);
    const body = dashboardOverviewResponseSchema.parse(
      await get('/api/dashboard/overview?budgetYear=2568'),
    );
    expect(body.units.find((u) => u.isUnmapped)?.carbTotal).toBe(1);
    expect(body.totals.carbTotal).toBe(2);
  });
});
