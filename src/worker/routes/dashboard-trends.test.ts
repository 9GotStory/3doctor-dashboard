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

describe('Daily snapshots after a sync (#34, ADR-0012) and work by period (#166, ADR-0024)', () => {
  const testEnv: WorkerBindings = {
    ...env,
    SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
  };

  let superAdminCookie = '';
  let staffCookie = '';
  let unassignedCookie = '';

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

      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('p4b-lost@example.test', '', '', 'STAFF', 1)",
      ),

      // 2026-10-10 is the last day before a 7-day period; the 13th has no snapshot
      env.DB.prepare(
        `INSERT INTO unit_progress_snapshots (
           budget_year, snapshot_date, unit_code,
           ncds_total, ncds_not_started, elderly_screened, elderly_wait
         ) VALUES
         ('2570', '2026-10-01', '6415', 10, NULL, 10, 90),
         ('2570', '2026-10-01', '6411', 30, NULL, 60, 40),
         ('2570', '2026-10-09', '6415', 10, 9, 20, 80),
         ('2570', '2026-10-09', '6411', 30, 30, 80, 20),
         ('2570', '2026-10-12', '6415', 10, 8, 25, 75),
         ('2570', '2026-10-12', '6411', 30, 30, 80, 20),
         ('2570', '2026-10-12', '', 0, NULL, 10, 0),
         ('2570', '2026-10-14', '6415', 10, 6, 50, 50),
         ('2570', '2026-10-14', '6411', 30, 30, 80, 20),
         ('2570', '2026-10-14', '', 0, NULL, 4, 0),
         ('2569', '2026-10-14', '6415', 10, 0, 100, 0)`,
      ),
    ]);

    superAdminCookie = (await createSession(env.DB, 'p4b-super@example.test', FIXED_NOW_MS))
      .rawToken;
    staffCookie = (await createSession(env.DB, 'p4b-staff@example.test', FIXED_NOW_MS)).rawToken;
    unassignedCookie = (await createSession(env.DB, 'p4b-lost@example.test', FIXED_NOW_MS))
      .rawToken;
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

  describe('GET /api/dashboard/trends', () => {
    beforeAll(async () => {
      // The capture test above writes 2026-10-16
      await env.DB.prepare(
        "DELETE FROM unit_progress_snapshots WHERE snapshot_date = '2026-10-16'",
      ).run();
    });

    const request = (query: string, cookie = superAdminCookie) =>
      createApp({ now: () => FIXED_NOW_MS }).request(
        `${HTTPS_ORIGIN}/api/dashboard/trends?${query}`,
        { headers: cookieHeader(cookie) },
        testEnv,
      );
    const read = async (query: string, cookie?: string) => {
      const res = await request(query, cookie);
      expect(res.status).toBe(200);
      return dashboardTrendsResponseSchema.parse(await res.json());
    };

    it('counts from the last recorded day before the period', async () => {
      const { from, to, jobs } = await read('budgetYear=2570&days=7');
      expect({ from, to }).toEqual({ from: '2026-10-10', to: '2026-10-16' });
      expect(jobs.elderly).toEqual({
        total: 134,
        since: '2026-10-09',
        until: '2026-10-14',
        days: [
          { date: '2026-10-12', added: 15 },
          { date: '2026-10-14', added: 19 },
        ],
        units: [
          { unitCode: '6411', unitName: 'รพ.สต.บ้านหนุน', total: 80, added: 0, remaining: 20 },
          { unitCode: '6415', unitName: 'รพ.สต.บ้านวังดิน', total: 50, added: 30, remaining: 50 },
        ],
      });
      expect(jobs.ncds).toMatchObject({ total: 4, since: '2026-10-09', until: '2026-10-14' });
      expect(jobs.ncds?.days.map((d) => d.added)).toEqual([1, 2]);
      expect(jobs.carb).toBeNull();
    });

    it.each([30, 90, 365])('never starts before the fiscal year, for %i days', async (days) => {
      const { from, jobs } = await read(`budgetYear=2570&days=${days}`);
      expect(from).toBe('2026-10-01');
      expect(jobs.elderly?.since).toBe('2026-10-01');
      expect(jobs.elderly?.days.map((d) => d.added)).toEqual([30, 15, 19]);
      // Its counts were not kept on the first day
      expect(jobs.ncds?.since).toBe('2026-10-09');
    });

    it('leaves out days after the end of a past year', async () => {
      const { from, to, jobs } = await read('budgetYear=2569&days=30');
      expect({ from, to }).toEqual({ from: '2026-09-01', to: '2026-09-30' });
      expect(jobs.elderly).toBeNull();
    });

    it('narrows to the units of a tambon', async () => {
      const { jobs } = await read(`budgetYear=2570&days=7&tambon=${encodeURIComponent('บ้านหนุน')}`);
      expect(jobs.elderly).toMatchObject({ total: 80, units: [{ unitCode: '6411' }] });
    });

    it('gives a unit user their own unit only, without unmapped rows', async () => {
      const { jobs } = await read('budgetYear=2570&days=7', staffCookie);
      expect(jobs.elderly).toMatchObject({ total: 50, units: [{ unitCode: '6415' }] });
      expect(jobs.elderly?.days.map((d) => d.added)).toEqual([5, 25]);
    });

    it('gives nothing for a unit outside the scope or a user without a unit', async () => {
      const nothing = { elderly: null, ncds: null, carb: null };
      expect((await read('budgetYear=2570&days=7&unit=6411', staffCookie)).jobs).toEqual(nothing);
      expect((await read('budgetYear=2570&days=7', unassignedCookie)).jobs).toEqual(nothing);
    });

    it.each(['budgetYear=2570&days=8', 'budgetYear=1999&days=30'])('rejects %s', async (query) => {
      const res = await request(query);
      expect(res.status).toBe(400);
      expect(apiErrorEnvelopeSchema.parse(await res.json()).error.code).toBe('BAD_REQUEST');
    });
  });
});
