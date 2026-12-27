import { env } from 'cloudflare:workers';
import { MODULE_KEYS, type DatasetModuleKey } from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://source-file-head.example.test';
const RUNNER_TOKEN = 'synthetic-runner-token-source-file-head';
const NOW_MS = Date.parse('2026-12-27T12:01:00+07:00');
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };

/** As the parser returns a file with a blank header, a repeated one and a row without a number. */
const TITLE_LINES = ['รายงานตัวอย่าง', 'อำเภอสอง ปีงบประมาณ 2570'];
const HEADERS = ['ลำดับ', 'ตำบล', 'คอลัมน์ที่ 3', 'หมายเหตุ', 'หมายเหตุ (2)'];
const RECORDS = [
  {
    ลำดับ: 1,
    ตำบล: 'บ้านกลาง',
    'คอลัมน์ที่ 3': 'ไม่มีหัว',
    หมายเหตุ: 'ก',
    'หมายเหตุ (2)': 'ข',
  },
  { ลำดับ: '', ตำบล: 'บ้านกลาง', 'คอลัมน์ที่ 3': '', หมายเหตุ: 'ค', 'หมายเหตุ (2)': 'ง' },
];

const SCREENED_COLUMNS = {
  prefix: '',
  full_name: '',
  birth_year_be: '',
  summary_result: '',
  screener: '',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, ''])),
};

const rowsOf = (moduleKey: DatasetModuleKey) =>
  RECORDS.map((record, rowIndex) => ({
    rowIndex,
    tambon: record.ตำบล,
    ...(moduleKey === 'ELDERLY_OK' ? SCREENED_COLUMNS : {}),
    record,
  }));

describe('the title lines and the headers of a source file (#183, ADR-0027)', () => {
  const app = createApp({ now: () => NOW_MS });

  const post = async (path: string, body: unknown, status: number) => {
    const res = await app.request(
      `${ORIGIN}/api/sync/${path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RUNNER_TOKEN}` },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    expect(res.status).toBe(status);
    return (await res.json()) as { runId: string };
  };

  const storedHead = (runId: string) =>
    env.DB.prepare('SELECT status, title_lines_json, headers_json FROM sync_runs WHERE run_id = ?')
      .bind(runId)
      .first<{ status: string; title_lines_json: string | null; headers_json: string | null }>();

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

  it.each(MODULE_KEYS)(
    'are stored with the run of %s, and every row with it',
    async (moduleKey) => {
      const { runId } = await post(
        'stage',
        {
          moduleKey,
          budgetYear: '2570',
          contentHash: 'a'.repeat(64),
          expectedRows: RECORDS.length,
          titleLines: TITLE_LINES,
          headers: HEADERS,
        },
        201,
      );
      await post('chunk', { runId, moduleKey, rows: rowsOf(moduleKey) }, 200);
      await post('commit', { runId }, 200);

      const head = await storedHead(runId);
      expect(head?.status).toBe('committed');
      expect(JSON.parse(head?.title_lines_json ?? '')).toEqual(TITLE_LINES);
      expect(JSON.parse(head?.headers_json ?? '')).toEqual(HEADERS);
      const { results } = await env.DB.prepare(
        `SELECT record_json FROM ${moduleKey.toLowerCase()}_records WHERE sync_run_id = ? ORDER BY row_index`,
      )
        .bind(runId)
        .all<{ record_json: string }>();
      expect(results.map((row) => JSON.parse(row.record_json) as unknown)).toEqual(RECORDS);
    },
  );

  it('are unknown for a run of a sync host that is not updated yet', async () => {
    const { runId } = await post(
      'stage',
      { moduleKey: 'NCDS', budgetYear: '2570', contentHash: 'a'.repeat(64), expectedRows: 1 },
      201,
    );
    expect(await storedHead(runId)).toEqual({
      status: 'staged',
      title_lines_json: null,
      headers_json: null,
    });
  });
});
