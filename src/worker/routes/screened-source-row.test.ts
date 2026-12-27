import { env } from 'cloudflare:workers';
import type { SyncElderlyOkChunkRow } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { syncedRun, waiting } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-27T09:00:00+07:00');
const YEAR = '2570';
const TAMBON = 'บ้านกลาง';
const UNIT = '90001';
const RUNNER_TOKEN = 'synthetic-runner-token-source-row';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };

/** Columns of the source file, with values found nowhere else. */
const HOUSE_NUMBER = '88/8';
const BIRTH_DATE = '30/11/2492';

/** As the parser returns them, and more than one insert statement or one chunk takes. */
const ROWS: SyncElderlyOkChunkRow[] = Array.from({ length: 23 }, (_, i) => {
  const result = i % 3 === 0 ? 'เสี่ยง' : 'ปกติ';
  const full_name = `คนที่${i + 1} ตัวอย่าง`;
  return {
    rowIndex: i,
    tambon: TAMBON,
    prefix: 'นาง',
    full_name,
    birth_year_be: '2492',
    summary_result: result,
    screener: 'สมหญิง ตัวอย่าง',
    dim1: 'ปกติ',
    dim2: result,
    dim3: 'ปกติ',
    dim4: 'ปกติ',
    dim5: 'ปกติ',
    dim6: 'ปกติ',
    dim7: 'ปกติ',
    dim8: 'ปกติ',
    dim9: 'ปกติ',
    record: {
      ลำดับ: i + 1,
      คำนำหน้า: 'นาง',
      'ชื่อ-นามสกุล': full_name,
      'วัน/เดือน/ปี(เกิด)': BIRTH_DATE,
      บ้านเลขที่: HOUSE_NUMBER,
      หมู่ที่: 3,
      ตำบล: TAMBON,
      อำเภอ: 'สอง',
      จังหวัด: 'แพร่',
      'ผลการคัดกรอง_ด้านที่ 1': 'ปกติ',
      'ด้านที่ 2': result,
      'ด้านที่ 3': 'ปกติ',
      'ด้านที่ 4': 'ปกติ',
      'ด้านที่ 5': 'ปกติ',
      'ด้านที่ 6': 'ปกติ',
      'ด้านที่ 7': 'ปกติ',
      'ด้านที่ 8': 'ปกติ',
      'ด้านที่ 9': 'ปกติ',
      สรุปผล: result,
      ผู้คัดกรอง: 'สมหญิง ตัวอย่าง',
    },
  };
});

const ENDPOINTS = [
  'tambons',
  'dashboard/units',
  'dashboard/overview',
  'dashboard/volunteers-started',
  `dashboard/unit-volunteers?unit=${UNIT}`,
  `dashboard/unit-detail?unit=${UNIT}`,
  'dashboard/trends',
  'elderly',
  'elderly/screened',
  'elderly/wait',
  'elderly/action-plan',
  'elderly/summary',
  'elderly/results',
  'elderly/volunteers',
  'elderly/screeners',
  'elderly/people',
  'elderly/people/export',
];

/** What reads the house number or the village of the file (#186). */
const READS_ADDRESS = [
  'elderly/summary',
  'elderly/volunteers',
  'elderly/screeners',
  'elderly/people',
  'elderly/people/export',
];

describe('the source row of a screened person (#182, ADR-0027)', () => {
  const app = createApp({ now: () => NOW });
  const cookies: Record<string, string> = {};

  const post = (path: string, body: unknown) =>
    app.request(
      `${ORIGIN}/api/sync/${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RUNNER_TOKEN}` },
        body: JSON.stringify(body),
      },
      testEnv,
    );

  const stage = async (expectedRows: number) => {
    const res = await post('stage', {
      moduleKey: 'ELDERLY_OK',
      budgetYear: YEAR,
      contentHash: 'a'.repeat(64),
      expectedRows,
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { runId: string }).runId;
  };

  const sync = async (sent: unknown[]) => {
    const runId = await stage(sent.length);
    for (let i = 0; i < sent.length; i += 15) {
      const chunk = { runId, moduleKey: 'ELDERLY_OK', rows: sent.slice(i, i + 15) };
      expect((await post('chunk', chunk)).status).toBe(200);
    }
    expect((await post('commit', { runId })).status).toBe(200);
    return runId;
  };

  const storedRows = async (runId: string) => {
    const { results } = await env.DB.prepare(
      'SELECT record_json FROM elderly_ok_records WHERE sync_run_id = ? ORDER BY row_index',
    )
      .bind(runId)
      .all<{ record_json: string | null }>();
    return results.map((r) => r.record_json);
  };

  const withoutSourceRow = () => ROWS.map((row) => ({ ...row, record: undefined }));

  beforeAll(async () => {
    await env.DB.batch([
      ...[
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
        'personal_records',
        'unit_progress_snapshots',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, 'รพ.สต.ตัวอย่างหนึ่ง', ?, 'GA0090001', 'รพ.สต.', 1)",
      ).bind(UNIT, TAMBON),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602003', '54060203', '540602', ?, 3, 'บ้านต้นผึ้ง', ?, 1, 1)",
      ).bind(TAMBON, UNIT),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('source-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('source-staff@example.test', ?, ?, 'STAFF', 1)",
      ).bind(TAMBON, UNIT),
      ...syncedRun(YEAR, 'ELDERLY_WAIT'),
      waiting(YEAR, UNIT, TAMBON, 'รอหนึ่ง ตัวอย่าง', 71, '3', 'สมหญิง ตัวอย่าง'),
    ]);
    for (const user of ['super', 'staff']) {
      const session = await createSession(env.DB, `source-${user}@example.test`, NOW);
      cookies[user] = session.rawToken;
    }
  });

  it('is stored whole for every row, across chunks and insert statements', async () => {
    const stored = await storedRows(await sync(ROWS));
    expect(stored.map((json) => JSON.parse(json ?? 'null') as unknown)).toEqual(
      ROWS.map((row) => row.record),
    );
  });

  it('may be missing, as from a sync host that is not updated yet', async () => {
    const stored = await storedRows(await sync(withoutSourceRow()));
    expect(stored).toEqual(Array.from({ length: 23 }, () => null));
  });

  it('is refused with a full national ID, by the Worker and by the database', async () => {
    const runId = await stage(1);
    const row = { ...ROWS[0], record: { ลำดับ: 1, เลขบัตรประชาชน: '1111111111111' } };
    const res = await post('chunk', { runId, moduleKey: 'ELDERLY_OK', rows: [row] });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'FORBIDDEN_PII_FIELD' } });
    expect(await storedRows(runId)).toEqual([]);

    await expect(
      env.DB.prepare(
        'INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, record_json) VALUES (?, ?, 0, ?)',
      )
        .bind(YEAR, runId, JSON.stringify(row.record))
        .run(),
    ).rejects.toThrow(/CHECK/);
  });

  it('gives the house number and the village only, and changes no daily snapshot', async () => {
    const readAll = async () => {
      const bodies: Record<string, string> = {};
      for (const user of ['super', 'staff']) {
        for (const endpoint of ENDPOINTS) {
          const url = new URL(`${ORIGIN}/api/${endpoint}`);
          url.searchParams.set('budgetYear', YEAR);
          const res = await app.request(
            url.toString(),
            { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[user]}` } },
            testEnv,
          );
          expect(res.status, endpoint).toBe(200);
          bodies[`${user} ${endpoint}`] = await res.text();
        }
      }
      const snapshots = await env.DB.prepare(
        'SELECT * FROM unit_progress_snapshots ORDER BY snapshot_date, unit_code',
      ).all();
      expect(snapshots.results.length).toBeGreaterThan(0);
      return {
        bodies,
        snapshots: snapshots.results.map((row) => ({ ...row, captured_at: '' })),
      };
    };

    await env.DB.prepare('DELETE FROM unit_progress_snapshots').run();
    await sync(withoutSourceRow());
    const before = await readAll();

    await env.DB.prepare('DELETE FROM unit_progress_snapshots').run();
    await sync(ROWS);
    const after = await readAll();

    expect(after.snapshots).toEqual(before.snapshots);
    for (const [key, body] of Object.entries(after.bodies)) {
      if (!READS_ADDRESS.includes(key.split(' ')[1] ?? '')) {
        expect(body, key).toBe(before.bodies[key]);
      }
    }
    expect(JSON.parse(after.bodies['staff elderly/screened'] ?? '')).toMatchObject({ total: 23 });
    for (const [endpoint, body] of Object.entries(after.bodies)) {
      expect(body.includes(HOUSE_NUMBER), endpoint).toBe(/elderly\/people/.test(endpoint));
      expect(body, endpoint).not.toContain(BIRTH_DATE);
    }
  });
});
