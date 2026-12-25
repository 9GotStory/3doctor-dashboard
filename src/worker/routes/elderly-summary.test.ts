import { env } from 'cloudflare:workers';
import {
  elderlySummaryResponseSchema,
  elderlyVolunteersResponseSchema,
  type ElderlySummaryResponse,
  type ElderlyVolunteersResponse,
} from '@shared/index';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const KLANG = 'บ้านกลาง';
const NUN = 'บ้านหนุน';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-elderly' };

describe('elderly screening figures (#102, ADR-0020)', () => {
  const cookies: Record<string, string> = {};
  let row = 0;

  /** `risks`: how many dimensions are at risk. */
  const screened = (
    year: string,
    unitCode: string,
    tambon: string,
    name: string,
    birthYear: number | '',
    risks: number,
    screener = 'ครบหนึ่ง ตัวอย่าง',
    summary = risks > 0 ? 'เสี่ยง' : 'ปกติ',
  ) =>
    env.DB.prepare(
      `INSERT INTO elderly_ok_records (
         budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be,
         summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9
       ) VALUES (?, ?, ?, ?, ?, 'นาย', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      year,
      `ELDERLY_OK-${year}`,
      row++,
      tambon,
      unitCode,
      name,
      String(birthYear),
      summary,
      screener,
      ...Array.from({ length: 9 }, (_, i) => (i < risks ? 'เสี่ยง' : 'ปกติ')),
    );

  const waiting = (
    year: string,
    unitCode: string,
    tambon: string,
    name: string,
    age: number,
    moo: string,
    volunteer: string,
  ) =>
    env.DB.prepare(
      'INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(
      year,
      `ELDERLY_WAIT-${year}`,
      row++,
      tambon,
      unitCode,
      JSON.stringify({
        คำนำหน้า: 'นาย',
        'ชื่อ-นามสกุล': name,
        'อายุ (ปี)': age,
        หมู่ที่: moo,
        'อสม.รับผิดชอบ': volunteer,
      }),
    );

  let id = 0;
  const citizen = (
    name: string,
    birthYear: number,
    tambon: string,
    moo: string,
    sex: string,
    group: string,
  ) => {
    const [first, last] = name.split(' ');
    return env.DB.prepare(
      `INSERT INTO personal_records (
         personal_id, cid_masked, cid_encrypted, cid_hmac, prefix, first_name, last_name, sex,
         birth_year_be, address, moo, tambon, telephone, doctor1_name, elderly_group,
         diseases_json, is_active
       ) VALUES (?, 'X-XXXX-XXXXX-XX-X', 'synthetic-cipher', 'synthetic-hmac', 'นาย', ?, ?, ?, ?,
         '99/9 ห้ามแสดง', ?, ?, '0000000000', 'แพทย์ห้ามแสดง', ?, '["โรคห้ามแสดง"]', 1)`,
    ).bind(`eld-${id++}`, first, last, sex, String(birthYear), moo, tambon, group);
  };

  const snapshot = (date: string, unitCode: string, done: number, left: number, year = '2570') =>
    env.DB.prepare(
      'INSERT INTO unit_progress_snapshots (budget_year, snapshot_date, unit_code, elderly_screened, elderly_wait) VALUES (?, ?, ?, ?, ?)',
    ).bind(year, date, unitCode, done, left);

  beforeAll(async () => {
    const unit = env.DB.prepare(
      'INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, ?, ?, ?, ?, 1)',
    );
    const village = env.DB.prepare(
      'INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)',
    );
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    const run = (year: string, module: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, ?, 'committed', ?, 1, 1)",
      ).bind(`${module}-${year}`, year, module, 'd'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES (?, ?, ?, '25/12/2569 08:04', 'ok')",
      ).bind(year, module, `${module}-${year}`),
    ];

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
      env.DB.prepare(
        "UPDATE personal_sync_meta SET last_detail_sync_at = '24/12/2569 03:20:11' WHERE id = 1",
      ),
      unit.bind('90000', 'สสอ.ตัวอย่าง', KLANG, 'GA0090000', 'สำนักงานสาธารณสุขอำเภอ'),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', KLANG, 'GA0090001', 'รพ.สต.'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', NUN, 'GA0090002', 'รพ.สต.'),
      unit.bind('90003', 'รพ.สต.ตัวอย่างสาม', KLANG, 'GA0090003', 'รพ.สต.'),
      village.bind('540602003', '54060203', '540602', KLANG, 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540602009', '54060209', '540602', KLANG, 9, 'บ้านวังดิน', '90001'),
      village.bind('540602012', '54060212', '540602', KLANG, 12, 'บ้านใหม่', '90001'),
      village.bind('540602005', '54060205', '540602', KLANG, 5, 'บ้านเงียบ', '90003'),
      village.bind('540601002', '54060102', '540601', NUN, 2, 'บ้านหนุนใต้', '90002'),
      user.bind('eld-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('eld-unit@example.test', KLANG, '90001', 'UNIT_ADMIN'),
      user.bind('eld-staff@example.test', NUN, '90002', 'STAFF'),
      user.bind('eld-unscoped@example.test', '', '', 'STAFF'),
      ...['2568', '2569', '2570'].flatMap((year) => [
        ...run(year, 'ELDERLY_OK'),
        ...run(year, 'ELDERLY_WAIT'),
      ]),
      // Only the screened list of 2567 was synced, so that year has no share
      ...run('2567', 'ELDERLY_OK'),
      screened('2567', '90001', KLANG, 'เก่า ตัวอย่าง', 2490, 0),

      screened('2568', '90001', KLANG, 'เก่า ตัวอย่าง', 2490, 0),
      screened('2568', '90001', KLANG, 'แก่ ตัวอย่าง', 2490, 0),
      waiting('2568', '90001', KLANG, 'รอ ตัวอย่าง', 70, '3', ''),

      screened('2569', '90001', KLANG, 'หนึ่ง ตัวอย่าง', 2500, 0),
      screened('2569', '90001', KLANG, 'สอง ตัวอย่าง', 2480, 3),
      screened('2569', '90001', KLANG, 'สี่ ตัวอย่าง', 2487, 3),
      screened('2569', '90001', KLANG, 'ห้า ตัวอย่าง', 2503, 0),
      screened('2569', '90002', NUN, 'หก ตัวอย่าง', 2499, 1),
      // On neither list this year
      screened('2569', '90001', KLANG, 'ย้ายออก ตัวอย่าง', 2490, 1),
      // A namesake born 15 years before the สาม of this year is somebody else
      screened('2569', '90001', KLANG, 'สาม ตัวอย่าง', 2490, 1),
      waiting('2569', '90001', KLANG, 'รอ ตัวอย่าง', 71, '3', ''),

      screened('2570', '90001', KLANG, 'หนึ่ง  ตัวอย่าง', 2500, 1, 'สมหญิง ตัวอย่าง'),
      screened('2570', '90001', KLANG, 'สอง ตัวอย่าง', 2480, 3, 'นางสมหญิง  ตัวอย่าง'),
      screened('2570', '90001', KLANG, 'สาม ตัวอย่าง', 2505, 0),
      // One person listed twice, and on the waiting list too
      screened('2570', '90001', KLANG, 'ซ้ำ ตัวอย่าง', 2501, 0),
      screened('2570', '90001', KLANG, 'ซ้ำ ตัวอย่าง', 2501, 0),
      // Stored under the district office, no birth year, at risk in the summary only
      screened('2570', '90000', KLANG, 'ธง ตัวอย่าง', '', 0, 'ไม่ทราบ ตัวอย่าง', 'เสี่ยง'),
      // Same name as someone waiting in the other tambon
      screened('2570', '90002', NUN, 'หก ตัวอย่าง', 2499, 0, 'ครบสอง ตัวอย่าง'),
      waiting('2570', '90001', KLANG, 'สี่ ตัวอย่าง', 82, '9', 'รอเริ่ม ตัวอย่าง'),
      waiting('2570', '90001', KLANG, 'ห้า ตัวอย่าง', 66, "'09", 'รอเริ่ม ตัวอย่าง'),
      waiting('2570', '90001', KLANG, 'หก ตัวอย่าง', 70, "'03", 'สมหญิง ตัวอย่าง'),
      waiting('2570', '90001', KLANG, 'ซ้ำ ตัวอย่าง', 68, '3', ''),
      waiting('2570', '90002', NUN, 'เจ็ด ตัวอย่าง', 75, '2', 'เริ่มใหม่ ตัวอย่าง'),

      citizen('หนึ่ง ตัวอย่าง', 2500, KLANG, '3', 'หญิง', 'กลุ่มติดสังคม'),
      citizen('สอง ตัวอย่าง', 2480, KLANG, '3', 'ชาย', 'กลุ่มติดเตียง'),
      citizen('สาม ตัวอย่าง', 2490, KLANG, '3', 'ชาย', 'กลุ่มติดสังคม'),
      citizen('ซ้ำ ตัวอย่าง', 2501, KLANG, '9', 'หญิง', 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ'),
      citizen('สี่ ตัวอย่าง', 2487, KLANG, '9', 'หญิง', 'กลุ่มติดบ้าน'),
      // The two sources disagree by one year
      citizen('ห้า ตัวอย่าง', 2502, KLANG, '9', 'ชาย', 'กลุ่มติดเตียง'),
      citizen('หก ตัวอย่าง', 2499, NUN, '2', 'ชาย', 'กลุ่มติดสังคม'),
      // Two people of one name and birth year cannot be told apart
      citizen('เจ็ด ตัวอย่าง', 2494, NUN, '2', 'หญิง', 'กลุ่มติดเตียง'),
      citizen('เจ็ด ตัวอย่าง', 2494, NUN, '2', 'ชาย', 'กลุ่มติดสังคม'),
      citizen('นอกบัญชี ตัวอย่าง', 2500, KLANG, '12', 'หญิง', 'กลุ่มติดสังคม'),
      // Aged 59 this year
      citizen('ยังไม่ถึง ตัวอย่าง', 2510, KLANG, '12', 'หญิง', ''),

      snapshot('2026-12-23', '90001', 3, 6),
      snapshot('2026-12-23', '90002', 0, 2),
      snapshot('2026-12-24', '90001', 5, 4),
      snapshot('2026-12-24', '90002', 1, 1),
      snapshot('2026-12-24', '', 1, 0),
      snapshot('2025-09-30', '90001', 2, 1, '2568'),
    ]);

    for (const name of ['super', 'unit', 'staff', 'unscoped']) {
      const session = await createSession(env.DB, `eld-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (path: string, who: string, query = 'budgetYear=2570') =>
    app.request(
      `${ORIGIN}/api/elderly/${path}?${query}`,
      cookies[who]
        ? { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } }
        : undefined,
      testEnv,
    );
  const summary = async (who: string, query?: string): Promise<ElderlySummaryResponse> => {
    const res = await request('summary', who, query);
    expect(res.status).toBe(200);
    return elderlySummaryResponseSchema.strict().parse(await res.json());
  };
  const volunteers = async (who: string, query?: string): Promise<ElderlyVolunteersResponse> => {
    const res = await request('volunteers', who, query);
    expect(res.status).toBe(200);
    return elderlyVolunteersResponseSchema.strict().parse(await res.json());
  };
  const unitOf = (body: ElderlySummaryResponse, code: string) =>
    body.units.find((u) => u.unitCode === code);

  it('counts the lists, the result groups and how the two years before ended', async () => {
    const { total, updatedAt } = await summary('super');
    expect(updatedAt).toBe('25/12/2569 08:04');
    expect(total).toMatchObject({
      screened: 7,
      waiting: 5,
      groups: { normal: 5, oneOrTwo: 1, threeOrMore: 1 },
      finals: [
        { budgetYear: '2569', screened: 7, waiting: 1 },
        { budgetYear: '2568', screened: 2, waiting: 1 },
      ],
    });
  });

  it('leaves out a year before of which only one list was synced', async () => {
    const body = await summary('super', 'budgetYear=2569');
    expect(body.total?.finals.map((f) => f.budgetYear)).toEqual(['2568']);
    expect(body.total?.trend).toEqual([]);
  });

  it('puts every volunteer in one state and counts the people each state holds', async () => {
    const { total } = await summary('super');
    expect(total?.volunteers).toEqual({
      finished: { volunteers: 2, screened: 4, waiting: 0 },
      partWay: { volunteers: 1, screened: 2, waiting: 1 },
      notStarted: { volunteers: 2, screened: 0, waiting: 3 },
    });
    expect(total?.backlog).toEqual([
      { waiting: 1, volunteers: 2 },
      { waiting: 2, volunteers: 1 },
    ]);
    expect(total?.withoutVolunteer).toBe(1);
  });

  it('compares with last year by person: name, tambon and birth year', async () => {
    const { total } = await summary('super');
    expect(total?.yearOnYear).toEqual({
      risk: { risk: 1, normal: 1, waiting: 1, notListed: 2 },
      normal: { risk: 1, normal: 0, waiting: 1, notListed: 0 },
      noResult: { risk: 0, normal: 4, waiting: 3 },
    });
  });

  it('counts age the same way on both lists', async () => {
    const { total } = await summary('super');
    expect(total?.ageBands).toEqual([
      { screened: 1, waiting: 0 },
      { screened: 3, waiting: 2 },
      { screened: 1, waiting: 1 },
      { screened: 0, waiting: 1 },
      { screened: 0, waiting: 1 },
      { screened: 1, waiting: 0 },
      { screened: 0, waiting: 0 },
    ]);
    expect(total?.ageOutside).toEqual({ screened: 1, waiting: 0 });
  });

  it('counts the priority groups and each person once in their sum', async () => {
    const { total } = await summary('super');
    expect(total?.priority).toEqual({
      riskLastYear: { people: 1, threeOrMore: 1 },
      aged80: { people: 1, riskLastYear: 1 },
      homebound: 2,
      inAnyGroup: 2,
    });
  });

  it('takes dependency group and sex from the registry and keeps unmatched people apart', async () => {
    const body = await summary('super');
    expect(body.registryStatus).toBe('ok');
    expect(body.registryUpdatedAt).toBe('24/12/2569 03:20:11');
    expect(body.total?.registry).toEqual({
      dependency: {
        social: { screened: 2, waiting: 0 },
        homebound: { screened: 0, waiting: 1 },
        bedridden: { screened: 1, waiting: 1 },
        unspecified: { screened: 2, waiting: 1 },
      },
      sex: {
        female: { screened: 3, waiting: 2 },
        male: { screened: 2, waiting: 1 },
        unspecified: { screened: 0, waiting: 0 },
      },
      unmatched: { screened: 2, waiting: 2 },
      aged60: 10,
      notListed: 2,
    });
  });

  it('lists the villages of a unit, also one where nobody is on a list', async () => {
    const body = await summary('super');
    const unit = unitOf(body, '90001');
    expect(unit?.villages).toEqual([
      {
        tambon: KLANG,
        villageNo: 3,
        villageName: 'บ้านต้นผึ้ง',
        screened: 2,
        waiting: 2,
        priority: 0,
        aged80: 0,
        volunteers: 1,
        notListed: 1,
      },
      {
        tambon: KLANG,
        villageNo: 9,
        villageName: 'บ้านวังดิน',
        screened: 2,
        waiting: 2,
        priority: 2,
        aged80: 1,
        volunteers: 1,
        notListed: 0,
      },
      {
        tambon: KLANG,
        villageNo: 12,
        villageName: 'บ้านใหม่',
        screened: 0,
        waiting: 0,
        priority: 0,
        aged80: 0,
        volunteers: 0,
        notListed: 1,
      },
    ]);
    // Screened, and not in the registry
    expect(unit?.withoutVillage).toMatchObject({ screened: 1, waiting: 0 });
    expect(unitOf(body, '90002')?.villages[0]).toMatchObject({ screened: 1, waiting: 1 });
  });

  it('never makes the district office a unit, and puts people without a unit last', async () => {
    const body = await summary('super');
    expect(body.units.map((u) => u.unitCode)).toEqual(['90001', '90002', '90003', '']);
    expect(unitOf(body, '90003')).toMatchObject({ screened: 0, waiting: 0 });
    expect(unitOf(body, '')).toMatchObject({ screened: 1, villages: [] });
  });

  it('adds up to the total over the units', async () => {
    const { total, units } = await summary('super');
    const sum = (pick: (u: ElderlySummaryResponse['units'][number]) => number) =>
      units.reduce((n, u) => n + pick(u), 0);
    expect(sum((u) => u.screened)).toBe(total?.screened);
    expect(sum((u) => u.waiting)).toBe(total?.waiting);
    expect(sum((u) => u.priority.inAnyGroup)).toBe(total?.priority.inAnyGroup);
    expect(sum((u) => u.volunteers.notStarted.volunteers)).toBe(
      total?.volunteers.notStarted.volunteers,
    );
    expect(sum((u) => u.registry?.notListed ?? 0)).toBe(total?.registry?.notListed);
  });

  it('counts the defects of the lists', async () => {
    const { total } = await summary('super');
    expect(total?.quality).toEqual({
      repeatedScreened: 1,
      repeatedWaiting: 0,
      onBothLists: 1,
      withoutUnit: 1,
      riskWithoutDimension: 1,
    });
  });

  it('gives one trend point per snapshot day, in scope, and none under a tambon filter', async () => {
    expect((await summary('super')).total?.trend).toEqual([
      { date: '2026-12-23', screened: 3, waiting: 8 },
      { date: '2026-12-24', screened: 7, waiting: 5 },
    ]);
    expect((await summary('unit')).total?.trend).toEqual([
      { date: '2026-12-23', screened: 3, waiting: 6 },
      { date: '2026-12-24', screened: 5, waiting: 4 },
    ]);
    // One day with a snapshot gives one point
    expect((await summary('super', 'budgetYear=2568')).total?.trend).toEqual([
      { date: '2025-09-30', screened: 2, waiting: 1 },
    ]);
    const filtered = await summary('super', `budgetYear=2570&tambon=${encodeURIComponent(NUN)}`);
    expect(filtered.total).toMatchObject({ screened: 1, waiting: 1, trend: null });
    expect(filtered.units.map((u) => u.unitCode)).toEqual(['90002']);
  });

  it('shows a unit where nobody is on a list', async () => {
    const body = await summary('super', 'budgetYear=2570&unit=90003');
    expect(body.total).toMatchObject({ screened: 0, waiting: 0, registry: { aged60: 0 } });
    expect(body.units).toHaveLength(1);
    expect(body.units[0]?.villages).toMatchObject([{ villageNo: 5, screened: 0, notListed: 0 }]);
  });

  it('keeps two volunteers apart who share a name under two prefixes', async () => {
    await env.DB.batch([
      screened('2570', '90002', NUN, 'แปด ตัวอย่าง', 2500, 0, 'นายร่วมชื่อ ตัวอย่าง'),
      waiting('2570', '90002', NUN, 'เก้า ตัวอย่าง', 70, '2', 'นางร่วมชื่อ ตัวอย่าง'),
      waiting('2570', '90002', NUN, 'ไร้อายุ ตัวอย่าง', 0, '2', 'นางร่วมชื่อ ตัวอย่าง'),
      waiting('2570', '90002', NUN, 'ไร้อายุ ตัวอย่าง', 0, '2', 'นางร่วมชื่อ ตัวอย่าง'),
    ]);
    try {
      const { total } = await summary('staff');
      expect(total?.volunteers).toMatchObject({
        finished: { volunteers: 2 },
        partWay: { volunteers: 0 },
        notStarted: { volunteers: 2, waiting: 4 },
      });
      // Two rows of one name without an age are taken for one person
      expect(total?.quality.repeatedWaiting).toBe(1);
      expect(total?.ageOutside).toEqual({ screened: 0, waiting: 2 });
    } finally {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM elderly_ok_records WHERE screener LIKE '%ร่วมชื่อ%'"),
        env.DB.prepare("DELETE FROM elderly_wait_records WHERE record_json LIKE '%ร่วมชื่อ%'"),
      ]);
    }
  });

  it('gives a unit user their own units only, whatever the filter asks', async () => {
    const own = await summary('unit');
    expect(own.units.map((u) => u.unitCode)).toEqual(['90001']);
    expect(own.total).toMatchObject({ screened: 5, waiting: 4 });
    expect(own.total?.quality.withoutUnit).toBe(0);
    expect(own.total?.registry).toMatchObject({ aged60: 7, notListed: 2 });

    expect((await summary('staff')).units.map((u) => u.unitCode)).toEqual(['90002']);
    const forged = await summary('staff', 'budgetYear=2570&unit=90001');
    expect(forged).toMatchObject({ total: null, units: [] });
    const nobody = await summary('unscoped');
    expect(nobody).toMatchObject({ total: null, units: [], registryStatus: null });
  });

  it('lists volunteers with their village, their people and their state', async () => {
    const body = await volunteers('super');
    const rows = body.volunteers.map(({ screenerHash, ...rest }) => {
      expect(screenerHash).toMatch(/^[0-9a-f]{32}$/);
      return rest;
    });
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      name: 'รอเริ่ม ตัวอย่าง',
      unitCode: '90001',
      unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
      village: { tambon: KLANG, villageNo: 9, villageName: 'บ้านวังดิน' },
      screened: 0,
      waiting: 2,
      priority: 2,
      state: 'notStarted',
    });
    // Two spellings of one volunteer are one person, named as on the waiting list
    expect(rows.find((v) => v.name.includes('สมหญิง'))).toMatchObject({
      name: 'สมหญิง ตัวอย่าง',
      screened: 2,
      waiting: 1,
      state: 'partWay',
      village: { villageNo: 3 },
    });
    // A volunteer is known by name within a unit, so a row without a unit names nobody
    expect(rows.some((v) => v.unitCode === '')).toBe(false);
  });

  it('uses the volunteer token of the work sheets', async () => {
    const plan = await request('action-plan', 'super');
    const { screeners } = (await plan.json()) as {
      screeners: Array<{ screenerHash: string; screenerName: string; unitCode: string }>;
    };
    const { volunteers: rows } = await volunteers('super');
    const named = screeners.filter((s) => s.screenerName === 'รอเริ่ม ตัวอย่าง');
    expect(named).toHaveLength(1);
    expect(rows[0]?.screenerHash).toBe(named[0]?.screenerHash);
  });

  it('keeps volunteers of other units away from unit users', async () => {
    const own = await volunteers('staff');
    expect(own.volunteers.map((v) => v.name).sort()).toEqual(
      ['ครบสอง ตัวอย่าง', 'เริ่มใหม่ ตัวอย่าง'].sort(),
    );
    expect((await volunteers('staff', 'budgetYear=2570&unit=90001')).volunteers).toEqual([]);
    expect((await volunteers('unscoped')).volunteers).toEqual([]);
  });

  it('returns no name in the summary and nothing else from the registry in either response', async () => {
    const text = await (await request('summary', 'super')).text();
    expect(text).not.toContain('ตัวอย่าง"');
    for (const path of ['summary', 'volunteers']) {
      const body = await (await request(path, 'super')).text();
      expect(body).not.toMatch(/ห้ามแสดง|X-XXXX|synthetic|0000000000|99\/9/);
      expect(body).not.toMatch(/"(หนึ่ง|สี่|นอกบัญชี) /);
    }
  });

  it('needs a session and a valid fiscal year', async () => {
    for (const path of ['summary', 'volunteers']) {
      expect((await request(path, 'nobody')).status).toBe(401);
      expect((await request(path, 'super', 'budgetYear=abcd')).status).toBe(400);
    }
    expect(await summary('super', 'budgetYear=2566')).toMatchObject({ total: null, units: [] });
  });

  it('has no comparison with a year before that was never synced', async () => {
    const setRun = (run: string | null) =>
      env.DB.prepare(
        "UPDATE sync_meta SET active_run_id = ? WHERE budget_year = '2569' AND module_key = 'ELDERLY_OK'",
      )
        .bind(run)
        .run();
    await setRun(null);
    try {
      const { total } = await summary('super');
      expect(total).toMatchObject({
        yearOnYear: null,
        priority: { riskLastYear: null, aged80: { people: 1, riskLastYear: null }, inAnyGroup: 2 },
      });
      expect(total?.finals.map((f) => f.budgetYear)).toEqual(['2568']);
    } finally {
      await setRun('ELDERLY_OK-2569');
    }
  });

  it('still returns the report when the registry cannot be read', async () => {
    await env.DB.prepare('ALTER TABLE personal_records RENAME TO personal_records_gone').run();
    try {
      expect(await summary('super')).toMatchObject({
        registryStatus: 'failed',
        registryUpdatedAt: null,
        total: { screened: 7, waiting: 5, registry: null, priority: { homebound: null } },
      });
      expect(await volunteers('super')).toMatchObject({ registryStatus: 'failed' });
    } finally {
      await env.DB.prepare('ALTER TABLE personal_records_gone RENAME TO personal_records').run();
    }
  });

  describe('without the registry', () => {
    beforeEach(async () => {
      await env.DB.prepare('UPDATE personal_records SET is_active = 0').run();
    });
    afterEach(async () => {
      await env.DB.prepare('UPDATE personal_records SET is_active = 1').run();
    });

    it('shows missing figures as missing and keeps the rest', async () => {
      const body = await summary('super');
      expect(body.registryStatus).toBe('empty');
      expect(body.total).toMatchObject({
        screened: 7,
        registry: null,
        priority: { homebound: null, inAnyGroup: 1 },
      });
      const unit = unitOf(body, '90001');
      expect(unit?.villages.map((v) => v.notListed)).toEqual([null, null, null]);
      expect(unit?.withoutVillage.screened).toBe(5);
    });
  });
});
