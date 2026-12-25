import { env } from 'cloudflare:workers';
import {
  CARB_STATUS_COLUMNS,
  carbSummaryResponseSchema,
  type CarbSummaryResponse,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const DONE = 'ดำเนินการสำเร็จ';
const KLANG = 'บ้านกลาง';
const NUN = 'บ้านหนุน';

describe('GET /api/carb/summary (#93, ADR-0018)', () => {
  const cookies: Record<string, string> = {};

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
    const run = (year: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, 'CARB', 'committed', ?, 1, 1)",
      ).bind(`carb-${year}`, year, 'd'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES (?, 'CARB', ?, '25/12/2569 08:04', 'ok')",
      ).bind(year, `carb-${year}`),
    ];
    let row = 0;
    /** `citizens`: a head count, `'no count'` for done without one, or `null` for not done. */
    const volunteer = (
      year: string,
      unitCode: string,
      tambon: string,
      name: string,
      self: boolean,
      citizens: number | 'no count' | null,
      prefix = 'นาง',
    ) =>
      env.DB.prepare(
        'INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        year,
        `carb-${year}`,
        row++,
        tambon,
        unitCode,
        JSON.stringify({
          คำนำหน้า: prefix,
          'ชื่อ-นามสกุล': name,
          [CARB_STATUS_COLUMNS[0]]: self ? DONE : 'ยังไม่ได้ดำเนินการ',
          [CARB_STATUS_COLUMNS[1]]:
            citizens === null
              ? 'ยังไม่ได้ดำเนินการ'
              : citizens === 'no count'
                ? DONE
                : `${DONE} (${citizens} คน)`,
        }),
      );
    let id = 0;
    const people = (
      n: number,
      doctor: string,
      tambon: string,
      moo: string,
      diseases = ['ไม่ทราบ / ไม่ระบุ'],
    ) =>
      Array.from({ length: n }, () =>
        env.DB.prepare(
          `INSERT INTO personal_records (
             personal_id, cid_masked, cid_encrypted, cid_hmac, prefix, first_name, last_name,
             birth_year_be, address, moo, tambon, doctor1_name, diseases_json, is_active
           ) VALUES (?, 'X-XXXX-XXXXX-XX-X', 'synthetic-cipher', 'synthetic-hmac', 'นาย',
             'ประชากรสมมติ', 'ห้ามแสดง', '2510', '99/9', ?, ?, ?, ?, 1)`,
        ).bind(`carb-${id++}`, moo, tambon, doctor, JSON.stringify(diseases)),
      );

    await env.DB.batch([
      ...['sync_meta', 'carb_records', 'sync_runs', 'personal_records', 'villages', 'units'].map(
        (table) => env.DB.prepare(`DELETE FROM ${table}`),
      ),
      env.DB.prepare(
        "UPDATE personal_sync_meta SET last_detail_sync_at = '24/12/2569 03:20:11' WHERE id = 1",
      ),
      unit.bind('90000', 'สสอ.ตัวอย่าง', KLANG, 'GA0090000', 'สำนักงานสาธารณสุขอำเภอ'),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', KLANG, 'GA0090001', 'รพ.สต.'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', NUN, 'GA0090002', 'รพ.สต.'),
      unit.bind('90003', 'รพ.สต.ตัวอย่างสาม', KLANG, 'GA0090003', 'รพ.สต.'),
      village.bind('540602003', '54060203', '540602', KLANG, 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540602009', '54060209', '540602', KLANG, 9, 'บ้านวังดิน', '90001'),
      // Nobody in the registry lives here
      village.bind('540602012', '54060212', '540602', KLANG, 12, 'บ้านใหม่', '90001'),
      village.bind('540601002', '54060102', '540601', NUN, 2, 'บ้านหนุนใต้', '90002'),
      user.bind('carb-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('carb-unit@example.test', KLANG, '90001', 'UNIT_ADMIN'),
      user.bind('carb-staff@example.test', NUN, '90002', 'STAFF'),
      user.bind('carb-third@example.test', KLANG, '90003', 'STAFF'),
      user.bind('carb-unscoped@example.test', '', '', 'STAFF'),
      ...run('2569'),
      ...run('2570'),

      // Counted 4 of 5 people in care; 10 last year, under another prefix and spacing
      volunteer('2569', '90001', KLANG, 'สมหญิง ตัวอย่าง', true, 10, 'น.ส.'),
      volunteer('2570', '90001', KLANG, 'สมหญิง  ตัวอย่าง', true, 4),
      // A namesake in another unit is new: last year's row belongs to the one above
      volunteer('2570', '90003', KLANG, 'สมหญิง ตัวอย่าง', false, null),
      // Did both last year, stored under the district office; not started this year
      volunteer('2569', '90000', KLANG, 'รอเริ่ม ตัวอย่าง', true, 6),
      volunteer('2570', '90001', KLANG, 'รอเริ่ม ตัวอย่าง', false, null),
      // New this year
      volunteer('2570', '90001', KLANG, 'คนใหม่ ตัวอย่าง', false, null),
      // Moved to another unit of the tambon: the old unit's 9 must not reach the new unit's user
      volunteer('2569', '90003', KLANG, 'ย้ายหน่วย ตัวอย่าง', true, 9),
      volunteer('2570', '90001', KLANG, 'ย้ายหน่วย ตัวอย่าง', true, 2),
      // Rows without a name are never taken for the same person
      volunteer('2569', '90003', KLANG, '', true, 4),
      volunteer('2570', '90003', KLANG, '', false, null),
      // Left the list
      volunteer('2569', '90001', KLANG, 'ลาออก ตัวอย่าง', true, 8),
      // One name in two tambons: only the one in บ้านหนุน was listed last year
      volunteer('2569', '90002', NUN, 'ชื่อซ้ำ ตัวอย่าง', true, 2),
      volunteer('2570', '90002', NUN, 'ชื่อซ้ำ ตัวอย่าง', false, 3),
      volunteer('2570', '90003', KLANG, 'ชื่อซ้ำ ตัวอย่าง', false, null),
      // Two of one name in one unit cannot be told apart
      volunteer('2569', '90002', NUN, 'สองคน ตัวอย่าง', true, 5),
      volunteer('2570', '90002', NUN, 'สองคน ตัวอย่าง', false, null),
      volunteer('2570', '90002', NUN, 'สองคน ตัวอย่าง', false, null),
      // Done, but the status states no head count
      volunteer('2570', '90002', NUN, 'ไม่ระบุ ตัวอย่าง', true, 'no count'),
      // One name in two units of one tambon: each is matched to their own unit
      volunteer('2569', '90001', KLANG, 'ร่วมตำบล ตัวอย่าง', true, 1),
      volunteer('2569', '90003', KLANG, 'ร่วมตำบล ตัวอย่าง', false, null),
      volunteer('2570', '90001', KLANG, 'ร่วมตำบล ตัวอย่าง', true, null),
      volunteer('2570', '90003', KLANG, 'ร่วมตำบล ตัวอย่าง', true, 7),

      ...people(3, 'นางสมหญิง ตัวอย่าง', KLANG, '9'),
      ...people(2, 'นาง สมหญิง ตัวอย่าง', KLANG, '3', ['โรคเบาหวาน', 'โรคอ้วน']),
      ...people(4, 'นางรอเริ่ม ตัวอย่าง', KLANG, '3', ['โรคเบาหวาน']),
      // Nobody looks after these two, and they still belong to the population
      ...people(2, '', KLANG, '3'),
      ...people(2, 'นางชื่อซ้ำ ตัวอย่าง', NUN, '2'),
    ]);

    for (const name of ['super', 'unit', 'staff', 'third', 'unscoped']) {
      const session = await createSession(env.DB, `carb-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (who: string, query = 'budgetYear=2570') =>
    app.request(
      `${ORIGIN}/api/carb/summary?${query}`,
      cookies[who]
        ? { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } }
        : undefined,
      env,
    );
  const load = async (who: string, query?: string): Promise<CarbSummaryResponse> => {
    const res = await request(who, query);
    expect(res.status).toBe(200);
    const body = await res.json();
    const parsed = carbSummaryResponseSchema.parse(body);
    // The schema drops unknown fields at every level, so an extra one shows up here
    expect(body).toEqual(parsed);
    return parsed;
  };
  const unitOf = (body: CarbSummaryResponse, code: string) => {
    const unit = body.units.find((u) => u.unitCode === code);
    if (!unit) throw new Error(`Expected unit ${code}`);
    return unit;
  };

  it('counts the stages, the citizens and the bins of the year on view', async () => {
    const { total, updatedAt } = await load('super');
    expect(updatedAt).toBe('25/12/2569 08:04');
    expect(total).toMatchObject({
      volunteers: 13,
      stages: { notStarted: 7, selfOnly: 1, citizensOnly: 1, complete: 4 },
      // Done without a head count adds nothing, and is stated apart
      citizensCounted: 16,
      unstated: 1,
      citizens: { middleHalf: { from: 2, to: 4 } },
      citizensLastYear: { middleHalf: { from: 2, to: 8 } },
    });
    expect(total?.citizens.bins.slice(0, 8)).toEqual([8, 0, 1, 1, 1, 0, 0, 1]);
    expect(total?.citizensLastYear?.bins.slice(0, 11)).toEqual([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1]);
  });

  it('matches each volunteer with their own last year', async () => {
    const { total } = await load('super');
    // คนใหม่, ชื่อซ้ำ of the other tambon, and สมหญิง of the other unit. สองคน was listed, so neither of the two is new
    expect(total?.yearOnYear?.newNotStarted).toBe(3);
    expect(total?.yearOnYear?.returning).toEqual({
      // รอเริ่ม was listed under another unit code, so they are not new and not compared
      notStarted: { volunteers: 0, citizensCounted: 0, citizensCountedLastYear: 0, shortfall: 0 },
      selfOnly: { volunteers: 1, citizensCounted: 0, citizensCountedLastYear: 1, shortfall: 1 },
      // One above last year does not make up for another below it
      citizensOnly: { volunteers: 1, citizensCounted: 3, citizensCountedLastYear: 2, shortfall: 0 },
      complete: { volunteers: 2, citizensCounted: 11, citizensCountedLastYear: 10, shortfall: 6 },
    });
    expect(total?.yearOnYear?.ownPace).toEqual({
      reached: 1,
      half: 0,
      under: 1,
      citizensCounted: 7,
      citizensCountedLastYear: 12,
    });
  });

  it('says how last year ended and what those who did both items have done since', async () => {
    const { total } = await load('super');
    expect(total?.lastYear).toEqual({
      volunteers: 9,
      itemsDone: [8, 8],
      citizensCounted: 45,
      complete: 8,
      // สมหญิง, ชื่อซ้ำ, ร่วมตำบล, and one of the two called สองคน
      completeStillListed: 4,
      completeNotStarted: 1,
    });
  });

  it('counts the people in care by stage, and the whole population of the area', async () => {
    const { total, careStatus, registryUpdatedAt } = await load('super');
    expect({ careStatus, registryUpdatedAt }).toEqual({
      careStatus: 'ok',
      registryUpdatedAt: '24/12/2569 03:20:11',
    });
    const none = {
      volunteers: 0,
      people: 0,
      diabetes: 0,
      volunteersWithDiabetes: 0,
      citizensCounted: 0,
      peopleStated: 0,
      citizensReached: 0,
    };
    expect(total?.care).toEqual({
      population: 13,
      stages: {
        notStarted: {
          ...none,
          volunteers: 1,
          people: 4,
          peopleStated: 4,
          diabetes: 4,
          volunteersWithDiabetes: 1,
        },
        selfOnly: none,
        // Counted for 3 with 2 people in care: the third does not make up for anyone else
        citizensOnly: {
          ...none,
          volunteers: 1,
          people: 2,
          citizensCounted: 3,
          peopleStated: 2,
          citizensReached: 2,
        },
        complete: {
          volunteers: 1,
          people: 5,
          diabetes: 2,
          volunteersWithDiabetes: 1,
          citizensCounted: 4,
          peopleStated: 5,
          citizensReached: 4,
        },
      },
      coverage: [0, 0, 0, 1, 1],
    });
  });

  it('gives each unit its own figures and villages, and never lists the district office', async () => {
    const body = await load('super');
    // Last year's row of the office has no unit until the dataset is resolved again
    expect(body.units.map((u) => u.unitCode)).toEqual(['90001', '90002', '90003', '']);
    expect(unitOf(body, '')).toMatchObject({ volunteers: 0, lastYear: { volunteers: 1 } });

    const unit = unitOf(body, '90001');
    expect(unit).toMatchObject({
      unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
      volunteers: 5,
      citizensCounted: 6,
      lastYear: { volunteers: 3, citizensCounted: 19 },
      care: { population: 11 },
      withoutVillage: { volunteers: 3, stages: { notStarted: 1, selfOnly: 1, complete: 1 } },
    });
    expect(unit.villages).toEqual([
      expect.objectContaining({
        tambon: KLANG,
        villageNo: 3,
        villageName: 'บ้านต้นผึ้ง',
        population: 8,
        volunteers: 1,
        citizensCounted: 0,
      }),
      expect.objectContaining({ villageNo: 9, population: 3, volunteers: 1, citizensCounted: 4 }),
      expect.objectContaining({ villageNo: 12, population: 0, volunteers: 0 }),
    ]);
    // Not in the registry: missing, not zero
    expect(unitOf(body, '90003')).toMatchObject({ care: null, villages: [], volunteers: 4 });
  });

  it('adds up to the district total', async () => {
    const { total, units } = await load('super');
    const sum = (pick: (u: (typeof units)[number]) => number) =>
      units.reduce((n, u) => n + pick(u), 0);
    expect(sum((u) => u.volunteers)).toBe(total?.volunteers);
    expect(sum((u) => u.citizensCounted)).toBe(total?.citizensCounted);
    expect(sum((u) => u.lastYear?.citizensCounted ?? 0)).toBe(total?.lastYear?.citizensCounted);
    expect(sum((u) => u.yearOnYear?.newNotStarted ?? 0)).toBe(total?.yearOnYear?.newNotStarted);
    expect(sum((u) => u.care?.population ?? 0)).toBe(total?.care?.population);
  });

  it('keeps unit users inside their own units, with the same figures as the district sees', async () => {
    const district = await load('super');
    for (const [who, code, other] of [
      ['unit', '90001', '90002'],
      ['staff', '90002', '90001'],
      ['third', '90003', '90001'],
    ] as const) {
      const body = await load(who);
      const own = unitOf(district, code);
      expect(body.units).toEqual([own]);
      const { volunteers, stages, citizensCounted, yearOnYear, lastYear, care } = own;
      expect(body.total).toMatchObject({
        volunteers,
        stages,
        citizensCounted,
        yearOnYear,
        lastYear,
        care,
      });
      expect(await load(who, `budgetYear=2570&unit=${other}`)).toMatchObject({
        total: null,
        units: [],
      });
    }
    expect(await load('unscoped')).toMatchObject({ total: null, units: [], careStatus: null });
    expect((await request('guest')).status).toBe(401);
  });

  it('follows the unit and tambon filters', async () => {
    const district = await load('super');
    const byUnit = await load('super', 'budgetYear=2570&unit=90001');
    expect(byUnit.units).toEqual([unitOf(district, '90001')]);

    const byTambon = await load('super', `budgetYear=2570&tambon=${encodeURIComponent(NUN)}`);
    expect(byTambon.units).toEqual([unitOf(district, '90002')]);
    expect(byTambon.total).toMatchObject({ volunteers: 4, care: { population: 2 } });
  });

  it('gives no comparison, not zeros, when the year before was never synced', async () => {
    const { total } = await load('super', 'budgetYear=2569');
    expect(total).toMatchObject({ yearOnYear: null, lastYear: null, citizensLastYear: null });
  });

  it('returns counts only, and rejects a bad fiscal year', async () => {
    for (const who of ['super', 'unit']) {
      const text = await (await request(who)).text();
      expect(text).not.toMatch(
        /สมหญิง|รอเริ่ม|คนใหม่|ลาออก|ย้ายหน่วย|ชื่อซ้ำ|สองคน|ไม่ระบุ |ร่วมตำบล|ประชากรสมมติ|ห้ามแสดง|99\/9|synthetic|X-XXXX|cid|doctor1/i,
      );
    }
    expect((await request('super', 'budgetYear=1999')).status).toBe(400);
  });

  it('still returns the report when the registry cannot be read', async () => {
    await env.DB.prepare('ALTER TABLE personal_records RENAME TO personal_records_gone').run();
    try {
      const body = await load('super');
      expect(body).toMatchObject({
        careStatus: 'failed',
        registryUpdatedAt: null,
        total: { volunteers: 13, care: null, lastYear: { volunteers: 9 } },
      });
      expect(unitOf(body, '90001')).toMatchObject({
        villages: [],
        withoutVillage: { volunteers: 5 },
      });
    } finally {
      await env.DB.prepare('ALTER TABLE personal_records_gone RENAME TO personal_records').run();
    }
  });

  // Last, because it clears the registry
  it('says that the registry is empty', async () => {
    await env.DB.prepare('DELETE FROM personal_records').run();
    expect(await load('super')).toMatchObject({
      careStatus: 'empty',
      total: { volunteers: 13, care: null },
    });
  });
});
