import { env } from 'cloudflare:workers';
import { apiErrorEnvelopeSchema } from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://shrunken-file.example.test';
const RUNNER_TOKEN = 'synthetic-runner-token-shrunken-file';
const NOW_MS = Date.parse('2026-12-22T12:01:00+07:00');
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };

/** `rows` rows in use for one dataset, without the rows themselves: the guard reads the count. */
async function putInUse(moduleKey: string, rows: number, budgetYear = '2570') {
  const runId = `in-use-${budgetYear}-${moduleKey}`;
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, ?, 'committed', ?, ?, ?)",
    ).bind(runId, budgetYear, moduleKey, 'a'.repeat(64), rows, rows),
    env.DB.prepare(
      "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES (?, ?, ?, ?, ?, '21/12/2569 18:06', '✅ สำเร็จ')",
    ).bind(budgetYear, moduleKey, runId, 'a'.repeat(64), rows),
  ]);
}

function stage(expectedRows: number, extra: Record<string, unknown> = {}) {
  return createApp({ now: () => NOW_MS }).request(
    `${ORIGIN}/api/sync/stage`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${RUNNER_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moduleKey: 'ELDERLY_WAIT',
        budgetYear: '2570',
        contentHash: 'b'.repeat(64),
        expectedRows,
        ...extra,
      }),
    },
    testEnv,
  );
}

const countRows = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())?.n;

describe('a source file that lost most of its rows (#165)', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM audit_log'),
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare('DELETE FROM unit_progress_snapshots'),
    ]);
  });

  it('is refused, and the data in use stays in use', async () => {
    await putInUse('ELDERLY_WAIT', 5000);

    const res = await stage(201);

    expect(res.status).toBe(409);
    const { error } = apiErrorEnvelopeSchema.parse(await res.json());
    expect(error.code).toBe('ROWS_DROPPED');
    expect(error.message).toContain('201');
    expect(error.message).toContain('5,000');
    expect(await countRows("SELECT COUNT(*) AS n FROM sync_runs WHERE status = 'staged'")).toBe(0);
    expect(await countRows('SELECT COUNT(*) AS n FROM unit_progress_snapshots')).toBe(0);
    const meta = await env.DB.prepare(
      "SELECT active_run_id, row_count, updated_at, last_run, last_status FROM sync_meta WHERE module_key = 'ELDERLY_WAIT'",
    ).first();
    expect(meta).toEqual({
      active_run_id: 'in-use-2570-ELDERLY_WAIT',
      row_count: 5000,
      updated_at: '21/12/2569 18:06',
      last_run: '22/12/2569 12:01:00',
      last_status:
        '⚠️ ไม่บันทึกไฟล์ใหม่ เพราะมีเพียง 201 แถว จากเดิม 5,000 แถว (ใช้ข้อมูลเก่า ณ 21/12/2569 18:06)',
    });
    const audit = await env.DB.prepare('SELECT action, details FROM audit_log').all();
    expect(audit.results).toEqual([
      {
        action: 'SYNC_REFUSED',
        details: 'ELDERLY_WAIT [2570] rows=201 inUse=5000 source=runner colo=local',
      },
    ]);
  });

  it.each([
    ['half of the rows', 5000, 2500],
    ['more rows', 5000, 5200],
    ['few rows in use', 99, 1],
  ])('is not suspected with %s', async (_label, inUse, expectedRows) => {
    await putInUse('ELDERLY_WAIT', inUse);
    expect((await stage(expectedRows)).status).toBe(201);
    expect(await countRows('SELECT COUNT(*) AS n FROM audit_log')).toBe(0);
  });

  it('is compared only with the same fiscal year and dataset', async () => {
    await putInUse('ELDERLY_WAIT', 5000, '2569');
    await putInUse('ELDERLY_OK', 7000);
    expect((await stage(201)).status).toBe(201);
  });

  it('is accepted once an operator has checked the source', async () => {
    await putInUse('ELDERLY_WAIT', 5000);
    expect((await stage(201, { acceptFewerRows: true })).status).toBe(201);
  });
});
