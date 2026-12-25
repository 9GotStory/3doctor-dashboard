import { env } from 'cloudflare:workers';
import { apiErrorEnvelopeSchema, dashboardUnitDetailResponseSchema } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const NCDS_CITIZENS = 'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป';

describe('GET /api/dashboard/unit-detail (#83)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const unit = env.DB.prepare(
      'INSERT INTO units (code, name, tambon, active) VALUES (?, ?, ?, 1)',
    );
    const village = env.DB.prepare(
      'INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)',
    );
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    const run = (id: string, moduleKey: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, '2570', ?, 'committed', ?, 1, 1)",
      ).bind(id, moduleKey, 'd'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', ?, ?, '25/12/2569 08:04', 'ok')",
      ).bind(moduleKey, id),
    ];
    let row = 0;
    const record = (table: string, id: string, tambon: string, code: string, json: object) =>
      env.DB.prepare(
        `INSERT INTO ${table} (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', ?, ?, ?, ?, ?)`,
      ).bind(id, row++, tambon, code, JSON.stringify(json));
    const wait = (tambon: string, code: string, village: string) =>
      record('elderly_wait_records', 'ud-wait', tambon, code, {
        'ชื่อ-นามสกุล': 'คุณตา ทดสอบ',
        ตำบล: tambon,
        หมู่ที่: village,
        'อสม.รับผิดชอบ': 'สมหญิง ทดสอบ',
      });

    await env.DB.batch([
      ...[
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'sync_runs',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      unit.bind('6415', 'รพ.สต.บ้านวังดิน', 'บ้านกลาง'),
      unit.bind('6411', 'รพ.สต.บ้านหนุน', 'บ้านหนุน'),
      village.bind('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415'),
      village.bind('540602003', '54060203', '540602', 'บ้านกลาง', 3, 'บ้านต้นผึ้ง', '6415'),
      village.bind('540601002', '54060102', '540601', 'บ้านหนุน', 2, 'บ้านหนุนใต้', '6411'),
      user.bind('ud-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('ud-staff@example.test', 'บ้านกลาง', '6415', 'STAFF'),
      user.bind('ud-unscoped@example.test', '', '', 'STAFF'),
      ...run('ud-wait', 'ELDERLY_WAIT'),
      ...run('ud-ncds', 'NCDS'),
      wait('บ้านกลาง', '6415', '3'),
      wait('บ้านกลาง', '6415', '09'),
      wait('บ้านกลาง', '6415', "'9"),
      wait('บ้านกลาง', '6415', ''),
      wait('บ้านกลาง', '6415', '-'),
      wait('บ้านกลาง', '6415', 'ไม่ทราบ'),
      wait('บ้านหนุน', '6411', '2'),
      record('ncds_records', 'ud-ncds', 'บ้านกลาง', '6415', {
        [NCDS_CITIZENS]: 'ดำเนินการสำเร็จ (12 คน)',
      }),
      record('ncds_records', 'ud-ncds', 'บ้านกลาง', '6415', {
        [NCDS_CITIZENS]: 'ดำเนินการสำเร็จ (1,005 คน)',
      }),
      record('ncds_records', 'ud-ncds', 'บ้านกลาง', '6415', { [NCDS_CITIZENS]: 'รอดำเนินการ' }),
      record('ncds_records', 'ud-ncds', 'บ้านหนุน', '6411', {
        [NCDS_CITIZENS]: 'ดำเนินการสำเร็จ (7 คน)',
      }),
    ]);

    for (const name of ['super', 'staff', 'unscoped']) {
      const session = await createSession(env.DB, `ud-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (who: string, query: string) =>
    app.request(
      `${ORIGIN}/api/dashboard/unit-detail?${query}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } },
      env,
    );
  const detail = async (who: string, query: string) => {
    const res = await request(who, query);
    expect(res.status).toBe(200);
    return dashboardUnitDetailResponseSchema.parse(await res.json());
  };

  it('ranks the elderly backlog by village and keeps people without a village last', async () => {
    const body = await detail('super', 'budgetYear=2570&unit=6415');
    expect(body.waitVillages).toEqual([
      { tambon: 'บ้านกลาง', villageNo: 9, villageName: 'บ้านวังดิน', count: 2 },
      { tambon: 'บ้านกลาง', villageNo: 3, villageName: 'บ้านต้นผึ้ง', count: 1 },
      { tambon: 'บ้านกลาง', villageNo: null, villageName: '', count: 3 },
    ]);
  });

  it('adds up the citizens that volunteers reported, and says when a job has no data', async () => {
    const body = await detail('super', 'budgetYear=2570&unit=6415');
    expect(body.citizensScreened).toBe(1017);
    expect(body.citizensInvited).toBeNull();
  });

  it('returns counts only, never a name', async () => {
    const text = await (await request('super', 'budgetYear=2570&unit=6415')).text();
    expect(text).not.toContain('ทดสอบ');
  });

  it('follows the tambon filter of the roster', async () => {
    const body = await detail(
      'super',
      `budgetYear=2570&unit=6415&tambon=${encodeURIComponent('บ้านหนุน')}`,
    );
    expect(body.waitVillages).toEqual([]);
    expect(body.citizensScreened).toBe(0);
  });

  it('gives a unit account its own unit only', async () => {
    expect((await detail('staff', 'budgetYear=2570&unit=6415')).waitVillages).toHaveLength(3);
    for (const [who, unit] of [
      ['staff', '6411'],
      ['unscoped', '6415'],
    ] as const) {
      const body = await detail(who, `budgetYear=2570&unit=${unit}`);
      expect(body.waitVillages).toEqual([]);
      expect(body.citizensScreened).toBe(0);
    }
  });

  it.each(['budgetYear=2570', 'budgetYear=2570&unit=6415,6411', 'budgetYear=9999&unit=6415'])(
    'rejects %s',
    async (query) => {
      const res = await request('super', query);
      expect(res.status).toBe(400);
      expect(apiErrorEnvelopeSchema.parse(await res.json()).error.code).toBe('BAD_REQUEST');
    },
  );

  it('needs a session', async () => {
    const res = await app.request(`${ORIGIN}/api/dashboard/unit-detail?unit=6415`, {}, env);
    expect(res.status).toBe(401);
  });
});
