import { env } from 'cloudflare:workers';
import { NCDS_STATUS_COLUMNS, ncdsLastYearResponseSchema, TOP_CITIZENS_BIN } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');

describe('GET /api/ncds/last-year (#87)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const unit = env.DB.prepare(
      'INSERT INTO units (code, name, tambon, hospcode9, active) VALUES (?, ?, ?, ?, 1)',
    );
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    const run = (year: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, 'NCDS', 'committed', ?, 1, 1)",
      ).bind(`last-${year}`, year, 'd'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES (?, 'NCDS', ?, '25/12/2569 08:04', 'ok')",
      ).bind(year, `last-${year}`),
    ];
    let row = 0;
    const volunteer = (
      year: string,
      unitCode: string,
      prefix: string,
      name: string,
      done: string,
    ) =>
      env.DB.prepare(
        'INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        year,
        `last-${year}`,
        row++,
        unitCode === '90002' ? 'บ้านหนุน' : 'บ้านกลาง',
        unitCode,
        JSON.stringify({
          คำนำหน้า: prefix,
          'ชื่อ-นามสกุล': name,
          ...Object.fromEntries(
            NCDS_STATUS_COLUMNS.map((column, i) => [
              column,
              done[i] === '1' ? 'ดำเนินการสำเร็จ (3 คน)' : 'ยังไม่ได้ดำเนินการ',
            ]),
          ),
        }),
      );

    await env.DB.batch([
      ...['sync_meta', 'ncds_records', 'sync_runs', 'villages', 'units'].map((table) =>
        env.DB.prepare(`DELETE FROM ${table}`),
      ),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', 'บ้านกลาง', 'GA0090001'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', 'บ้านหนุน', 'GA0090002'),
      user.bind('last-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('last-unit@example.test', 'บ้านกลาง', '90001', 'UNIT_ADMIN'),
      user.bind('last-unscoped@example.test', '', '', 'STAFF'),
      ...run('2569'),
      ...run('2570'),

      // Did all six last year and has not started this year; the prefix and spacing changed
      volunteer('2569', '90001', 'น.ส.', 'สมหญิง ตัวอย่าง', '111111'),
      volunteer('2570', '90001', 'นาง', 'สมหญิง  ตัวอย่าง', '000000'),
      // Did all six last year and has started this year
      volunteer('2569', '90001', 'นาย', 'สมชาย ตัวอย่าง', '111111'),
      volunteer('2570', '90001', 'นาย', 'สมชาย ตัวอย่าง', '010000'),
      // Did all six last year; someone of this name is now listed in another unit only
      volunteer('2569', '90001', 'นาย', 'ย้ายหน่วย ตัวอย่าง', '111111'),
      volunteer('2570', '90002', 'นาย', 'ย้ายหน่วย ตัวอย่าง', '000000'),
      // Did not finish last year
      volunteer('2569', '90001', 'นาย', 'ไม่ครบ ตัวอย่าง', '110000'),
      volunteer('2570', '90001', 'นาย', 'ไม่ครบ ตัวอย่าง', '000000'),
      // Two of one name last year, one this year
      volunteer('2569', '90002', 'นาง', 'ชื่อซ้ำ ตัวอย่าง', '111111'),
      volunteer('2569', '90002', 'นาง', 'ชื่อซ้ำ ตัวอย่าง', '111111'),
      volunteer('2570', '90002', 'นาง', 'ชื่อซ้ำ ตัวอย่าง', '000000'),
    ]);

    for (const name of ['super', 'unit', 'unscoped']) {
      const session = await createSession(env.DB, `last-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (who: string, query = 'budgetYear=2570') =>
    app.request(
      `${ORIGIN}/api/ncds/last-year?${query}`,
      cookies[who]
        ? { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } }
        : undefined,
      env,
    );
  const load = async (who: string, query?: string) => {
    const res = await request(who, query);
    expect(res.status).toBe(200);
    return ncdsLastYearResponseSchema.strict().parse(await res.json());
  };

  /** Every volunteer of last year's fixture screened three citizens. */
  const citizens = (volunteers: number) => ({
    bins: Array.from({ length: TOP_CITIZENS_BIN + 1 }, (_, n) => (n === 3 ? volunteers : 0)),
    unstated: 0,
  });

  const UNIT_ONE = {
    budgetYear: '2569',
    total: 4,
    itemsDone: [4, 4, 3, 3, 3, 3],
    citizens: citizens(4),
    complete: 3,
    completeStillListed: 2,
    completeNotStarted: 1,
  };

  it('counts how last year ended and what those who did all six items have done since', async () => {
    expect(await load('super')).toEqual({
      budgetYear: '2570',
      lastYear: {
        budgetYear: '2569',
        total: 6,
        itemsDone: [6, 6, 5, 5, 5, 5],
        citizens: citizens(6),
        complete: 5,
        completeStillListed: 3,
        completeNotStarted: 2,
      },
    });
  });

  it('follows the unit and tambon filters', async () => {
    const unit = await load('super', 'budgetYear=2570&unit=90001');
    expect(unit.lastYear).toEqual(UNIT_ONE);
    const tambon = `budgetYear=2570&tambon=${encodeURIComponent('บ้านกลาง')}`;
    expect((await load('super', tambon)).lastYear).toEqual(UNIT_ONE);
  });

  it('keeps a unit user inside their own unit, whatever they ask for', async () => {
    expect((await load('unit')).lastYear).toEqual(UNIT_ONE);
    expect((await load('unit', 'budgetYear=2570&unit=90002')).lastYear).toBeNull();
    const tambon = `budgetYear=2570&tambon=${encodeURIComponent('บ้านหนุน')}`;
    expect((await load('unit', tambon)).lastYear).toBeNull();
    expect((await load('unscoped')).lastYear).toBeNull();
    expect((await request('guest')).status).toBe(401);
  });

  it('returns no figures, not zeros, when the year before was never synced', async () => {
    expect(await load('super', 'budgetYear=2569')).toEqual({ budgetYear: '2569', lastYear: null });
  });

  it('returns counts only and rejects a bad year', async () => {
    expect(await (await request('super')).text()).not.toContain('ตัวอย่าง');
    expect((await request('super', 'budgetYear=1999')).status).toBe(400);
  });
});
