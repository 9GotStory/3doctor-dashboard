import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const RUNNER_TOKEN = 'synthetic-runner-token-first-done';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };
const DONE = 'ดำเนินการสำเร็จ';
const PENDING = 'รอดำเนินการ';

type Job = 'NCDS' | 'CARB';
type Row = Record<string, string>;

/** `done` holds the positions of the items done, in the order of the source. */
function volunteer(job: Job, name: string, done: readonly number[], extra: Row = {}): Row {
  const columns =
    job === 'CARB'
      ? ['สถานะนับคาร์บตนเอง', 'สถานะนับคาร์บประชาชน']
      : [
          'สถานะการคัดกรองตนเอง',
          'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป',
          'สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ',
          'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)',
          'สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่',
          'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน',
        ];
  return {
    คำนำหน้า: 'นาง',
    'ชื่อ-นามสกุล': name,
    ตำบล: 'บ้านกลาง',
    สังกัดหน่วยบริการ: 'รพ.สต.บ้านวังดิน',
    ...Object.fromEntries(columns.map((c, i) => [c, done.includes(i) ? DONE : PENDING])),
    ...extra,
  };
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** One sync as the runner does it: a file that has not changed ends at `touch`. */
async function sync(at: string, moduleKey: Job, rows: readonly Row[], budgetYear = '2570') {
  const app = createApp({ now: () => Date.parse(at) });
  const post = (step: string, body: unknown) =>
    app.request(
      `https://first-done.example.test/api/sync/${step}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${RUNNER_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      testEnv,
    );
  const contentHash = await sha256Hex(JSON.stringify(rows));

  const touched = await post('touch', { moduleKey, budgetYear, contentHash });
  expect(touched.status).toBe(200);
  if (((await touched.json()) as { skipped: boolean }).skipped) return 'unchanged';

  const staged = await post('stage', {
    moduleKey,
    budgetYear,
    contentHash,
    expectedRows: rows.length,
  });
  if (staged.status === 409) return 'refused';
  expect(staged.status).toBe(201);
  const { runId } = (await staged.json()) as { runId: string };
  if (rows.length > 0) {
    const chunk = await post('chunk', {
      runId,
      moduleKey,
      rows: rows.map((record, rowIndex) => ({ rowIndex, tambon: record['ตำบล'], record })),
    });
    expect(chunk.status).toBe(200);
  }
  expect((await post('commit', { runId })).status).toBe(200);
  return 'committed';
}

/** `unit|name|item|day|start` of every entry. No endpoint returns the record, so the test reads it. */
async function readRecord(moduleKey: Job, budgetYear = '2570') {
  const { results } = await env.DB.prepare(
    `SELECT unit_code || tambon || '|' || name || '|' || item || '|' || first_seen_on
              || iif(done_at_start = 1, '|start', '') AS entry
     FROM volunteer_item_first_done
     WHERE budget_year = ? AND module_key = ? ORDER BY unit_code, tambon, name_key, item`,
  )
    .bind(budgetYear, moduleKey)
    .all<{ entry: string }>();
  return results.map(({ entry }) => entry);
}

describe('the first day each item of an อสม. was seen done (#200, ADR-0028)', () => {
  beforeEach(async () => {
    await env.DB.batch([
      ...[
        'volunteer_item_first_done',
        'unit_progress_snapshots',
        'sync_meta',
        'ncds_records',
        'carb_records',
        'sync_runs',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6415', 'รพ.สต.บ้านวังดิน', 'บ้านกลาง', 'GA0006415', 1)",
      ),
    ]);
  });

  it('marks what the first sync finds done, and dates what is done later', async () => {
    await sync('2026-12-29T08:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [0, 2])]);
    // 01:00 in Thailand is still the day before in UTC
    await sync('2026-12-31T01:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [0, 2, 5])]);

    expect(await readRecord('NCDS')).toEqual([
      '6415|นางสมมติ หนึ่ง|0|2026-12-29|start',
      '6415|นางสมมติ หนึ่ง|2|2026-12-29|start',
      '6415|นางสมมติ หนึ่ง|5|2026-12-31',
    ]);
  });

  it('begins with an unchanged file, as on the first sync after the release', async () => {
    const rows = [volunteer('CARB', 'สมมติ หนึ่ง', [0])];
    await sync('2026-12-28T08:00:00+07:00', 'CARB', rows);
    // The file came in before the release: no record of it
    await env.DB.batch([
      env.DB.prepare('DELETE FROM volunteer_item_first_done'),
      env.DB.prepare('UPDATE sync_meta SET items_recorded_since = NULL'),
    ]);

    expect(await sync('2026-12-29T08:00:00+07:00', 'CARB', rows)).toBe('unchanged');
    const atStart = ['6415|นางสมมติ หนึ่ง|0|2026-12-29|start'];
    expect(await readRecord('CARB')).toEqual(atStart);

    expect(await sync('2026-12-30T08:00:00+07:00', 'CARB', rows)).toBe('unchanged');
    expect(await readRecord('CARB')).toEqual(atStart);
  });

  it('dates the first work of a year that began with nothing done', async () => {
    await sync('2027-10-01T08:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [])], '2571');
    expect(await readRecord('NCDS', '2571')).toEqual([]);

    await sync('2027-10-02T08:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [0])], '2571');
    expect(await readRecord('NCDS', '2571')).toEqual(['6415|นางสมมติ หนึ่ง|0|2027-10-02']);
  });

  it('does not begin with a file without rows', async () => {
    expect(await sync('2026-12-29T08:00:00+07:00', 'CARB', [])).toBe('committed');
    await sync('2026-12-30T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [0])]);
    expect(await readRecord('CARB')).toEqual(['6415|นางสมมติ หนึ่ง|0|2026-12-30|start']);
  });

  it('begins on its own for each job and each fiscal year', async () => {
    await sync('2026-12-29T08:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [0])]);
    await sync('2026-12-30T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [1])]);
    await sync('2026-12-31T08:00:00+07:00', 'NCDS', [volunteer('NCDS', 'สมมติ หนึ่ง', [1])], '2569');

    expect(await readRecord('NCDS')).toEqual(['6415|นางสมมติ หนึ่ง|0|2026-12-29|start']);
    expect(await readRecord('CARB')).toEqual(['6415|นางสมมติ หนึ่ง|1|2026-12-30|start']);
    expect(await readRecord('NCDS', '2569')).toEqual(['6415|นางสมมติ หนึ่ง|1|2026-12-31|start']);
  });

  it('keeps the first day when a status goes back or a row leaves the file', async () => {
    const other = volunteer('CARB', 'สมมติ สอง', []);
    await sync('2026-12-29T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [0]), other]);
    await sync('2026-12-30T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [0, 1]), other]);
    const record = ['6415|นางสมมติ หนึ่ง|0|2026-12-29|start', '6415|นางสมมติ หนึ่ง|1|2026-12-30'];

    await sync('2026-12-31T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', []), other]);
    expect(await readRecord('CARB')).toEqual(record);
    await sync('2027-01-01T08:00:00+07:00', 'CARB', [other]);
    expect(await readRecord('CARB')).toEqual(record);
    await sync('2027-01-02T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [0, 1]), other]);
    expect(await readRecord('CARB')).toEqual(record);
  });

  it('gives two อสม. of one name in a unit one entry, whatever the prefix and the spaces', async () => {
    await sync('2026-12-29T08:00:00+07:00', 'CARB', [
      volunteer('CARB', 'สมมติ หนึ่ง', [0]),
      volunteer('CARB', 'สมมติ  หนึ่ง', [0, 1], { คำนำหน้า: 'นางสาว' }),
    ]);

    const { results } = await env.DB.prepare(
      'SELECT name_key, item FROM volunteer_item_first_done ORDER BY item',
    ).all();
    expect(results).toEqual([
      { name_key: 'สมมติหนึ่ง', item: 0 },
      { name_key: 'สมมติหนึ่ง', item: 1 },
    ]);
  });

  it('keeps the tambon of a row without a service unit, and skips a row without a name', async () => {
    const withoutUnit = (tambon: string) =>
      volunteer('CARB', 'สมมติ หนึ่ง', [0], { ตำบล: tambon, สังกัดหน่วยบริการ: 'ไม่มีหน่วยนี้' });
    await sync('2026-12-29T08:00:00+07:00', 'CARB', [
      withoutUnit('เตาปูน'),
      withoutUnit('หัวเมือง'),
      volunteer('CARB', '', [0]),
    ]);

    const { results } = await env.DB.prepare(
      'SELECT unit_code, tambon FROM volunteer_item_first_done ORDER BY tambon',
    ).all();
    expect(results).toEqual([
      { unit_code: '', tambon: 'หัวเมือง' },
      { unit_code: '', tambon: 'เตาปูน' },
    ]);
  });

  it('records nothing from a refused file', async () => {
    const rows = (count: number, done: readonly number[]) =>
      Array.from({ length: count }, (_, i) => volunteer('CARB', `สมมติ คนที่${i}`, done));
    await sync('2026-12-29T08:00:00+07:00', 'CARB', rows(100, []));

    expect(await sync('2026-12-30T08:00:00+07:00', 'CARB', rows(40, [0, 1]))).toBe('refused');
    expect(await readRecord('CARB')).toEqual([]);
  });

  it('never fails the sync when the write fails, logs no name, and begins at the next sync', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await env.DB.prepare(
      `CREATE TRIGGER refuse_first_done BEFORE INSERT ON volunteer_item_first_done
       BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`,
    ).run();
    try {
      const rows = [volunteer('CARB', 'สมมติ หนึ่ง', [0])];
      expect(await sync('2026-12-29T08:00:00+07:00', 'CARB', rows)).toBe('committed');
      expect(await sync('2026-12-29T09:00:00+07:00', 'CARB', rows)).toBe('unchanged');

      expect(log).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(log.mock.calls)).toContain('synthetic failure');
      expect(JSON.stringify(log.mock.calls)).not.toContain('สมมติ');
    } finally {
      await env.DB.prepare('DROP TRIGGER refuse_first_done').run();
      log.mockRestore();
    }

    await sync('2026-12-30T08:00:00+07:00', 'CARB', [volunteer('CARB', 'สมมติ หนึ่ง', [0, 1])]);
    expect(await readRecord('CARB')).toEqual([
      '6415|นางสมมติ หนึ่ง|0|2026-12-30|start',
      '6415|นางสมมติ หนึ่ง|1|2026-12-30|start',
    ]);
  });
});
