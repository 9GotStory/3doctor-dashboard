import { env } from 'cloudflare:workers';
import { apiErrorEnvelopeSchema, dashboardTrendsResponseSchema } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { captureDailyProgressSnapshot, formatBangkokDate } from '../repositories/dashboard';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const HTTPS_ORIGIN = 'https://dashboard.example.test';
const FIXED_NOW_MS = Date.parse('2026-10-15T18:00:00Z'); // 2026-10-16 01:00 ICT (Bangkok date: 2026-10-16!)
const SYNTH_HASH = 'e'.repeat(64);
const RUNNER_TOKEN = 'synthetic-runner-token-phase4b-trends';

function cookieHeader(rawToken: string): Record<string, string> {
  return { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${rawToken}` };
}

describe('Phase 4B Daily Progress Snapshots & Trends API (#34, ADR-0012)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
  };

  let superAdminCookie = '';
  let staffCookie = '';

  beforeAll(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM unit_progress_snapshots'),
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM ncds_records'),
      env.DB.prepare('DELETE FROM carb_records'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM elderly_ok_records'),
      env.DB.prepare('DELETE FROM sync_runs'),
      env.DB.prepare('DELETE FROM villages'),
      env.DB.prepare('DELETE FROM units'),

      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6415', 'รพ.สต.บ้านวังดิน', 'บ้านกลาง', 'GA0006415', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, active) VALUES ('6411', 'รพ.สต.บ้านหนุน', 'บ้านหนุน', 'GA0006411', 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540601001', '54060101', '540601', 'บ้านหนุน', 1, 'บ้านหนุน', '6411', 1, 1)",
      ),

      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p4b-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p4b-staff@example.test', 'บ้านกลาง', '6415', 'STAFF', 1)",
      ),

      // Seed historical snapshots across 3 dates (>90d ago, 45 days ago, 5 days ago) + unmapped row
      env.DB.prepare(
        `INSERT INTO unit_progress_snapshots (
           budget_year, snapshot_date, unit_code,
           ncds_total, ncds_avg_percent, carb_total, carb_avg_percent,
           elderly_screened, elderly_normal, elderly_risk, elderly_wait,
           elderly_coverage_percent, elderly_risk_percent
         ) VALUES
         ('2570', '2026-01-15', '6415', 10, 25, 10, 30, 10, 8, 2, 90, 10, 20),
         ('2570', '2026-09-01', '6415', 10, 40, 10, 50, 20, 16, 4, 80, 20, 20),
         ('2570', '2026-09-01', '6411', 30, 80, 30, 90, 60, 54, 6, 40, 60, 10),
         ('2570', '2026-10-10', '6415', 10, 60, 10, 70, 50, 40, 10, 50, 50, 20),
         ('2570', '2026-10-10', '6411', 30, 100, 30, 100, 80, 70, 10, 20, 80, 12.5),
         ('2570', '2026-10-10', '', 0, 0, 0, 0, 10, 8, 2, 0, 100, 20)`,
      ),
    ]);

    superAdminCookie = (await createSession(env.DB, 'p4b-super@example.test', FIXED_NOW_MS))
      .rawToken;
    staffCookie = (await createSession(env.DB, 'p4b-staff@example.test', FIXED_NOW_MS)).rawToken;
  });

  it('captures Asia/Bangkok daily snapshots automatically on POST /api/sync/commit idempotently', async () => {
    expect(formatBangkokDate(FIXED_NOW_MS)).toBe('2026-10-16');

    const app = createApp({ now: () => FIXED_NOW_MS });

    // Stage -> Chunk -> Commit a CARB sync run for 2570 via runner Bearer token
    const stageRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/stage`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RUNNER_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          moduleKey: 'CARB',
          budgetYear: '2570',
          contentHash: SYNTH_HASH,
          expectedRows: 1,
        }),
      },
      testEnv,
    );
    expect(stageRes.status).toBe(201);
    const { runId } = (await stageRes.json()) as { runId: string };

    const chunkRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/chunk`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RUNNER_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          runId,
          moduleKey: 'CARB',
          rows: [
            {
              rowIndex: 0,
              tambon: 'บ้านกลาง',
              record: {
                'ชื่อ-นามสกุล': 'อสม ทดสอบ',
                ตำบล: 'บ้านกลาง',
                สังกัดหน่วยบริการ: 'รพ.สต.บ้านวังดิน',
                สถานะนับคาร์บตนเอง: 'ดำเนินการสำเร็จ',
                สถานะนับคาร์บประชาชน: 'ดำเนินการสำเร็จ',
              },
            },
          ],
        }),
      },
      testEnv,
    );
    expect(chunkRes.status).toBe(200);

    const commitRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/commit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RUNNER_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ runId }),
      },
      testEnv,
    );
    expect(commitRes.status).toBe(200);

    // Snapshot for Bangkok date 2026-10-16 was captured automatically
    const snap = await env.DB.prepare(
      "SELECT unit_code, carb_total, carb_avg_percent FROM unit_progress_snapshots WHERE budget_year = '2570' AND snapshot_date = '2026-10-16' AND unit_code = '6415'",
    ).first<{ unit_code: string; carb_total: number; carb_avg_percent: number }>();
    expect(snap).toEqual({ unit_code: '6415', carb_total: 1, carb_avg_percent: 100 });

    // Inject a stale same-day unmapped row ('') and verify re-capture prunes it atomically
    await env.DB.prepare(
      `INSERT INTO unit_progress_snapshots (
         budget_year, snapshot_date, unit_code, elderly_screened
       ) VALUES ('2570', '2026-10-16', '', 99)`,
    ).run();
    await captureDailyProgressSnapshot(env.DB, '2570', FIXED_NOW_MS);
    const staleUnmapped = await env.DB.prepare(
      "SELECT unit_code FROM unit_progress_snapshots WHERE budget_year = '2570' AND snapshot_date = '2026-10-16' AND unit_code = ''",
    ).first();
    expect(staleUnmapped).toBeNull();
    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM unit_progress_snapshots WHERE budget_year = '2570' AND snapshot_date = '2026-10-16' AND unit_code = '6415'",
    ).first<{ cnt: number }>();
    expect(countRow?.cnt).toBe(1);

    // POST /api/sync/touch (skipped unchanged hash) captures snapshot when missing and skips if already present
    await env.DB.prepare(
      "DELETE FROM unit_progress_snapshots WHERE budget_year = '2570' AND snapshot_date = '2026-10-16'",
    ).run();
    const touchRes = await app.request(
      `${HTTPS_ORIGIN}/api/sync/touch`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RUNNER_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          moduleKey: 'CARB',
          budgetYear: '2570',
          contentHash: SYNTH_HASH,
        }),
      },
      testEnv,
    );
    expect(touchRes.status).toBe(200);
    const touchedSnap = await env.DB.prepare(
      "SELECT unit_code, carb_total, carb_avg_percent FROM unit_progress_snapshots WHERE budget_year = '2570' AND snapshot_date = '2026-10-16' AND unit_code = '6415'",
    ).first<{ unit_code: string; carb_total: number; carb_avg_percent: number }>();
    expect(touchedSnap).toEqual({ unit_code: '6415', carb_total: 1, carb_avg_percent: 100 });

    const secondTouchSkip = await captureDailyProgressSnapshot(env.DB, '2570', FIXED_NOW_MS, {
      skipIfExistsForDate: true,
    });
    expect(secondTouchSkip.skipped).toBe(true);
  });

  it('GET /api/dashboard/trends enforces range, weighted aggregation, tambon/unit filters, fail-closed scoping & 400 bounds', async () => {
    const app = createApp({ now: () => FIXED_NOW_MS });

    // 1. SUPER_ADMIN days=90 includes 2026-09-01, 2026-10-10, 2026-10-16 with weighted averages
    const res90 = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=90`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(res90.status).toBe(200);
    const body90 = dashboardTrendsResponseSchema.parse(await res90.json());
    expect(body90.points.map((p) => p.date)).toEqual(['2026-09-01', '2026-10-10', '2026-10-16']);

    // 2026-09-01 weighted NCDS: (40*10 + 80*30) / 40 = 70%; Elderly coverage: (20+60)/(20+60+80+40) = 40%
    expect(body90.points[0]).toMatchObject({
      date: '2026-09-01',
      ncdsTotal: 40,
      ncdsAvgPercent: 70,
      elderlyScreened: 80,
      elderlyWait: 120,
      elderlyCoveragePercent: 40,
    });

    // 2026-10-10 includes unmapped row (+10 screened) for SUPER_ADMIN: 50+80+10 = 140
    expect(body90.points[1]?.elderlyScreened).toBe(140);

    // 2. days=30 excludes 2026-09-01 (45 days prior), while days=365 includes >90d history (2026-01-15)
    const res30 = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=30`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    const body30 = dashboardTrendsResponseSchema.parse(await res30.json());
    expect(body30.points.map((p) => p.date)).toEqual(['2026-10-10', '2026-10-16']);

    const res365 = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=365`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    const body365 = dashboardTrendsResponseSchema.parse(await res365.json());
    expect(body365.points.map((p) => p.date)).toEqual([
      '2026-01-15',
      '2026-09-01',
      '2026-10-10',
      '2026-10-16',
    ]);

    // 3. Tambon filter narrows cleanly to covering unit(s)
    const tambonRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=90&tambon=${encodeURIComponent('บ้านหนุน')}`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    const tambonBody = dashboardTrendsResponseSchema.parse(await tambonRes.json());
    expect(tambonBody.points[0]).toMatchObject({
      date: '2026-09-01',
      ncdsAvgPercent: 80,
      elderlyCoveragePercent: 60,
    });

    // 4. STAFF bound to 6415 sees ONLY 6415 (never unmapped '') and fails closed when spoofing unit=6411
    const staffRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=90`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    const staffBody = dashboardTrendsResponseSchema.parse(await staffRes.json());
    expect(staffBody.points[1]).toMatchObject({
      date: '2026-10-10',
      ncdsAvgPercent: 60,
      elderlyScreened: 50,
    });

    const spoofRes = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=90&unit=6411`,
      { headers: cookieHeader(staffCookie) },
      testEnv,
    );
    expect(dashboardTrendsResponseSchema.parse(await spoofRes.json()).points).toEqual([]);

    // 5. 400 validation on invalid days & budgetYear
    const badDays = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2570&days=7`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badDays.status).toBe(400);
    expect(apiErrorEnvelopeSchema.parse(await badDays.json()).error.code).toBe('BAD_REQUEST');

    const badYear = await app.request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=1999&days=30`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(badYear.status).toBe(400);
  });

  it('returns null, not 0, for a day whose snapshot has no NCDs or CARB rows, and still captures such a day (#78)', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('y68-wait', '2568', 'ELDERLY_WAIT', 'committed', ?, 1, 1)",
      ).bind(SYNTH_HASH),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES ('2568', 'ELDERLY_WAIT', 'y68-wait', '16/10/2569 08:03', 'ok')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES ('2568', 'y68-wait', 0, 'บ้านกลาง', '6415', '{}')",
      ),
    ]);
    await captureDailyProgressSnapshot(env.DB, '2568', FIXED_NOW_MS);

    const res = await createApp({ now: () => FIXED_NOW_MS }).request(
      `${HTTPS_ORIGIN}/api/dashboard/trends?budgetYear=2568&days=30`,
      { headers: cookieHeader(superAdminCookie) },
      testEnv,
    );
    expect(res.status).toBe(200);
    const body = dashboardTrendsResponseSchema.parse(await res.json());
    expect(body.points).toHaveLength(1);
    expect(body.points[0]).toMatchObject({
      date: '2026-10-16',
      ncdsAvgPercent: null,
      carbAvgPercent: null,
      elderlyWait: 1,
      elderlyCoveragePercent: 0,
      elderlyRiskPercent: null,
    });
  });
});
