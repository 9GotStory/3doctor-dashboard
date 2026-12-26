import {
  personalCompletenessResponseSchema,
  personalSnapshotsResponseSchema,
  personalSyncSnapshotResponseSchema,
  personalVulnerableResponseSchema,
  ROLES,
  UNASSIGNED_HOSPCODE_FILTER,
} from '@shared/index';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { addPeople, cookieFor, get, seedPlaces, TAMBON } from './personal-test-data';

const TOKEN = 'synthetic-snapshot-token';
const SCAN = 'scan-1';
/** Sunday 27 December 2026, 04:30 in Thailand. It is still Saturday in UTC. */
const SUNDAY = Date.UTC(2026, 11, 26, 21, 30, 0);
const WEEK_MS = 7 * 86_400_000;

const capture = (
  body: Record<string, unknown> = { scanId: SCAN, failedCount: 0 },
  { nowMs = SUNDAY, token = TOKEN } = {},
) =>
  createApp({ now: () => nowMs }).request(
    '/api/sync/personal/snapshot',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    },
    { ...env, SYNC_RUNNER_TOKEN: TOKEN },
  );

const snapshots = async () =>
  personalSnapshotsResponseSchema.parse(await (await get('/api/personal/snapshots')).json())
    .snapshots;

/** The list scan has seen everybody who is active. */
const finishScan = (scanId = SCAN) =>
  env.DB.prepare('UPDATE personal_records SET last_scan_id = ? WHERE is_active = 1')
    .bind(scanId)
    .run();

const run = (sql: string) => env.DB.prepare(sql).run();

describe('weekly registry snapshots (#118, ADR-0022)', () => {
  beforeEach(async () => {
    await seedPlaces();
    await run('DELETE FROM personal_unit_snapshots');
    await addPeople({
      // House 1 of unit one
      bed: { address: '1', born: '2480', group: 'กลุ่มติดเตียง', doctor2: '', telephone: '' },
      son: { address: '1', osk: 'เป็นสมาชิก', diseases: ['โรคเบาหวาน'] },
      // House 2
      home: { address: '2', born: '2505', group: 'กลุ่มติดบ้าน' },
      // Unit two by its village
      old: { address: '1', moo: '02', hospcode: '', born: '2500', doctor1: '', doctor3: '' },
      // Nobody knows the unit
      nowhere: { address: '7', moo: '09', hospcode: '' },
      gone: { address: '2', active: 0, born: '2480', group: 'กลุ่มติดเตียง' },
    });
    await finishScan();
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps the totals of each unit when a refresh completes', async () => {
    const res = await capture();
    expect(res.status).toBe(200);
    expect(personalSyncSnapshotResponseSchema.parse(await res.json())).toEqual({
      snapshotDate: '2026-12-27',
      unitCount: 5,
    });

    const [snapshot, ...others] = await snapshots();
    expect(others).toEqual([]);
    expect(snapshot!.date).toBe('2026-12-27');
    expect(snapshot!.units[0]).toEqual({
      key: 'GA0000588',
      label: 'หน่วยหนึ่ง',
      people: 3,
      aged60: 2,
      aged80: 1,
      homebound: 1,
      bedridden: 1,
      dependentsWithoutThreeDoctors: 1,
      aged60WithoutGroup: 0,
      missingDoctor1: 0,
      missingDoctor2: 1,
      missingDoctor3: 0,
      withPhone: 2,
      withDisease: 1,
      homes: 2,
      homesWithOsk: 1,
    });
    expect(snapshot!.units[1]).toMatchObject({
      label: 'หน่วยสอง',
      people: 1,
      aged60WithoutGroup: 1,
      missingDoctor1: 1,
      missingDoctor3: 1,
    });
    // A unit without anybody has a row of its own, and the people without a unit come last
    expect(snapshot!.units.map((unit) => unit.people)).toEqual([3, 1, 0, 0, 1]);
    expect(snapshot!.units.at(-1)).toMatchObject({
      key: UNASSIGNED_HOSPCODE_FILTER,
      label: 'ยังระบุหน่วยบริการไม่ได้',
      isUnassigned: true,
    });
  });

  it('adds up to the figures that the page shows', async () => {
    await capture();
    const units = (await snapshots())[0]!.units;
    const sum = (field: 'people' | 'homes' | 'homesWithOsk' | 'withPhone' | 'withDisease') =>
      units.reduce((total, unit) => total + unit[field], 0);
    const { people, district } = personalCompletenessResponseSchema.parse(
      await (await get('/api/personal/completeness')).json(),
    );
    expect(sum('people')).toBe(people);
    expect(sum('homes')).toBe(district.homesWithOsk.base);
    expect(sum('homesWithOsk')).toBe(district.homesWithOsk.recorded);
    expect(sum('withPhone')).toBe(district.phone.recorded);
    expect(sum('withDisease')).toBe(district.disease.recorded);

    const vulnerable = personalVulnerableResponseSchema.parse(
      await (await get('/api/personal/vulnerable')).json(),
    );
    for (const field of [
      'aged60',
      'aged80',
      'homebound',
      'bedridden',
      'missingDoctor1',
      'missingDoctor2',
      'missingDoctor3',
      'dependentsWithoutThreeDoctors',
    ] as const) {
      expect(units.reduce((total, unit) => total + unit[field], 0)).toBe(
        vulnerable.district[field],
      );
    }
  });

  it('writes nothing for a refresh that did not reach everybody', async () => {
    const refused = async (body?: Record<string, unknown>) => {
      const res = await capture(body);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: { code: 'REFRESH_INCOMPLETE' } });
      expect(await snapshots()).toEqual([]);
    };
    // Another scan, or one that stopped before the end of the list
    await refused({ scanId: 'scan-2', failedCount: 0 });
    await run(`UPDATE personal_records SET last_scan_id = 'scan-2' WHERE personal_id = 'son'`);
    await refused();
    await finishScan();

    // Somebody waits for details and was never asked for
    await run(`UPDATE personal_records SET detail_synced_at = NULL WHERE personal_id = 'son'`);
    await refused();
    // One person who could not be fetched does not hold back the week
    expect((await capture({ scanId: SCAN, failedCount: 1 })).status).toBe(200);
    expect((await snapshots())[0]!.units[0]!.people).toBe(2);
  });

  it('writes nothing for an empty registry', async () => {
    await run('DELETE FROM personal_records');
    expect((await capture()).status).toBe(409);
  });

  it('replaces the rows of the same day, and keeps a unit that disappears later', async () => {
    await capture();
    await addPeople({ late: { moo: '02', address: '5' } });
    await finishScan();
    await capture(undefined, { nowMs: SUNDAY + 3_600_000 });
    expect(await snapshots()).toHaveLength(1);
    expect((await snapshots())[0]!.units.map((unit) => unit.people)).toEqual([3, 2, 0, 0, 1]);

    // Unit two closes. Its people are then found by their unit code, or have no unit
    await run(`UPDATE units SET active = 0 WHERE code = '00589'`);
    await capture(undefined, { nowMs: SUNDAY + 7_200_000 });
    expect((await snapshots())[0]!.units.map((unit) => unit.label)).not.toContain('หน่วยสอง');

    await run(`UPDATE units SET active = 1 WHERE code = '00589'`);
    await capture();
    await run(`DELETE FROM units WHERE code = '00589'`);
    await capture(undefined, { nowMs: SUNDAY + WEEK_MS });
    const [before, after] = await snapshots();
    expect([before!.date, after!.date]).toEqual(['2026-12-27', '2027-01-03']);
    expect(before!.units.map((unit) => unit.label)).toContain('00589');
    expect(after!.units.map((unit) => unit.label)).not.toContain('00589');
    const total = (units: { people: number }[]) => units.reduce((sum, u) => sum + u.people, 0);
    expect(total(after!.units)).toBe(total(before!.units));
  });

  it('keeps the registry and the earlier rows of the day when writing fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await capture();
    const before = await snapshots();
    await run(`CREATE TRIGGER fail_snapshot BEFORE INSERT ON personal_unit_snapshots
               WHEN NEW.unit_code = '' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END`);
    try {
      await run(`UPDATE personal_records SET doctor1_name = '' WHERE personal_id = 'son'`);
      const res = await capture();
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ error: { code: 'SNAPSHOT_FAILED' } });
    } finally {
      await run('DROP TRIGGER fail_snapshot');
    }
    expect(logged).toHaveBeenCalledTimes(1);
    expect(await snapshots()).toEqual(before);
    const people = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM personal_records WHERE is_active = 1',
    ).first<{ n: number }>();
    expect(people!.n).toBe(5);
  });

  it('gives at most a year of weeks, oldest first', async () => {
    for (let week = 0; week < 55; week++) {
      await run(`INSERT INTO personal_unit_snapshots
        SELECT date('2026-01-04', '+${week * 7} days'), '00588', 1,0,0,0,0,0,0,0,0,0,0,0,0,0, 'x'`);
    }
    const dates = (await snapshots()).map((s) => s.date);
    expect(dates).toHaveLength(53);
    expect(dates[0]).toBe('2026-01-18');
    expect(dates.toSorted()).toEqual(dates);
  });

  it('holds head counts only', async () => {
    await capture();
    const { results } = await env.DB.prepare('SELECT * FROM personal_unit_snapshots').all();
    const texts = Object.keys(results[0]!).filter((name) => typeof results[0]![name] === 'string');
    expect(texts).toEqual(['snapshot_date', 'unit_code', 'captured_at']);
    expect(JSON.stringify(results)).not.toMatch(/ทดสอบ|สมมุติ|0812345678|1-1111/);
    expect(JSON.stringify(results)).not.toContain(TAMBON);
  });

  it('lets only the runner write and only district roles read', async () => {
    expect((await capture(undefined, { token: 'wrong' })).status).toBe(401);
    expect((await capture({ scanId: SCAN })).status).toBe(400);
    for (const role of [ROLES.STAFF, ROLES.UNIT_ADMIN]) {
      expect((await get('/api/personal/snapshots', await cookieFor(role))).status).toBe(403);
    }
    expect((await get('/api/personal/snapshots', '')).status).toBe(401);
  });
});
