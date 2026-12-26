import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { captureDailyProgressSnapshot } from '../repositories/dashboard';
import { queryWorkByPeriod } from '../repositories/progress-snapshots';

const NOW_MS = Date.parse('2026-12-25T02:00:00Z'); // 09:00 in Bangkok
const DONE = 'ดำเนินการสำเร็จ';
const PENDING = 'รอดำเนินการ';
const HASH = 'd'.repeat(64);

const NEW_COLUMNS = `ncds_done_self_screen, ncds_done_citizen_screen, ncds_done_advice,
  ncds_done_osk, ncds_done_home_visit, ncds_done_campaign, ncds_not_started,
  ncds_citizens_screened, carb_done_self, carb_done_invite, carb_not_started,
  carb_citizens_invited`;

const EMPTY_COUNTS = {
  ncds_done_self_screen: null,
  ncds_done_citizen_screen: null,
  ncds_done_advice: null,
  ncds_done_osk: null,
  ncds_done_home_visit: null,
  ncds_done_campaign: null,
  ncds_not_started: null,
  ncds_citizens_screened: null,
  carb_done_self: null,
  carb_done_invite: null,
  carb_not_started: null,
  carb_citizens_invited: null,
};

const ncds = (statuses: readonly string[]) =>
  JSON.stringify({
    สถานะการคัดกรองตนเอง: statuses[0],
    'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป': statuses[1],
    สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ: statuses[2],
    'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)': statuses[3],
    สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่: statuses[4],
    'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน': statuses[5],
  });
const carb = (self: string, invite: string) =>
  JSON.stringify({ สถานะนับคาร์บตนเอง: self, สถานะนับคาร์บประชาชน: invite });

function snapshotOf(date: string, unitCode: string) {
  return env.DB.prepare(
    `SELECT ${NEW_COLUMNS} FROM unit_progress_snapshots
     WHERE budget_year = '2570' AND snapshot_date = ? AND unit_code = ?`,
  )
    .bind(date, unitCode)
    .first();
}

describe('Per-item and people counts in the daily snapshot (#81, migration 0009)', () => {
  beforeAll(async () => {
    // Rebuild the table as it was before 0009, with a row in it, then apply 0009 on top
    const migrationQueries = (prefix: string) => {
      const migration = env.TEST_MIGRATIONS?.find((m) => m.name.startsWith(prefix));
      if (!migration) throw new Error(`Migration ${prefix} not found`);
      return migration.queries.map((query) => env.DB.prepare(query));
    };
    await env.DB.prepare('DROP TABLE unit_progress_snapshots').run();
    await env.DB.batch(migrationQueries('0008'));
    await env.DB.prepare(
      `INSERT INTO unit_progress_snapshots (
         budget_year, snapshot_date, unit_code, ncds_total, ncds_avg_percent, carb_total,
         carb_avg_percent, elderly_screened, elderly_wait
       ) VALUES ('2570', '2026-12-20', '90001', 4, 25, 4, 50, 3, 7)`,
    ).run();
    await env.DB.batch(migrationQueries('0009'));

    const unitSql =
      "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES (?, ?, 'บ้านกลาง', ?, 1)";
    const metaSql =
      "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2570', ?, ?, '25/12/2569 08:04', 'ok')";
    const runSql =
      "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, '2570', ?, 'committed', ?, 1, 1)";
    const ncdsSql =
      "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2570', ?, ?, 'บ้านกลาง', ?, ?)";
    const carbSql = ncdsSql.replace('ncds_records', 'carb_records');
    await env.DB.batch([
      ...['sync_meta', 'ncds_records', 'carb_records', 'sync_runs', 'villages', 'units'].map(
        (table) => env.DB.prepare(`DELETE FROM ${table}`),
      ),
      env.DB.prepare(unitSql).bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', 'GA0090001'),
      env.DB.prepare(unitSql).bind('90002', 'รพ.สต.ตัวอย่างสอง', 'GA0090002'),
      env.DB.prepare(runSql).bind('s81-ncds', 'NCDS', HASH),
      env.DB.prepare(runSql).bind('s81-ncds-old', 'NCDS', HASH),
      env.DB.prepare(runSql).bind('s81-carb', 'CARB', HASH),
      env.DB.prepare(metaSql).bind('NCDS', 's81-ncds'),
      env.DB.prepare(metaSql).bind('CARB', 's81-carb'),
      env.DB.prepare(ncdsSql).bind(
        's81-ncds',
        0,
        '90001',
        ncds([DONE, `${DONE} (1,020 คน)`, DONE, DONE, PENDING, PENDING]),
      ),
      env.DB.prepare(ncdsSql).bind(
        's81-ncds',
        1,
        '90001',
        ncds([PENDING, `${DONE} (5 คน)`, DONE, PENDING, DONE, PENDING]),
      ),
      env.DB.prepare(ncdsSql).bind(
        's81-ncds',
        2,
        '90001',
        ncds([PENDING, PENDING, PENDING, PENDING, PENDING, PENDING]),
      ),
      env.DB.prepare(ncdsSql).bind(
        's81-ncds',
        3,
        '90002',
        ncds([PENDING, PENDING, PENDING, PENDING, PENDING, PENDING]),
      ),
      // Rows under the district office, or under no unit, belong to the unmapped row
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES ('90000', 'สสอ.ตัวอย่าง', 'บ้านกลาง', '', 'สำนักงานสาธารณสุขอำเภอ', 1)",
      ),
      env.DB.prepare(carbSql).bind('s81-carb', 3, '90000', carb(DONE, `${DONE} (4 คน)`)),
      env.DB.prepare(carbSql).bind('s81-carb', 4, '', carb(PENDING, `${DONE} (6 คน)`)),
      // A run that is no longer in use must not count
      env.DB.prepare(ncdsSql).bind(
        's81-ncds-old',
        0,
        '90001',
        ncds([DONE, `${DONE} (900 คน)`, DONE, DONE, DONE, DONE]),
      ),
      env.DB.prepare(carbSql).bind('s81-carb', 0, '90001', carb(DONE, `${DONE} (12 คน)`)),
      env.DB.prepare(carbSql).bind('s81-carb', 1, '90001', carb(DONE, PENDING)),
      env.DB.prepare(carbSql).bind('s81-carb', 2, '90001', carb(PENDING, PENDING)),
    ]);
    await captureDailyProgressSnapshot(env.DB, '2570', NOW_MS);
  });

  it('applies on a table that already holds rows and leaves their new columns empty', async () => {
    expect(await snapshotOf('2026-12-20', '90001')).toEqual(EMPTY_COUNTS);
  });

  it('keeps volunteers per item, volunteers not started and citizens reached', async () => {
    expect(await snapshotOf('2026-12-25', '90001')).toEqual({
      ncds_done_self_screen: 1,
      ncds_done_citizen_screen: 2,
      ncds_done_advice: 2,
      ncds_done_osk: 1,
      ncds_done_home_visit: 1,
      ncds_done_campaign: 0,
      ncds_not_started: 1,
      ncds_citizens_screened: 1025,
      carb_done_self: 2,
      carb_done_invite: 1,
      carb_not_started: 1,
      carb_citizens_invited: 12,
    });
  });

  it('stores 0 for work not done and nothing for a job the unit has no rows in', async () => {
    expect(await snapshotOf('2026-12-25', '90002')).toEqual({
      ...EMPTY_COUNTS,
      ncds_done_self_screen: 0,
      ncds_done_citizen_screen: 0,
      ncds_done_advice: 0,
      ncds_done_osk: 0,
      ncds_done_home_visit: 0,
      ncds_done_campaign: 0,
      ncds_not_started: 1,
      ncds_citizens_screened: 0,
    });
  });

  it('counts district-office rows and rows without a unit together as unmapped', async () => {
    expect(await snapshotOf('2026-12-25', '90000')).toBeNull();
    expect(await snapshotOf('2026-12-25', '')).toEqual({
      ...EMPTY_COUNTS,
      carb_done_self: 1,
      carb_done_invite: 2,
      carb_not_started: 0,
      carb_citizens_invited: 10,
    });
  });

  it('replaces the counts when the same day is captured again', async () => {
    await env.DB.prepare(
      "UPDATE carb_records SET record_json = ? WHERE sync_run_id = 's81-carb' AND row_index = 2",
    )
      .bind(carb(DONE, `${DONE} (3 คน)`))
      .run();
    await captureDailyProgressSnapshot(env.DB, '2570', NOW_MS);
    expect(await snapshotOf('2026-12-25', '90001')).toMatchObject({
      carb_done_self: 3,
      carb_done_invite: 2,
      carb_not_started: 0,
      carb_citizens_invited: 15,
    });
  });

  it('starts a job at the first day with its counts, when older days have none', async () => {
    const { jobs } = await queryWorkByPeriod(env.DB, '2570', [], { days: 30, nowMs: NOW_MS });
    expect(jobs.elderly).toMatchObject({ since: '2026-12-20', until: '2026-12-20', total: 3 });
    expect(jobs.ncds).toMatchObject({ since: '2026-12-25', until: '2026-12-25', days: [] });
    expect(jobs.carb).toMatchObject({ since: '2026-12-25', until: '2026-12-25', days: [] });
  });
});
