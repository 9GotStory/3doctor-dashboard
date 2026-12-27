import { env } from 'cloudflare:workers';
import { type DatasetModuleKey, syncStatusResponseSchema } from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://source-masked-id.example.test';
const RUNNER_TOKEN = 'synthetic-runner-token-source-masked-id';
const NOW_MS = Date.parse('2026-12-28T08:00:00+07:00');
const YEAR = '2570';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };

const FULL_ID = '1111111111111';
const MASKED_ID = '11111111XXXXX';
const ELDERLY = ['ELDERLY_WAIT', 'ELDERLY_OK'] as const;
const ALL: DatasetModuleKey[] = ['NCDS', 'CARB', ...ELDERLY];

const SCREENED_COLUMNS = {
  prefix: 'นาง',
  full_name: 'ตัวอย่าง หนึ่ง',
  birth_year_be: '2492',
  summary_result: 'ปกติ',
  screener: 'ทดสอบ หนึ่ง',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, 'ปกติ'])),
};

const rowOf = (moduleKey: DatasetModuleKey, record: Record<string, unknown>) => ({
  rowIndex: 0,
  tambon: 'บ้านกลาง',
  ...(moduleKey === 'ELDERLY_OK' ? SCREENED_COLUMNS : {}),
  record: { ตำบล: 'บ้านกลาง', ...record },
});

describe('the national ID of the elderly lists (#184, ADR-0027)', () => {
  const app = createApp({ now: () => NOW_MS });

  const request = (path: string, body?: unknown) =>
    app.request(
      `${ORIGIN}/api/sync/${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RUNNER_TOKEN}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      testEnv,
    );

  const stage = async (moduleKey: DatasetModuleKey, head: Record<string, unknown> = {}) => {
    const res = await request('stage', {
      moduleKey,
      budgetYear: YEAR,
      contentHash: 'a'.repeat(64),
      expectedRows: 1,
      ...head,
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { runId: string }).runId;
  };

  const sync = async (moduleKey: DatasetModuleKey, head: Record<string, unknown> = {}) => {
    const runId = await stage(moduleKey, head);
    const rows = [rowOf(moduleKey, { เลขบัตรประชาชน: MASKED_ID })];
    expect((await request('chunk', { runId, moduleKey, rows })).status).toBe(200);
    expect((await request('commit', { runId })).status).toBe(200);
    return runId;
  };

  const lastAudit = async () => {
    const row = await env.DB.prepare(
      "SELECT details FROM audit_log WHERE action = 'RUN_FETCH' ORDER BY id DESC LIMIT 1",
    ).first<{ details: string }>();
    return row?.details;
  };

  beforeEach(async () => {
    await env.DB.batch(
      [
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
    );
  });

  it.each(ELDERLY)('is stored in %s as the source masks it', async (moduleKey) => {
    const runId = await sync(moduleKey);
    const row = await env.DB.prepare(
      `SELECT record_json FROM ${moduleKey.toLowerCase()}_records WHERE sync_run_id = ?`,
    )
      .bind(runId)
      .first<{ record_json: string }>();
    expect(JSON.parse(row?.record_json ?? '')).toEqual({
      ตำบล: 'บ้านกลาง',
      เลขบัตรประชาชน: MASKED_ID,
    });
  });

  describe.each(ALL)('a chunk of %s', (moduleKey) => {
    it.each([
      ['the column of the national ID', { เลขบัตรประชาชน: FULL_ID }],
      ['another column', { หมายเหตุ: `เลข ${FULL_ID} ซ้ำ` }],
      ['a cell that is a number', { หมายเหตุ: Number(FULL_ID) }],
      ['a cell with dashes', { หมายเหตุ: '1-2345-67890-12-3' }],
      ['a header', { [FULL_ID]: 'ก' }],
    ])('is refused with a full number in %s', async (_place, record) => {
      const runId = await stage(moduleKey);
      const rows = [rowOf(moduleKey, record)];
      const res = await request('chunk', { runId, moduleKey, rows });
      expect(res.status).toBe(400);
      const body = await res.text();
      expect(body).toContain('FORBIDDEN_PII_FIELD');
      expect(body).not.toContain(FULL_ID);
      const stored = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM ${moduleKey.toLowerCase()}_records`,
      ).first<{ n: number }>();
      expect(stored?.n).toBe(0);
    });
  });

  it('is refused in a column that figures are computed from', async () => {
    const runId = await stage('ELDERLY_OK');
    const rows = [{ ...rowOf('ELDERLY_OK', {}), full_name: FULL_ID }];
    const res = await request('chunk', { runId, moduleKey: 'ELDERLY_OK', rows });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: 'FORBIDDEN_PII_FIELD' } });
  });

  it.each([
    ['a title line', { titleLines: [`ผู้ส่งออก ${FULL_ID}`] }],
    ['a header', { headers: ['ลำดับ', FULL_ID] }],
  ])('refuses to stage a file with a full number in %s', async (_place, head) => {
    const res = await request('stage', {
      moduleKey: 'ELDERLY_WAIT',
      budgetYear: YEAR,
      contentHash: 'a'.repeat(64),
      expectedRows: 1,
      ...head,
    });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain(FULL_ID);
  });

  describe.each([
    ['elderly_wait_records', ['record_json', 'tambon']],
    [
      'elderly_ok_records',
      ['record_json', 'tambon', 'full_name', 'birth_year_be', 'screener', 'dim9'],
    ],
  ])('the database table %s', (table, columns) => {
    const insert = (values: Record<string, string>) => {
      const row = { record_json: '{}', ...values };
      const names = Object.keys(row);
      return env.DB.prepare(
        `INSERT INTO ${table} (budget_year, sync_run_id, row_index, ${names.join(', ')})
         SELECT '${YEAR}', run_id, 0, ${names.map(() => '?').join(', ')} FROM sync_runs`,
      )
        .bind(...Object.values(row))
        .run();
    };

    beforeEach(() => stage(table === 'elderly_ok_records' ? 'ELDERLY_OK' : 'ELDERLY_WAIT'));

    it.each(columns)('refuses 13 digits in a row in %s', async (column) => {
      for (const digits of [FULL_ID, '9876543210987', `ก${FULL_ID}2`]) {
        await expect(insert({ [column]: digits })).rejects.toThrow(/CHECK/);
      }
      expect((await insert({ [column]: '987654321098' })).meta.changes).toBe(1);
    });

    it('takes the masked form under the header of the national ID', async () => {
      const record_json = JSON.stringify({ เลขบัตรประชาชน: MASKED_ID });
      expect((await insert({ record_json })).meta.changes).toBe(1);
    });
  });

  it('reports how many full numbers were cut, on the status and in the audit log', async () => {
    const statusOf = async () =>
      syncStatusResponseSchema.parse(await (await request(`status?budgetYear=${YEAR}`)).json());

    await sync('ELDERLY_WAIT', { cutIdCount: 12 });
    await sync('ELDERLY_OK');
    expect(await lastAudit()).not.toContain('cutIds');
    const status = await statusOf();
    expect(status.ELDERLY_WAIT?.cutIdCount).toBe(12);
    expect(status.ELDERLY_OK?.cutIdCount).toBe(0);

    // A file that is unchanged the next day still holds them
    await request('touch', {
      moduleKey: 'ELDERLY_WAIT',
      budgetYear: YEAR,
      contentHash: 'a'.repeat(64),
    });
    expect((await statusOf()).ELDERLY_WAIT?.cutIdCount).toBe(12);

    await sync('ELDERLY_WAIT', { cutIdCount: 3 });
    expect(await lastAudit()).toBe('ELDERLY_WAIT [2570] rows=1 cutIds=3 source=runner colo=local');
    await sync('ELDERLY_WAIT');
    expect((await statusOf()).ELDERLY_WAIT?.cutIdCount).toBe(0);
  });

  it('keeps every row, column and index when the migration rebuilds the two tables', async () => {
    const migration = env.TEST_MIGRATIONS?.find((m) => m.name.startsWith('0013'));
    if (!migration) throw new Error('Migration 0013 is missing');
    const rebuild = migration.queries.filter((sql) => /elderly_(?:wait|ok)_records/.test(sql));

    for (const year of ['2568', '2569', '2570']) {
      for (const moduleKey of ELDERLY) {
        const columns = moduleKey === 'ELDERLY_OK' ? Object.entries(SCREENED_COLUMNS) : [];
        const names = columns.map(([name]) => `, ${name}`).join('');
        await env.DB.prepare(
          "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES (?, ?, ?, 'committed')",
        )
          .bind(`${moduleKey}-${year}`, year, moduleKey)
          .run();
        for (let i = 0; i < Number(year) - 2566; i++) {
          await env.DB.prepare(
            `INSERT INTO ${moduleKey.toLowerCase()}_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json${names})
             VALUES (?, ?, ?, 'บ้านกลาง', '90001', ?${', ?'.repeat(columns.length)})`,
          )
            .bind(
              year,
              `${moduleKey}-${year}`,
              i,
              JSON.stringify({ ลำดับ: i }),
              ...columns.map(([name, value]) => `${value} ${name}`),
            )
            .run();
        }
      }
    }
    // A row from before 0011 has no source row
    await env.DB.prepare(
      "UPDATE elderly_ok_records SET record_json = NULL WHERE budget_year = '2568'",
    ).run();

    const readAll = async () => {
      const read = async (sql: string) => (await env.DB.prepare(sql).all()).results;
      return {
        wait: await read('SELECT * FROM elderly_wait_records ORDER BY sync_run_id, row_index'),
        ok: await read('SELECT * FROM elderly_ok_records ORDER BY sync_run_id, row_index'),
        indexes: await read(
          "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name LIKE 'elderly_%' ORDER BY name",
        ),
      };
    };
    const before = await readAll();
    await env.DB.batch(rebuild.map((sql) => env.DB.prepare(sql)));
    const after = await readAll();

    expect(after).toEqual(before);
    expect(after.wait).toHaveLength(2 + 3 + 4);
    expect(after.ok).toHaveLength(2 + 3 + 4);
    expect(after.indexes.map((index) => index.name)).toEqual([
      'idx_elderly_ok_run_unit_tambon',
      'idx_elderly_wait_run_unit_tambon',
    ]);
  });
});
