import { env } from 'cloudflare:workers';
import { healthResponseSchema } from '@shared/index';
import { describe, expect, it } from 'vitest';
import { app } from './app';
import type { WorkerBindings } from './types';

const EXPECTED_TABLES = [
  'audit_log',
  'carb_records',
  'elderly_ok_records',
  'elderly_wait_records',
  'moph_upstream_session',
  'ncds_records',
  'oauth_states',
  'personal_records',
  'personal_sync_meta',
  'personal_unit_snapshots',
  'sessions',
  'subdistricts',
  'sync_meta',
  'sync_runs',
  'unit_progress_snapshots',
  'units',
  'users',
  'villages',
  'volunteer_item_first_done',
];

describe('Worker scaffold & D1 migration smoke tests', () => {
  it('returns ok, env, database, and colo on GET /api/health without leaking secrets', async () => {
    const testEnv: WorkerBindings = {
      ...env,
      OAUTH_CLIENT_SECRET: 'synthetic-secret-must-not-appear',
      SYNC_RUNNER_TOKEN: 'synthetic-sync-token-must-not-appear',
    };

    const req = new Request('https://dashboard.example.test/api/health');
    Object.defineProperty(req, 'cf', { value: { colo: 'BKK' } });

    const response = await app.fetch(req, testEnv);
    expect(response.status).toBe(200);

    const rawText = await response.text();
    expect(rawText).not.toContain('synthetic-secret-must-not-appear');
    expect(rawText).not.toContain('synthetic-sync-token-must-not-appear');

    const body = healthResponseSchema.parse(JSON.parse(rawText));
    expect(body).toEqual({
      ok: true,
      env: 'local',
      database: 'connected',
      colo: 'BKK',
    });

    // Falls back to "local" when cf metadata is absent in local dev
    const localRes = await app.request('/api/health', {}, env);
    expect(localRes.status).toBe(200);
    expect(healthResponseSchema.parse(await localRes.json())).toEqual({
      ok: true,
      env: 'local',
      database: 'connected',
      colo: 'local',
    });

    // Returns 503 DATABASE_UNAVAILABLE when D1 throws
    const brokenEnv: WorkerBindings = {
      ...env,
      DB: {
        prepare: () => ({
          first: async () => {
            throw new Error('simulated D1 error');
          },
        }),
      } as unknown as D1Database,
    };
    const brokenRes = await app.request('/api/health', {}, brokenEnv);
    expect(brokenRes.status).toBe(503);
    expect(((await brokenRes.json()) as { error: { code: string } }).error.code).toBe(
      'DATABASE_UNAVAILABLE',
    );
  });

  it('returns JSON 404 envelope for /api and unknown /api/* routes', async () => {
    for (const path of ['/api', '/api/does-not-exist']) {
      const response = await app.request(path, {}, env);
      expect(response.status).toBe(404);

      const body = (await response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('NOT_FOUND');
    }
  });

  it('applies migrations and provisions all 19 D1 tables and composite indexes', async () => {
    const tablesResult = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations' ORDER BY name",
    ).all<{ name: string }>();

    expect(tablesResult.results.map((r) => r.name)).toEqual(EXPECTED_TABLES);

    const indexesResult = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
    ).all<{ name: string }>();
    const indexNames = new Set(indexesResult.results.map((r) => r.name));

    expect(indexNames.has('idx_sessions_user_email')).toBe(true);
    expect(indexNames.has('idx_sync_meta_active')).toBe(true);
    expect(indexNames.has('idx_units_hospcode9')).toBe(true);
    expect(indexNames.has('idx_villages_unit_active')).toBe(true);
    expect(indexNames.has('idx_villages_tambon_no')).toBe(true);
    expect(indexNames.has('idx_personal_active_hospcode')).toBe(true);
    expect(indexNames.has('idx_personal_cid_hmac')).toBe(true);
    // 0007_paid_read_indexes.sql adds Paid D1 composite read indexes on datasets & personal_records
    expect(indexNames.has('idx_ncds_run_unit_tambon')).toBe(true);
    expect(indexNames.has('idx_carb_run_unit_tambon')).toBe(true);
    expect(indexNames.has('idx_elderly_wait_run_unit_tambon')).toBe(true);
    expect(indexNames.has('idx_elderly_ok_run_unit_tambon')).toBe(true);
    expect(indexNames.has('idx_personal_active_detail_pending')).toBe(true);
    expect(indexNames.has('idx_personal_active_elderly_osk')).toBe(true);
    expect(indexNames.has('idx_unit_progress_snapshots_year_unit_date')).toBe(true);
    expect(indexNames.has('idx_personal_active_scan')).toBe(false);
  });

  it('uses composite read indexes on unit_code & tambon queries and preserves CASCADE deletes (0007_paid_read_indexes.sql)', async () => {
    const datasets = [
      ['NCDS', 'ncds_records', 'record_json', 'idx_ncds_run_unit_tambon'],
      ['CARB', 'carb_records', 'record_json', 'idx_carb_run_unit_tambon'],
      ['ELDERLY_WAIT', 'elderly_wait_records', 'record_json', 'idx_elderly_wait_run_unit_tambon'],
      ['ELDERLY_OK', 'elderly_ok_records', 'full_name', 'idx_elderly_ok_run_unit_tambon'],
    ] as const;

    for (const [moduleKey, table, column, unitIndex] of datasets) {
      const runId = `write-cost-${moduleKey}`;
      await env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES (?, '2570', ?, 'staged')",
      )
        .bind(runId, moduleKey)
        .run();

      const inserted = await env.DB.prepare(
        `INSERT INTO ${table} (budget_year, sync_run_id, row_index, tambon, unit_code, ${column})
         VALUES ('2570', ?1, 0, 'บ้านกลาง', '6415', '{}'), ('2570', ?1, 1, 'บ้านหนุน', '6411', '{}')`,
      )
        .bind(runId)
        .run();
      // 2 data rows + 2 composite read index entries = 4 writes (bounded <= 2 writes/row on Paid D1)
      expect(inserted.meta.rows_written, table).toBe(4);

      const unitPlan = await env.DB.prepare(
        `EXPLAIN QUERY PLAN SELECT unit_code, COUNT(*) FROM ${table} WHERE budget_year = '2570' AND sync_run_id = ? AND unit_code IN ('6415') GROUP BY unit_code`,
      )
        .bind(runId)
        .all<{ detail: string }>();
      expect(unitPlan.results[0]?.detail, `${table} unit-scoped plan`).toContain(unitIndex);

      // ON DELETE CASCADE must survive the table rebuild.
      await env.DB.prepare('DELETE FROM sync_runs WHERE run_id = ?').bind(runId).run();
      const left = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM ${table} WHERE sync_run_id = ?`,
      )
        .bind(runId)
        .first<{ cnt: number }>();
      expect(left?.cnt, `${table} cascade`).toBe(0);
    }
  });

  it('enforces RBAC role, SHA-256 token_hash, PDPA zero-storage, and fiscal year CHECK constraints', async () => {
    await expect(
      env.DB.prepare("INSERT INTO users (email, tambon, role) VALUES (?, '', ?)")
        .bind('bad-role@example.test', 'GUEST')
        .run(),
    ).rejects.toThrow();

    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('district-admin-check@example.test', '', 'ADMIN', 1)",
    ).run();

    await env.DB.prepare(
      "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('check@example.test', 'บ้านกลาง', 'STAFF', 1)",
    ).run();

    // Raw/non-64-hex session tokens must be rejected at DB layer
    await expect(
      env.DB.prepare('INSERT INTO sessions (token_hash, user_email, expires_at) VALUES (?, ?, ?)')
        .bind('raw-cookie-token-not-sha256', 'check@example.test', 2000000000)
        .run(),
    ).rejects.toThrow();

    // Out-of-range or non-numeric fiscal years must be rejected
    for (const invalidYear of ['2564', '2651', 'abcd']) {
      await expect(
        env.DB.prepare(
          "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES (?, ?, 'NCDS', 'staged')",
        )
          .bind(`bad-year-${invalidYear}`, invalidYear)
          .run(),
      ).rejects.toThrow();
    }

    // A full national ID must be rejected in elderly_wait_records (ADR-0027)
    await env.DB.prepare(
      "INSERT OR REPLACE INTO sync_runs (run_id, budget_year, module_key, status) VALUES ('pdpa-check-run', '2570', 'ELDERLY_WAIT', 'staged')",
    ).run();

    await expect(
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2570', 'pdpa-check-run', 0, 'บ้านกลาง', ?)",
      )
        .bind('{"เลขบัตรประชาชน":"1234567890123","ชื่อ-นามสกุล":"ทดสอบ หนึ่ง"}')
        .run(),
    ).rejects.toThrow();
  });

  it('enforces active_run_id ON DELETE RESTRICT, dataset row uniqueness, and instant user revocation', async () => {
    const tokenHash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    await env.DB.batch([
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES ('staff@example.test', 'บ้านกลาง', 'STAFF', 1)",
      ),
      env.DB.prepare(
        'INSERT OR REPLACE INTO sessions (token_hash, user_email, expires_at) VALUES (?, ?, 2000000000)',
      ).bind(tokenHash, 'staff@example.test'),
      env.DB.prepare(
        "INSERT OR REPLACE INTO sync_runs (run_id, budget_year, module_key, status, expected_rows, received_rows) VALUES ('smoke-run-2570-ok', '2570', 'ELDERLY_OK', 'committed', 2, 2)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count) VALUES ('2570', 'ELDERLY_OK', 'smoke-run-2570-ok', 'hash-2570', 2)",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2) VALUES ('2570', 'smoke-run-2570-ok', 0, 'บ้านกลาง', 'นาง', 'ทดสอบ หนึ่ง', '2498', 'ปกติ', 'อสม หนึ่ง', 'ปกติ', 'ปกติ')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2) VALUES ('2570', 'smoke-run-2570-ok', 1, 'บ้านกลาง', 'นาย', 'ทดสอบ สอง', '2492', 'เสี่ยง', 'อสม สอง', 'ปกติ', 'เสี่ยง')",
      ),
    ]);

    // Deleting an active sync_run referenced by sync_meta must fail (ON DELETE RESTRICT)
    await expect(
      env.DB.prepare("DELETE FROM sync_runs WHERE run_id = 'smoke-run-2570-ok'").run(),
    ).rejects.toThrow();

    // Duplicate (sync_run_id, tambon, row_index) must be rejected
    await expect(
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon) VALUES ('2570', 'smoke-run-2570-ok', 0, 'บ้านกลาง')",
      ).run(),
    ).rejects.toThrow();

    // Active session resolves cleanly, then immediately revokes when users.active = 0
    const activeSession = await env.DB.prepare(
      'SELECT u.email, u.role, u.tambon FROM sessions s INNER JOIN users u ON u.email = s.user_email AND u.active = 1 WHERE s.token_hash = ?',
    )
      .bind(tokenHash)
      .first<{ email: string; role: string; tambon: string }>();

    expect(activeSession).toEqual({
      email: 'staff@example.test',
      role: 'STAFF',
      tambon: 'บ้านกลาง',
    });

    await env.DB.prepare("UPDATE users SET active = 0 WHERE email = 'staff@example.test'").run();

    const revokedSession = await env.DB.prepare(
      'SELECT u.email FROM sessions s INNER JOIN users u ON u.email = s.user_email AND u.active = 1 WHERE s.token_hash = ?',
    )
      .bind(tokenHash)
      .first<{ email: string }>();

    expect(revokedSession).toBeNull();

    // Multi-year pure-SQL aggregation across normalized elderly_ok_records
    const agg = await env.DB.prepare(
      "SELECT COUNT(*) AS total, SUM(CASE WHEN summary_result = 'ปกติ' THEN 1 ELSE 0 END) AS normal_count, SUM(CASE WHEN summary_result = 'เสี่ยง' THEN 1 ELSE 0 END) AS risk_count, SUM(CASE WHEN dim2 = 'เสี่ยง' THEN 1 ELSE 0 END) AS dim2_risk FROM elderly_ok_records WHERE budget_year = ? AND sync_run_id = ? AND tambon = ?",
    )
      .bind('2570', 'smoke-run-2570-ok', 'บ้านกลาง')
      .first<{ total: number; normal_count: number; risk_count: number; dim2_risk: number }>();

    expect(agg).toEqual({
      total: 2,
      normal_count: 1,
      risk_count: 1,
      dim2_risk: 1,
    });
  });
});
