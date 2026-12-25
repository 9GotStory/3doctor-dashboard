import { env } from 'cloudflare:workers';
import { ncdsResponseSchema, type NcdsCare } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const DONE = 'ดำเนินการสำเร็จ';
const ADVICE = 'สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ';
const OSK = 'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)';
const VISIT = 'สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่';

const NO_RELATED = { volunteers: 0, done: 0 };

interface Person {
  doctor: string;
  tambon: string;
  moo: string;
  born: number;
  group?: string;
  diseases?: string[];
  osk?: boolean;
  active?: number;
}

describe('GET /api/ncds?care=1 (#86, ADR-0017)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const unit = env.DB.prepare(
      'INSERT INTO units (code, name, tambon, hospcode9, active) VALUES (?, ?, ?, ?, 1)',
    );
    const village = env.DB.prepare(
      'INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)',
    );
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    const run = (year: string) => [
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES (?, ?, 'NCDS', 'committed', ?, 1, 1)",
      ).bind(`care-${year}`, year, 'd'.repeat(64)),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, updated_at, last_status) VALUES (?, 'NCDS', ?, '25/12/2569 08:04', 'ok')",
      ).bind(year, `care-${year}`),
    ];
    let row = 0;
    const volunteer = (
      unitCode: string,
      tambon: string,
      prefix: string,
      name: string,
      statuses: Record<string, string> = {},
      year = '2570',
    ) =>
      env.DB.prepare(
        'INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        year,
        `care-${year}`,
        row++,
        tambon,
        unitCode,
        JSON.stringify({ คำนำหน้า: prefix, 'ชื่อ-นามสกุล': name, ตำบล: tambon, ...statuses }),
      );
    let id = 0;
    const person = (p: Person) =>
      env.DB.prepare(
        `INSERT INTO personal_records (
           personal_id, cid_masked, cid_encrypted, cid_hmac, prefix, first_name, last_name,
           birth_year_be, address, moo, tambon, doctor1_name, elderly_group, osk_status,
           diseases_json, is_active, detail_synced_at
         ) VALUES (?, 'X-XXXX-XXXXX-XX-X', 'synthetic-cipher', 'synthetic-hmac', 'นาย',
           'ประชากรสมมติ', 'ห้ามแสดง', ?, '99/9', ?, ?, ?, ?, ?, ?, ?, '2026-12-24T00:00:00Z')`,
      ).bind(
        `care-${id++}`,
        String(p.born),
        p.moo,
        p.tambon,
        p.doctor,
        p.group ?? '',
        p.osk ? 'เป็นสมาชิก' : 'ไม่เป็นสมาชิก',
        JSON.stringify(p.diseases ?? ['ไม่ทราบ / ไม่ระบุ']),
        p.active ?? 1,
      );

    const klang = { tambon: 'บ้านกลาง' };
    const nun = { tambon: 'บ้านหนุน', moo: '2' };
    await env.DB.batch([
      ...['sync_meta', 'ncds_records', 'sync_runs', 'personal_records', 'villages', 'units'].map(
        (table) => env.DB.prepare(`DELETE FROM ${table}`),
      ),
      env.DB.prepare(
        "UPDATE personal_sync_meta SET last_detail_sync_at = '24/12/2569 03:20:11' WHERE id = 1",
      ),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', 'บ้านกลาง', 'GA0090001'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', 'บ้านหนุน', 'GA0090002'),
      unit.bind('90003', 'รพ.สต.ตัวอย่างสาม', 'บ้านกลาง', 'GA0090003'),
      village.bind('540602003', '54060203', '540602', 'บ้านกลาง', 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '90001'),
      village.bind('540601002', '54060102', '540601', 'บ้านหนุน', 2, 'บ้านหนุนใต้', '90002'),
      user.bind('care-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('care-unit@example.test', 'บ้านกลาง', '90001', 'UNIT_ADMIN'),
      user.bind('care-staff@example.test', 'บ้านหนุน', '90002', 'STAFF'),
      user.bind('care-nobody@example.test', 'บ้านกลาง', '90003', 'STAFF'),
      user.bind('care-unscoped@example.test', '', '', 'STAFF'),
      ...run('2570'),
      ...run('2569'),
      ...run('2568'),

      // 0: people in two villages of the unit, and written with other spacing in the registry
      volunteer('90001', 'บ้านกลาง', 'นาง', 'สมหญิง  ตัวอย่าง', { [ADVICE]: DONE }),
      // 1: not in the registry
      volunteer('90001', 'บ้านกลาง', 'นาย', 'ไม่พบ ตัวอย่าง', { [VISIT]: DONE }),
      // 2 and 3: the same name in two units
      volunteer('90001', 'บ้านกลาง', 'นาย', 'ชื่อซ้ำ ตัวอย่าง', { [VISIT]: `${DONE} (2 คน)` }),
      volunteer('90002', 'บ้านหนุน', 'นาย', 'ชื่อซ้ำ ตัวอย่าง', { [OSK]: DONE }),
      // 4 and 5: the same name twice in one unit cannot be told apart
      volunteer('90002', 'บ้านหนุน', 'นาง', 'สองคน ตัวอย่าง'),
      volunteer('90002', 'บ้านหนุน', 'นาง', 'สองคน ตัวอย่าง'),
      // 6: no unit
      volunteer('', 'บ้านกลาง', 'นาง', 'สมหญิง ตัวอย่าง'),
      // Two of one name in one unit, but in different tambons
      volunteer('90001', 'บ้านกลาง', 'นาย', 'ต่างตำบล ตัวอย่าง', {}, '2568'),
      volunteer('90001', 'บ้านหนุน', 'นาย', 'ต่างตำบล ตัวอย่าง', {}, '2568'),
      volunteer('90001', 'บ้านกลาง', 'นาง', 'สะกดต่าง ตัวอย่าง', {}, '2568'),
      volunteer('90001', 'บ้านกลาง', 'นาง', 'สมหญิง ตัวอย่าง', {}, '2569'),

      // Ages in fiscal year 2570 are 2569 minus the birth year, as in the source system
      person({ ...klang, doctor: 'นางสมหญิง ตัวอย่าง', moo: '09', born: 2509 }),
      person({ ...klang, doctor: 'นาง สมหญิง ตัวอย่าง', moo: '9', born: 2510, osk: true }),
      person({
        ...klang,
        doctor: 'นางสมหญิง ตัวอย่าง',
        moo: '3',
        born: 2534,
        diseases: ['โรคเบาหวาน', 'โรคความดันโลหิตสูง'],
      }),
      person({ ...klang, doctor: 'นางสมหญิง ตัวอย่าง', moo: '9', born: 2535 }),
      // Lives in another unit's village, so it is not counted for unit 90001
      person({ ...nun, doctor: 'นางสมหญิง ตัวอย่าง', born: 2500 }),
      // No longer in the registry
      person({ ...klang, doctor: 'นางสมหญิง ตัวอย่าง', moo: '9', born: 2500, active: 0 }),
      person({
        ...klang,
        doctor: 'นายชื่อซ้ำ ตัวอย่าง',
        moo: '3',
        born: 2480,
        group: 'กลุ่มติดเตียง',
      }),
      person({ ...nun, doctor: 'นายชื่อซ้ำ ตัวอย่าง', born: 2480, group: 'กลุ่มติดบ้าน', osk: true }),
      person({ ...nun, doctor: 'นายชื่อซ้ำ ตัวอย่าง', born: 2482, group: 'กลุ่มติดสังคม' }),
      person({ ...nun, doctor: 'นางสองคน ตัวอย่าง', born: 2500 }),
      person({ ...klang, doctor: 'นายต่างตำบล ตัวอย่าง', moo: '3', born: 2500 }),
      // Village 9 has more people, but under two spellings
      ...['3', '3', '3'].map((moo) =>
        person({ ...klang, doctor: 'นางสะกดต่าง ตัวอย่าง', moo, born: 2500 }),
      ),
      ...['นางสะกดต่าง  ตัวอย่าง', 'นาง สะกดต่าง ตัวอย่าง'].flatMap((doctor) =>
        ['9', '9'].map((moo) => person({ ...klang, doctor, moo, born: 2500 })),
      ),
    ]);

    for (const name of ['super', 'unit', 'staff', 'nobody', 'unscoped']) {
      const session = await createSession(env.DB, `care-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (who: string, query: string) =>
    app.request(
      `${ORIGIN}/api/ncds?${query}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } },
      env,
    );
  const load = async (who: string, query = 'budgetYear=2570&care=1') => {
    const res = await request(who, query);
    expect(res.status).toBe(200);
    return ncdsResponseSchema.parse(await res.json());
  };
  const loadCare = async (who: string, query?: string): Promise<NcdsCare> => {
    const { care } = await load(who, query);
    if (!care) throw new Error('Expected care counts');
    return care;
  };

  it('counts the people of a matched volunteer and names the village where most of them live', async () => {
    const care = await loadCare('super');
    expect(care.registryUpdatedAt).toBe('24/12/2569 03:20:11');
    expect(care.volunteers[0]).toEqual({
      village: { tambon: 'บ้านกลาง', villageNo: 9, villageName: 'บ้านวังดิน' },
      people: 4,
      aged35To59: 2,
      aged60Plus: 1,
      chronicDisease: 1,
      homebound: 0,
      oskMembers: 1,
    });
  });

  it('keeps one entry per record, empty for a volunteer who cannot be matched safely', async () => {
    const body = await load('super');
    expect(body.care?.volunteers).toHaveLength(body.records.length);
    expect(body.care?.volunteers.map((v) => v?.people ?? null)).toEqual([
      4,
      null,
      1,
      2,
      null,
      null,
      null,
    ]);
  });

  it('keeps volunteers of the same name in two units apart', async () => {
    const { volunteers } = await loadCare('super');
    expect(volunteers[2]).toMatchObject({ homebound: 1, oskMembers: 0, village: { villageNo: 3 } });
    expect(volunteers[3]).toMatchObject({ homebound: 1, oskMembers: 1, village: { villageNo: 2 } });
  });

  it('sums each unit and the district, with the volunteers who did the related item', async () => {
    const { totals, units } = await loadCare('super');
    expect(units).toEqual([
      {
        unitCode: '90001',
        volunteers: 3,
        unmatched: 1,
        people: 5,
        aged35To59: 2,
        aged60Plus: 2,
        chronicDisease: 1,
        homebound: 1,
        oskMembers: 1,
        adviceForChronicDisease: { volunteers: 1, done: 1 },
        homeVisitForHomebound: { volunteers: 1, done: 1 },
        oskBuiltWithMembers: { volunteers: 1, done: 0 },
      },
      {
        unitCode: '90002',
        volunteers: 3,
        unmatched: 2,
        people: 2,
        aged35To59: 0,
        aged60Plus: 2,
        chronicDisease: 0,
        homebound: 1,
        oskMembers: 1,
        adviceForChronicDisease: NO_RELATED,
        homeVisitForHomebound: { volunteers: 1, done: 0 },
        oskBuiltWithMembers: { volunteers: 1, done: 1 },
      },
      expect.objectContaining({ unitCode: '', volunteers: 1, unmatched: 1, people: 0 }),
    ]);
    expect(totals).toMatchObject({
      volunteers: 7,
      unmatched: 4,
      people: 7,
      homeVisitForHomebound: { volunteers: 2, done: 1 },
      oskBuiltWithMembers: { volunteers: 2, done: 1 },
    });
  });

  it('gives UNIT_ADMIN and STAFF their own units only, also when they ask for another', async () => {
    const unitAdmin = await loadCare('unit');
    expect(unitAdmin.units.map((u) => u.unitCode)).toEqual(['90001']);
    expect(unitAdmin.volunteers.map((v) => v?.people ?? null)).toEqual([4, null, 1]);
    const staff = await loadCare('staff');
    expect(staff.units.map((u) => u.unitCode)).toEqual(['90002']);

    const spoofed = await load('staff', 'budgetYear=2570&care=1&unit=90001');
    expect(spoofed).toMatchObject({ total: 0, care: null, careStatus: 'empty' });
    expect(await load('unscoped')).toMatchObject({ total: 0, care: null });
  });

  it('returns no counts, not zeros, when the registry has nobody in the user’s units', async () => {
    expect(await load('nobody')).toMatchObject({ care: null, careStatus: 'empty' });
  });

  it('keeps same-named volunteers unmatched when a tambon filter hides one of them', async () => {
    const filtered = await load(
      'super',
      `budgetYear=2568&care=1&tambon=${encodeURIComponent('บ้านหนุน')}`,
    );
    expect(filtered.total).toBe(1);
    expect(filtered.care?.volunteers).toEqual([null]);

    // The tambon scope of a unit user hides the other one too
    const scoped = await load('unit', 'budgetYear=2568&care=1');
    expect(scoped.total).toBe(2);
    expect(scoped.care?.volunteers[0]).toBeNull();
  });

  it('adds up different spellings of a name before it picks the main village', async () => {
    const { volunteers } = await loadCare('super', 'budgetYear=2568&care=1');
    expect(volunteers[2]).toMatchObject({ people: 7, village: { villageNo: 9 } });
  });

  it('accepts the largest unit filter', async () => {
    const units = Array.from({ length: 24 }, (_, i) => `&unit=8${String(i).padStart(4, '0')}`);
    const care = await loadCare('super', `budgetYear=2570&care=1&unit=90001${units.join('')}`);
    expect(care.units.map((u) => u.unitCode)).toEqual(['90001']);
  });

  it('ages people for the fiscal year on view', async () => {
    const { volunteers } = await loadCare('super', 'budgetYear=2569&care=1');
    // One year younger: born 2534 is 34 and born 2509 is 59
    expect(volunteers).toEqual([
      expect.objectContaining({ people: 4, aged35To59: 2, aged60Plus: 0 }),
    ]);
  });

  it('returns counts only, never a citizen or a registry field', async () => {
    for (const who of ['super', 'unit']) {
      const text = await (await request(who, 'budgetYear=2570&care=1')).text();
      expect(text).not.toMatch(/ประชากรสมมติ|ห้ามแสดง|99\/9|synthetic|X-XXXX|cid|doctor1/i);
    }
  });

  it('leaves the response as it was without care=1, and rejects a bad fiscal year', async () => {
    expect(await load('super', 'budgetYear=2570')).not.toHaveProperty('care');
    expect((await request('super', 'budgetYear=1999&care=1')).status).toBe(400);
  });

  it('still returns the NCDs rows when the registry cannot be read', async () => {
    await env.DB.prepare('ALTER TABLE personal_records RENAME TO personal_records_gone').run();
    try {
      const body = await load('super');
      expect(body.total).toBe(7);
      expect(body).toMatchObject({ care: null, careStatus: 'failed' });
    } finally {
      await env.DB.prepare('ALTER TABLE personal_records_gone RENAME TO personal_records').run();
    }
  });

  // Last, because it clears the registry
  it('says that the registry is empty, and still returns the NCDs rows', async () => {
    await env.DB.prepare('DELETE FROM personal_records').run();
    for (const [who, total] of [
      ['super', 7],
      ['unit', 3],
    ] as const) {
      expect(await load(who)).toMatchObject({ total, care: null, careStatus: 'empty' });
    }
  });
});
