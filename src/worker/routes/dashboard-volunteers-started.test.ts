import { env } from 'cloudflare:workers';
import {
  CARB_STATUS_COLUMNS,
  NCDS_STATUS_COLUMNS,
  volunteersStartedResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';

const ORIGIN = 'https://dashboard.example.test';
const NOW_MS = Date.parse('2026-12-20T05:00:00Z');
const DONE = 'ดำเนินการสำเร็จ (5 คน)';
const NOT_DONE = 'ยังไม่ดำเนินการ';

/** Synthetic rows: service unit, tambon, name of the อสม., and whether the job was started. */
type VolunteerRow = [unit: string, tambon: string, name: string, started: boolean];

const NCDS: VolunteerRow[] = [
  ['A', 'บ้านกลาง', 'หนึ่ง ทดสอบ', false],
  ['A', 'บ้านกลาง', 'สอง ทดสอบ', true],
  ['A', 'บ้านกลาง', 'สาม ทดสอบ', true],
  ['A', 'บ้านกลาง', 'สี่ ทดสอบ', false],
  // Two people of one name
  ['A', 'บ้านกลาง', 'ซ้ำ ทดสอบ', false],
  ['A', 'บ้านกลาง', 'ซ้ำ ทดสอบ', false],
  // Same name as an อสม. of unit A who has started
  ['B', 'บ้านหนุน', 'สอง ทดสอบ', false],
  ['B', 'เตาปูน', 'ห้า ทดสอบ', false],
  ['OFFICE', 'บ้านกลาง', 'หก ทดสอบ', false],
  // A row without a name is nobody's อสม.
  ['OFFICE', 'บ้านกลาง', '', false],
];
const CARB: VolunteerRow[] = NCDS.map(([unit, tambon, name]) => [
  unit,
  tambon,
  name,
  name === 'สาม ทดสอบ',
]);
/** Service unit, tambon, name on the elderly list, people. */
const WAITING: Array<[string, string, string, number]> = [
  ['A', 'บ้านกลาง', 'หนึ่ง  ทดสอบ', 4],
  ['A', 'บ้านกลาง', 'นายสอง ทดสอบ', 2],
  ['A', 'บ้านกลาง', 'ซ้ำ ทดสอบ', 3],
  ['A', 'บ้านกลาง', '-', 1],
  ['B', 'บ้านหนุน', 'สอง ทดสอบ', 5],
  ['B', 'บ้านหนุน', 'ห้า ทดสอบ', 1],
  ['', 'บ้านกลาง', 'หนึ่ง ทดสอบ', 1],
  ['', 'บ้านกลาง', '', 2],
];
const SCREENED: Array<[string, string, string]> = [
  // The tambon of a screened row says nothing about its unit (ADR-0023)
  ['A', 'เตาปูน', 'นาง สาม ทดสอบ'],
  ['A', 'บ้านกลาง', 'สี่ ทดสอบ'],
  ['B', 'บ้านหนุน', 'คนอื่น ทดสอบ'],
];

const cookies: Record<string, string> = {};

async function load(user: string, query = '') {
  const res = await createApp({ now: () => NOW_MS }).request(
    `${ORIGIN}/api/dashboard/volunteers-started?budgetYear=2570${query}`,
    { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[user]}` } },
    env,
  );
  expect(res.status).toBe(200);
  return volunteersStartedResponseSchema.parse(await res.json());
}

describe('GET /api/dashboard/volunteers-started (#168, ADR-0025)', () => {
  beforeAll(async () => {
    const statuses = (columns: readonly string[], started: boolean) =>
      Object.fromEntries(columns.map((c, i) => [c, started && i === 0 ? DONE : NOT_DONE]));
    const insertVolunteers = (
      table: 'ncds_records' | 'carb_records',
      columns: readonly string[],
      rows: VolunteerRow[],
    ) =>
      rows.map(([unit, tambon, name, started], i) =>
        env.DB.prepare(
          `INSERT INTO ${table} (budget_year, sync_run_id, row_index, tambon, unit_code, record_json)
           VALUES ('2570', 'run', ?, ?, ?, ?)`,
        ).bind(
          i,
          tambon,
          unit,
          JSON.stringify({ 'ชื่อ-นามสกุล': name, ...statuses(columns, started) }),
        ),
      );
    let person = 0;
    await env.DB.batch([
      ...[
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(
        `INSERT INTO units (code, name, tambon, service_type, active) VALUES
         ('A', 'รพ.สต.เอ', 'บ้านกลาง', '', 1),
         ('B', 'รพ.สต.บี', 'บ้านหนุน', '', 1),
         ('OFFICE', 'สำนักงานสาธารณสุขอำเภอทดสอบ', 'บ้านกลาง', 'สำนักงานสาธารณสุขอำเภอ', 1)`,
      ),
      env.DB.prepare(
        `INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES
         ('1', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านหนึ่ง', 'A', 1, 1),
         ('2', '54060101', '540601', 'บ้านหนุน', 1, 'บ้านสอง', 'B', 1, 1)`,
      ),
      env.DB.prepare(
        `INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES
         ('vs-admin@example.test', '', '', 'ADMIN', 1),
         ('vs-staff@example.test', 'บ้านกลาง', 'A', 'STAFF', 1),
         ('vs-lost@example.test', '', '', 'STAFF', 1)`,
      ),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES ('run', '2570', 'NCDS', 'committed')",
      ),
      env.DB.prepare(
        `INSERT INTO sync_meta (budget_year, module_key, active_run_id) VALUES
         ('2570', 'NCDS', 'run'), ('2570', 'CARB', 'run'),
         ('2570', 'ELDERLY_WAIT', 'run'), ('2570', 'ELDERLY_OK', 'run')`,
      ),
      ...insertVolunteers('ncds_records', NCDS_STATUS_COLUMNS, NCDS),
      ...insertVolunteers('carb_records', CARB_STATUS_COLUMNS, CARB),
      ...WAITING.flatMap(([unit, tambon, name, people]) =>
        Array.from({ length: people }, () =>
          env.DB.prepare(
            `INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json)
             VALUES ('2570', 'run', ?, ?, ?, ?)`,
          ).bind(person++, tambon, unit, JSON.stringify({ 'อสม.รับผิดชอบ': name })),
        ),
      ),
      ...SCREENED.map(([unit, tambon, name], i) =>
        env.DB.prepare(
          `INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, full_name, screener, summary_result)
           VALUES ('2570', 'run', ?, ?, ?, 'ผู้สูงอายุ ทดสอบ', ?, 'ปกติ')`,
        ).bind(i, tambon, unit, name),
      ),
    ]);
    for (const user of ['admin', 'staff', 'lost']) {
      cookies[user] = (await createSession(env.DB, `vs-${user}@example.test`, NOW_MS)).rawToken;
    }
  });

  it('counts อสม. and the people waiting with them by the number of jobs started', async () => {
    const { total, units } = await load('admin');
    expect(units).toEqual([
      {
        unitCode: 'A',
        unitName: 'รพ.สต.เอ',
        // หนึ่ง and both of one name: none. สอง and สี่: 1 job. สาม: all three
        volunteers: [3, 2, 0, 1],
        // Three people belong to one of two อสม. of the same name, one to nobody
        waiting: [4, 2, 0, 0],
        waitingUnmatched: 4,
      },
      {
        unitCode: 'B',
        unitName: 'รพ.สต.บี',
        volunteers: [2, 0, 0, 0],
        waiting: [6, 0, 0, 0],
        waitingUnmatched: 0,
      },
    ]);
    // With the rows of the district office and the people without a unit
    expect(total).toEqual({
      volunteers: [7, 2, 0, 1],
      waiting: [10, 2, 0, 0],
      waitingUnmatched: 7,
    });
  });

  it('keeps unit users to their own unit, and gives nothing to a user without one', async () => {
    const { total, units } = await load('staff');
    expect(units.map((unit) => unit.unitCode)).toEqual(['A']);
    expect(total).toEqual({ volunteers: [3, 2, 0, 1], waiting: [4, 2, 0, 0], waitingUnmatched: 4 });
    expect((await load('staff', '&unit=B')).units).toEqual([]);

    const none = { volunteers: [0, 0, 0, 0], waiting: [0, 0, 0, 0], waitingUnmatched: 0 };
    expect(await load('lost')).toMatchObject({ total: none, units: [] });
  });

  it('narrows both counts to a tambon, and still finds the screenings of other tambons', async () => {
    const { total } = await load('admin', `&unit=B&tambon=${encodeURIComponent('บ้านหนุน')}`);
    // One person waits with ห้า, who is an อสม. of another tambon and not in this count
    expect(total).toEqual({ volunteers: [1, 0, 0, 0], waiting: [5, 0, 0, 0], waitingUnmatched: 1 });

    const inA = await load('staff', `&tambon=${encodeURIComponent('บ้านกลาง')}`);
    // สาม screened people of another tambon, which counts as started all the same
    expect(inA.total?.volunteers).toEqual([3, 2, 0, 1]);
  });

  it('names nobody', async () => {
    expect(JSON.stringify(await load('admin'))).not.toContain('ทดสอบ');
  });

  it('has no figures while a job has no data for the year', async () => {
    await env.DB.prepare(
      "UPDATE sync_meta SET active_run_id = NULL WHERE module_key = 'CARB'",
    ).run();
    expect(await load('admin')).toEqual({ budgetYear: '2570', total: null, units: [] });
    await env.DB.prepare(
      "UPDATE sync_meta SET active_run_id = 'run' WHERE module_key = 'CARB'",
    ).run();
  });

  it('needs a login', async () => {
    const res = await createApp().request(`${ORIGIN}/api/dashboard/volunteers-started`, {}, env);
    expect(res.status).toBe(401);
  });
});
