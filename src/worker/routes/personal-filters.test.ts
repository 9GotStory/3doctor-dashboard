import { env } from 'cloudflare:workers';
import {
  personalAnalyticsResponseSchema,
  personalDetailResponseSchema,
  personalListResponseSchema,
  personalSummaryResponseSchema,
  ROLES,
  UNASSIGNED_HOSPCODE_FILTER,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { computeVolunteerKey, importVolunteerHmacKey } from '../repositories/personal-filters';
import { createSession, LOCAL_HTTP_SESSION_COOKIE_NAME } from '../services/session';

const NOW_MS = Date.UTC(2026, 11, 26, 3, 0, 0);
const PII_KEY = '01'.repeat(32);
const TAMBON = 'บ้านกลาง';
const OTHER_TAMBON = 'หัวเมือง';

const app = createApp({ now: () => NOW_MS });
const testEnv = { ...env, PERSONAL_PII_KEY: PII_KEY };

interface Person {
  hospcode?: string;
  tambon?: string;
  moo?: string;
  address?: string;
  born?: string;
  group?: string;
  osk?: string;
  telephone?: string;
  doctor1?: string;
  active?: number;
  pending?: boolean;
}

/** Everybody is an adult with a unit code, a phone number and a house of their own, unless told otherwise. */
async function addPeople(people: Record<string, Person>) {
  let house = 100;
  await env.DB.batch(
    Object.entries(people).map(([id, p]) =>
      env.DB.prepare(
        `INSERT INTO personal_records (
           personal_id, cid_masked, hospcode, prefix, first_name, last_name, tambon, moo, address,
           birth_year_be, elderly_group, osk_status, telephone, doctor1_name, is_active, detail_synced_at
         ) VALUES (?, '1-1111-1111X-XX-X', ?, 'นาย', 'ทดสอบ', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id,
        p.hospcode ?? 'GA0000588',
        `สมมุติ${id}`,
        p.tambon ?? TAMBON,
        p.moo ?? '01',
        p.address ?? String(house++),
        p.born ?? '2520',
        p.group ?? '',
        p.osk ?? 'ไม่เป็นสมาชิก',
        p.telephone ?? '0812345678',
        p.doctor1 ?? 'นางอสม ตัวอย่าง',
        p.active ?? 1,
        p.pending ? null : '2026-12-23T01:00:00Z',
      ),
    ),
  );
}

async function cookieFor(role: string) {
  const email = `${role.toLowerCase()}@example.test`;
  await env.DB.prepare(
    'INSERT OR REPLACE INTO users (email, tambon, role, active) VALUES (?, ?, ?, 1)',
  )
    .bind(email, '', role)
    .run();
  const { rawToken } = await createSession(env.DB, email, NOW_MS);
  return `${LOCAL_HTTP_SESSION_COOKIE_NAME}=${rawToken}`;
}

let adminCookie: string;

const get = (path: string, cookie = adminCookie) =>
  app.request(path, { headers: { Cookie: cookie } }, testEnv);

async function list(filters: Record<string, string>) {
  const res = await get(`/api/personal?${new URLSearchParams(filters).toString()}`);
  expect(res.status).toBe(200);
  return personalListResponseSchema.parse(await res.json());
}

/** The people a filter finds. The total always has to agree with them. */
async function idsOf(filters: Record<string, string>) {
  const { records, total } = await list(filters);
  expect(total).toBe(records.length);
  return records.map((r) => r.personalId).sort();
}

const statusOf = async (filters: Record<string, string>) =>
  (await get(`/api/personal?${new URLSearchParams(filters).toString()}`)).status;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM personal_records'),
    env.DB.prepare('DELETE FROM villages'),
    env.DB.prepare('DELETE FROM units'),
    env.DB.prepare(
      "UPDATE personal_sync_meta SET last_list_sync_at = '20/12/2569 08:00:00' WHERE id = 1",
    ),
    env.DB.prepare(
      `INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES
         ('00588', 'หน่วยหนึ่ง', '${TAMBON}', 'GA0000588', 'รพ.สต.', 1),
         ('00589', 'หน่วยสอง', '${TAMBON}', 'GA0000589', 'รพ.สต.', 1),
         ('00590', 'หน่วยที่ไม่มีรหัส', '${OTHER_TAMBON}', '', 'รพ.สต.', 1),
         ('00591', 'หน่วยที่ปิดแล้ว', '${OTHER_TAMBON}', 'GA0000591', 'รพ.สต.', 0),
         ('00500', 'สำนักงานสาธารณสุขอำเภอตัวอย่าง', '${TAMBON}', 'GA0000500', 'สำนักงานสาธารณสุขอำเภอ', 1)`,
    ),
    env.DB.prepare(
      `INSERT INTO villages (code, subdistrict_code, tambon, village_no, name_th, unit_code, active) VALUES
         ('54060201', '540602', '${TAMBON}', 1, 'บ้านหนึ่ง', '00588', 1),
         ('54060202', '540602', '${TAMBON}', 2, 'บ้านสอง', '00589', 1),
         ('54060203', '540602', '${TAMBON}', 3, 'บ้านสาม', '', 1),
         ('54060204', '540602', '${TAMBON}', 4, 'บ้านสี่', '00500', 1),
         ('54060501', '540605', '${OTHER_TAMBON}', 1, 'บ้านห้า', '00590', 1),
         ('54060502', '540605', '${OTHER_TAMBON}', 2, 'บ้านหก', '00591', 1)`,
    ),
  ]);
  adminCookie = await cookieFor(ROLES.ADMIN);
});

describe('service unit of a person in the registry (ADR-0021)', () => {
  beforeEach(() =>
    addPeople({
      '1': { hospcode: 'GA0000588', moo: '01' },
      '2': { hospcode: '', moo: '2' },
      '3': { hospcode: 'GA0000588', moo: '02' },
      '4': { hospcode: 'GA0000588', moo: '03' },
      '5': { hospcode: '', moo: '09' },
      '6': { hospcode: 'GA0000500', moo: '04' },
      '7': { hospcode: '', moo: '', pending: true },
      '8': { hospcode: '', tambon: OTHER_TAMBON, moo: '01' },
      '9': { hospcode: 'GA0000999', moo: '01' },
      '10': { hospcode: 'GA0000591', tambon: OTHER_TAMBON, moo: '02' },
    }),
  );

  it('lets the village decide, and the unit code only where the village has no unit', async () => {
    const { records } = await list({});
    const unitOf = Object.fromEntries(records.map((r) => [r.personalId, r.unitKey]));

    expect(unitOf).toEqual({
      '1': 'GA0000588',
      '2': 'GA0000589',
      '3': 'GA0000589',
      '4': 'GA0000588',
      '5': '',
      '6': '',
      '7': '',
      '8': '00590',
      '9': 'GA0000588',
      '10': '',
    });
  });

  it('says when the village gave the unit because the registry has no code', async () => {
    const { records } = await list({});
    const byVillage = records.filter((r) => r.unitFromVillage).map((r) => r.personalId);

    expect(byVillage.sort()).toEqual(['2', '8']);
    expect(records.find((r) => r.personalId === '3')).toMatchObject({
      hospcode: 'GA0000588',
      unitName: 'หน่วยสอง',
    });
  });

  it('filters by the resolved unit, and links with a unit code still work', async () => {
    expect(await idsOf({ hospcode: 'GA0000588' })).toEqual(['1', '4', '9']);
    expect(await idsOf({ hospcode: 'GA0000589' })).toEqual(['2', '3']);
    expect(await idsOf({ hospcode: '00590' })).toEqual(['8']);
    expect(await idsOf({ hospcode: UNASSIGNED_HOSPCODE_FILTER })).toEqual(['10', '5', '6', '7']);
    // A code that no unit has: the people who carry it
    expect(await idsOf({ hospcode: 'GA0000999' })).toEqual(['9']);
    expect(await idsOf({ hospcode: 'GA0000000' })).toEqual([]);
  });

  it('takes the code of a unit as it is written', async () => {
    await env.DB.prepare("UPDATE units SET code = 'huamuang-1' WHERE code = '00590'").run();
    await env.DB.prepare(
      "UPDATE villages SET unit_code = 'huamuang-1' WHERE unit_code = '00590'",
    ).run();

    expect(await idsOf({ hospcode: 'huamuang-1' })).toEqual(['8']);
    expect(await idsOf({ hospcode: 'ga0000589' })).toEqual(['2', '3']);
  });

  it('counts everybody once in the summary, with the totals of the lists', async () => {
    const summary = personalSummaryResponseSchema.parse(
      await (await get('/api/personal/summary')).json(),
    );

    expect(summary.hospcodes).toEqual([
      { hospcode: 'GA0000588', unitName: 'หน่วยหนึ่ง', count: 3 },
      { hospcode: 'GA0000589', unitName: 'หน่วยสอง', count: 2 },
      { hospcode: '00590', unitName: 'หน่วยที่ไม่มีรหัส', count: 1 },
    ]);
    expect(summary.unassignedHospcodeCount).toBe(4);
  });

  it('groups the analytics by the resolved unit, with everybody else in the last row', async () => {
    const { byUnit, byTambon, totals } = personalAnalyticsResponseSchema.parse(
      await (await get('/api/personal/analytics')).json(),
    );

    expect(byUnit.map((u) => [u.key, u.total])).toEqual([
      ['GA0000588', 3],
      ['GA0000589', 2],
      ['00590', 1],
      [UNASSIGNED_HOSPCODE_FILTER, 3],
    ]);
    expect(byUnit.at(-1)).toMatchObject({ isUnassigned: true, label: 'ยังระบุหน่วยบริการไม่ได้' });
    expect(byTambon.map((t) => [t.key, t.total])).toEqual([
      [TAMBON, 7],
      [OTHER_TAMBON, 2],
    ]);
    expect(totals).toMatchObject({ activeTotal: 10, detailSyncedTotal: 9, detailPendingTotal: 1 });
    for (const unit of byUnit) {
      expect((await list({ hospcode: unit.key, detailState: 'synced' })).total).toBe(unit.total);
    }
  });

  it('shows the resolved unit in the detail', async () => {
    const detailOf = async (id: string) =>
      personalDetailResponseSchema.parse(await (await get(`/api/personal/${id}`)).json());

    expect(await detailOf('2')).toMatchObject({
      hospcode: '',
      unitKey: 'GA0000589',
      unitName: 'หน่วยสอง',
      unitFromVillage: true,
    });
    expect(await detailOf('5')).toMatchObject({
      unitKey: '',
      unitName: '',
      unitFromVillage: false,
    });
  });
});

describe('filters of GET /api/personal (ADR-0021)', () => {
  it('finds the people of one village', async () => {
    await addPeople({
      '1': { moo: '01' },
      '2': { moo: '1' },
      '3': { moo: '02' },
      '4': { tambon: OTHER_TAMBON, moo: '01' },
      '5': { moo: '09' },
    });

    expect(await idsOf({ village: `${TAMBON}|1` })).toEqual(['1', '2']);
    // A village that is not in the master data is still a place to look at
    expect(await idsOf({ village: `${TAMBON}|9` })).toEqual(['5']);
    expect(await idsOf({ village: `${TAMBON}|8` })).toEqual([]);
  });

  it('takes the age from the year of the latest list sync', async () => {
    await addPeople({
      a14: { born: '2555' },
      a15: { born: '2554' },
      a59: { born: '2510' },
      a60: { born: '2509' },
      a64: { born: '2505' },
      a65: { born: '2504' },
      a79: { born: '2490' },
      a80: { born: '2489' },
      next: { born: '2570' },
      none: { born: '' },
      zero: { born: '0' },
    });

    expect(await idsOf({ ageBand: '0-14' })).toEqual(['a14']);
    expect(await idsOf({ ageBand: '15-59' })).toEqual(['a15', 'a59']);
    expect(await idsOf({ ageBand: '60-up' })).toEqual(['a60', 'a64', 'a65', 'a79', 'a80']);
    expect(await idsOf({ ageBand: '60-64' })).toEqual(['a60', 'a64']);
    expect(await idsOf({ ageBand: '65-79' })).toEqual(['a65', 'a79']);
    expect(await idsOf({ ageBand: '80-up' })).toEqual(['a80']);

    // A list that was fetched before New Year keeps its ages, whatever the clock says
    await env.DB.prepare(
      "UPDATE personal_sync_meta SET last_list_sync_at = '03/01/2570 08:00:00' WHERE id = 1",
    ).run();
    expect(await idsOf({ ageBand: '0-14' })).toEqual(['next']);
    expect(await idsOf({ ageBand: '80-up' })).toEqual(['a79', 'a80']);
  });

  it('uses the current year while no list sync is on record', async () => {
    await addPeople({ '1': { born: '2489' }, '2': { born: '2490' } });
    await env.DB.prepare(
      "UPDATE personal_sync_meta SET last_list_sync_at = '-' WHERE id = 1",
    ).run();

    expect(await idsOf({ ageBand: '80-up' })).toEqual(['1']);
  });

  it('finds homebound or bedridden people, and people aged 60 and over without a group', async () => {
    await addPeople({
      home: { born: '2480', group: 'กลุ่มติดบ้าน' },
      bed: { born: '2520', group: 'กลุ่มติดเตียง' },
      social: { born: '2480', group: 'กลุ่มติดสังคม' },
      blank: { born: '2480' },
      unspecified: { born: '2509', group: 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ' },
      young: { born: '2510', group: 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ' },
      waiting: { born: '2480', pending: true },
    });

    expect(await idsOf({ elderlyGroup: 'homebound_or_bedridden' })).toEqual(['bed', 'home']);
    expect(await idsOf({ elderlyGroup: 'aged60_without_group' })).toEqual(['blank', 'unspecified']);
    expect(await idsOf({ elderlyGroup: 'กลุ่มติดสังคม' })).toEqual(['social']);
  });

  it('finds people who live alone according to the registry', async () => {
    await addPeople({
      alone: { address: '10/1' },
      sameNumberOtherVillage: { address: '10/1', moo: '02' },
      sameNumberOtherTambon: { address: '10/1', tambon: OTHER_TAMBON },
      pairA: { address: '20' },
      pairB: { address: ' 20 ', moo: '1' },
      left: { address: '30' },
      goneFrom30: { address: '30', active: 0 },
      goneAlone: { address: '31', active: 0 },
      blank: { address: ' ' },
      dummy0: { address: '0' },
      withWaiting: { address: '50' },
      waiting: { address: '50', pending: true },
      dummy999: { address: '999' },
      noVillage: { address: '40', moo: '' },
    });

    const alone = ['alone', 'left', 'sameNumberOtherTambon', 'sameNumberOtherVillage'];
    expect(await idsOf({ livingAlone: '1' })).toEqual(alone);
    expect(await idsOf({ livingAlone: '1', activeState: 'all' })).toEqual(alone);
    expect(await idsOf({ livingAlone: '1', activeState: 'inactive' })).toEqual([]);
  });

  it('finds the homes of homebound people without an อสค. member', async () => {
    await addPeople({
      without: { address: '1', group: 'กลุ่มติดเตียง' },
      relative: { address: '1' },
      goneMember: { address: '1', osk: 'เป็นสมาชิก', active: 0 },
      covered: { address: '2', group: 'กลุ่มติดบ้าน' },
      member: { address: '2', osk: 'เป็นสมาชิก' },
      fitWithout: { address: '3', group: 'กลุ่มติดสังคม' },
      dummy: { address: '999', group: 'กลุ่มติดเตียง' },
    });

    expect(await idsOf({ homeWithoutOsk: '1' })).toEqual(['relative', 'without']);
    expect(await idsOf({ homeWithoutOsk: '1', elderlyGroup: 'homebound_or_bedridden' })).toEqual([
      'without',
    ]);
  });

  it('finds people without a usable phone number', async () => {
    await addPeople({
      ok: { telephone: '0812345678' },
      dashes: { telephone: '081-234 5678' },
      blank: { telephone: '' },
      short: { telephone: '081234567' },
      long: { telephone: '08123456789' },
      noZero: { telephone: '8812345678' },
      text: { telephone: '08x2345678' },
      pending: { telephone: '', pending: true },
    });

    expect(await idsOf({ noPhone: '1' })).toEqual(['blank', 'long', 'noZero', 'short', 'text']);
  });

  it('finds people without a unit code in the registry', async () => {
    await addPeople({
      coded: {},
      blankInVillage: { hospcode: '' },
      blankElsewhere: { hospcode: '', moo: '09' },
      pending: { hospcode: '', pending: true },
    });

    expect(await idsOf({ noHospcode: '1' })).toEqual(['blankElsewhere', 'blankInVillage']);
    expect(await idsOf({ noHospcode: '1', hospcode: 'GA0000588' })).toEqual(['blankInVillage']);
  });

  it('finds the people of one volunteer by an opaque key', async () => {
    await addPeople({
      '1': { doctor1: 'นางอสม ตัวอย่าง' },
      '2': { doctor1: 'นางอสม  ตัวอย่าง ', moo: '02' },
      '3': { doctor1: 'นางอสม ตัวอย่าง', tambon: OTHER_TAMBON },
      '4': { doctor1: 'นายอสม ตัวอย่าง' },
      '5': { doctor1: '' },
    });
    const hmacKey = await importVolunteerHmacKey(PII_KEY);
    const volunteer = await computeVolunteerKey(TAMBON, 'นางอสม ตัวอย่าง', hmacKey);

    expect(volunteer).toMatch(/^[0-9a-f]{32}$/);
    expect(await idsOf({ volunteer })).toEqual(['1', '2']);
    expect(await idsOf({ volunteer, village: `${TAMBON}|2` })).toEqual(['2']);
    expect(await idsOf({ volunteer: '0'.repeat(32) })).toEqual([]);
    // Nobody is the volunteer of people without one
    expect(await idsOf({ volunteer: await computeVolunteerKey(TAMBON, '', hmacKey) })).toEqual([]);
  });

  it('combines filters, and keeps to them on every page', async () => {
    await addPeople({
      ...Object.fromEntries(
        Array.from({ length: 60 }, (_, i) => [`old${i}`, { born: '2480', moo: '02' }]),
      ),
      young: { moo: '02' },
      shared: { born: '2480', moo: '02', address: '5' },
      sharing: { born: '2480', moo: '02', address: '5' },
      elsewhere: { born: '2480', moo: '01' },
    });
    const filters = { ageBand: '80-up', livingAlone: '1', hospcode: 'GA0000589' };

    const first = await list(filters);
    const second = await list({ ...filters, page: '2' });
    expect([first.total, first.records.length, second.records.length]).toEqual([60, 50, 10]);
    const seen = [...first.records, ...second.records].map((r) => r.personalId);
    expect(new Set(seen).size).toBe(60);
    expect(seen.every((id) => id.startsWith('old'))).toBe(true);
  });

  it.each<Record<string, string>>([
    { tambon: 'ไม่มีตำบลนี้' },
    { status: 'ไม่มีสถานะนี้' },
    { oskStatus: 'xyz' },
    { disease: 'xyz' },
    { hospcode: ' ' },
  ])('finds nobody with %o', async (filters) => {
    await addPeople({ '1': {} });
    expect(await idsOf(filters)).toEqual([]);
  });

  it.each<Record<string, string>>([
    { village: 'ไม่มีเลขหมู่' },
    { village: `${TAMBON}|0` },
    { ageBand: '60' },
    { elderlyGroup: 'homebound' },
    { livingAlone: 'true' },
    { livingAlone: ' ' },
    { ageBand: ' ' },
    { homeWithoutOsk: '0' },
    { noPhone: 'yes' },
    { noHospcode: '2' },
    { volunteer: 'นางอสม ตัวอย่าง' },
  ])('refuses %o', async (filters) => {
    expect(await statusOf(filters)).toBe(400);
  });
});

it('keeps every registry route closed to unit users', async () => {
  await addPeople({ '1': {} });
  for (const role of [ROLES.STAFF, ROLES.UNIT_ADMIN]) {
    const cookie = await cookieFor(role);
    for (const path of ['', '/summary', '/analytics', '/1', '?livingAlone=1', '?ageBand=60']) {
      expect((await get(`/api/personal${path}`, cookie)).status, `${role} ${path}`).toBe(403);
    }
  }
});
