import { env } from 'cloudflare:workers';
import type {
  DashboardOverviewResponse,
  DashboardUnitsResponse,
  ElderlyActionPlanResponse,
  ElderlyJsonResponse,
  ElderlyPeopleResponse,
  ElderlyScreenedListResponse,
  ElderlySummaryResponse,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { citizen, screened, syncedRun, waiting } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-26T09:00:00+07:00');
const KLANG = 'บ้านกลาง';
const NUN = 'บ้านหนุน';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-elderly' };

describe('unit scope of screened rows (#121, ADR-0023)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const unit = env.DB.prepare(
      "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, ?, ?, ?, 'รพ.สต.', ?)",
    );
    const village = env.DB.prepare(
      'INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)',
    );
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    await env.DB.batch([
      ...[
        'sync_meta',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
        'personal_records',
        'unit_progress_snapshots',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', KLANG, 'GA0090001', 1),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', NUN, 'GA0090002', 1),
      unit.bind('90009', 'รพ.สต.ปิดแล้ว', KLANG, 'GA0090009', 0),
      village.bind('540602003', '54060203', '540602', KLANG, 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540601002', '54060102', '540601', NUN, 2, 'บ้านหนุนใต้', '90002'),
      user.bind('scope-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('scope-unit@example.test', KLANG, '90001', 'UNIT_ADMIN'),
      user.bind('scope-other@example.test', NUN, '90002', 'STAFF'),
      user.bind('scope-closed@example.test', KLANG, '90009', 'STAFF'),
      user.bind('scope-none@example.test', '', '', 'STAFF'),
      ...['2569', '2570'].flatMap((year) => [
        ...syncedRun(year, 'ELDERLY_OK'),
        ...syncedRun(year, 'ELDERLY_WAIT'),
      ]),
      screened('2570', '90001', KLANG, 'ในเขต ตัวอย่าง', 2500, 0),
      // The unit is right, the tambon lies outside its area
      screened('2570', '90001', NUN, 'นอกเขต ตัวอย่าง', 2490, 2),
      screened('2570', '90001', '', 'ไร้ตำบล ตัวอย่าง', 2495, 0),
      // Another unit, in the tambon of the reader
      screened('2570', '90002', KLANG, 'หน่วยอื่น ตัวอย่าง', 2500, 0),
      screened('2570', '', KLANG, 'ไม่มีหน่วย ตัวอย่าง', 2500, 0),
      waiting('2570', '90001', KLANG, 'รอ ตัวอย่าง', 70, '3', 'สมหญิง ตัวอย่าง'),
      // The waiting list keeps both conditions
      waiting('2570', '90001', NUN, 'รอนอกเขต ตัวอย่าง', 70, '2', 'สมหญิง ตัวอย่าง'),

      // Last year another unit screened the person outside the area
      screened('2569', '90002', NUN, 'นอกเขต ตัวอย่าง', 2490, 1),
      screened('2569', '90001', NUN, 'ปีก่อน ตัวอย่าง', 2490, 1),
      waiting('2569', '90001', KLANG, 'รอ ตัวอย่าง', 69, '3', ''),

      citizen('นอกเขต ตัวอย่าง', 2490, NUN, '2', 'หญิง', 'กลุ่มติดบ้าน'),
    ]);
    for (const name of ['super', 'unit', 'other', 'closed', 'none']) {
      const session = await createSession(env.DB, `scope-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const get = async <T>(user: string, path: string, query: Record<string, string> = {}) => {
    const params = new URLSearchParams({ budgetYear: '2570', ...query });
    const res = await app.request(
      `${ORIGIN}/api${path}?${params}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[user]}` } },
      testEnv,
    );
    expect(res.status).toBe(200);
    return (await res.json()) as T;
  };

  /** The number of screened rows that each endpoint gives this user. */
  const countScreened = async (user: string, query: Record<string, string> = {}) => {
    const [overview, elderly, page, plan, summary, people] = await Promise.all([
      get<DashboardOverviewResponse>(user, '/dashboard/overview', query),
      get<ElderlyJsonResponse>(user, '/elderly', query),
      get<ElderlyScreenedListResponse>(user, '/elderly/screened', query),
      get<ElderlyActionPlanResponse>(user, '/elderly/action-plan', query),
      get<ElderlySummaryResponse>(user, '/elderly/summary', query),
      get<ElderlyPeopleResponse>(user, '/elderly/people', { ...query, group: 'screened' }),
    ]);
    return [
      overview.totals.elderlyScreened,
      elderly.screened.total,
      page.total,
      plan.totals.screenedTotal,
      summary.total?.screened ?? 0,
      people.total,
    ];
  };
  const everywhere = (count: number) => Array.from({ length: 6 }, () => count);

  it('gives a unit user every screened row of their unit, whatever its tambon', async () => {
    expect(await countScreened('unit')).toEqual(everywhere(3));
    expect(await countScreened('other')).toEqual(everywhere(1));
    const { records } = await get<ElderlyScreenedListResponse>('unit', '/elderly/screened');
    expect(records.map((r) => r.name)).toEqual(['ในเขต ตัวอย่าง', 'นอกเขต ตัวอย่าง', 'ไร้ตำบล ตัวอย่าง']);
  });

  it('gives nothing to a user without an active unit', async () => {
    expect(await countScreened('closed')).toEqual(everywhere(0));
    expect(await countScreened('none')).toEqual(everywhere(0));
    expect(await countScreened('none', { tambon: KLANG, unit: '90001' })).toEqual(everywhere(0));
  });

  it('narrows by a chosen tambon and never widens', async () => {
    expect(await countScreened('unit', { tambon: KLANG })).toEqual(everywhere(1));
    expect(await countScreened('unit', { tambon: NUN })).toEqual(everywhere(1));
    expect(await countScreened('unit', { tambon: 'เตาปูน' })).toEqual(everywhere(0));
    expect(await countScreened('unit', { unit: '90002' })).toEqual(everywhere(0));
  });

  it('leaves district users as they were', async () => {
    expect(await countScreened('super')).toEqual(everywhere(5));
    expect(await countScreened('super', { tambon: KLANG })).toEqual(everywhere(3));
    expect(await countScreened('super', { unit: '90001' })).toEqual(everywhere(3));
  });

  it('keeps both conditions on the waiting list', async () => {
    const overview = await get<DashboardOverviewResponse>('unit', '/dashboard/overview');
    const summary = await get<ElderlySummaryResponse>('unit', '/elderly/summary');
    expect(overview.totals.elderlyWait).toBe(1);
    expect(summary.total?.waiting).toBe(1);
    const inNun = await get<ElderlySummaryResponse>('unit', '/elderly/summary', { tambon: NUN });
    expect(inNun.total?.waiting).toBe(0);
  });

  it('offers the tambons of the screened rows as a filter', async () => {
    expect((await get<DashboardUnitsResponse>('unit', '/dashboard/units')).tambons).toEqual([
      KLANG,
      NUN,
    ]);
    expect((await get<DashboardUnitsResponse>('other', '/dashboard/units')).tambons).toEqual([
      KLANG,
      NUN,
    ]);
    expect((await get<DashboardUnitsResponse>('none', '/dashboard/units')).tambons).toEqual([]);
    const narrowed = await get<ElderlyJsonResponse>('unit', '/elderly', { tambon: NUN });
    expect(narrowed.allTambons).toEqual([KLANG, NUN]);
  });

  it('finds the same facts about a person outside the area as for a district user', async () => {
    const find = async (user: string) => {
      const { records } = await get<ElderlyPeopleResponse>(user, '/elderly/people', {
        group: 'screened',
        search: 'นอกเขต',
      });
      expect(records).toHaveLength(1);
      return records[0];
    };
    expect(await find('unit')).toEqual(await find('super'));
  });

  it('counts the years before by the same rule', async () => {
    const { total } = await get<ElderlySummaryResponse>('unit', '/elderly/summary');
    expect(total?.finals.find((f) => f.budgetYear === '2569')).toEqual({
      budgetYear: '2569',
      screened: 1,
      waiting: 1,
    });
  });
});
