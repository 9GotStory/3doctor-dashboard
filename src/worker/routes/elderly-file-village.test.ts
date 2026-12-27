import { env } from 'cloudflare:workers';
import {
  elderlyPeopleExportResponseSchema,
  elderlyPeopleResponseSchema,
  elderlySummaryResponseSchema,
  elderlyVolunteersResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { citizen, screened, syncedRun, waiting } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-28T09:00:00+07:00');
const KLANG = 'บ้านกลาง';
const NUN = 'บ้านหนุน';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-village' };

const VOLUNTEER = 'สมหญิง ตัวอย่าง';

/** A screened person whose row holds what the file says about the address. */
const fromFile = (
  unitCode: string,
  tambon: string,
  name: string,
  address: Record<string, string | number>,
) =>
  screened('2570', unitCode, tambon, `${name} ตัวอย่าง`, 2500, 0, VOLUNTEER, undefined, {
    ตำบล: tambon,
    'วัน/เดือน/ปี(เกิด)': '30-11-2500',
    เลขบัตรประชาชน: '12345678XXXXX',
    ...address,
  });
const inRegistry = (name: string, moo: string) =>
  citizen(`${name} ตัวอย่าง`, 2500, KLANG, moo, 'หญิง', 'กลุ่มติดสังคม');

describe('village and house number of screened people from the file (#186, ADR-0027)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const unit = env.DB.prepare(
      "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, ?, ?, ?, 'รพ.สต.', 1)",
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
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', KLANG, 'GA0090001'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', NUN, 'GA0090002'),
      village.bind('540602003', '54060203', '540602', KLANG, 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540602009', '54060209', '540602', KLANG, 9, 'บ้านวังดิน', '90001'),
      village.bind('540601002', '54060102', '540601', NUN, 2, 'บ้านหนุนใต้', '90002'),
      user.bind('vil-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('vil-unit@example.test', KLANG, '90001', 'UNIT_ADMIN'),
      user.bind('vil-staff@example.test', NUN, '90002', 'STAFF'),
      ...['2569', '2570'].flatMap((year) => [
        ...syncedRun(year, 'ELDERLY_OK'),
        ...syncedRun(year, 'ELDERLY_WAIT'),
      ]),

      // As the source writes the number: text with an apostrophe and a zero
      fromFile('90001', KLANG, 'ไม่มีในทะเบียน', { บ้านเลขที่: '12/3', หมู่ที่: "'09" }),
      fromFile('90001', KLANG, 'สองแหล่งต่างกัน', { บ้านเลขที่: '-', หมู่ที่: "'09" }),
      inRegistry('สองแหล่งต่างกัน', '3'),
      fromFile('90001', KLANG, 'ไฟล์ไม่ระบุหมู่', { บ้านเลขที่: 45, หมู่ที่: '-' }),
      inRegistry('ไฟล์ไม่ระบุหมู่', '3'),
      fromFile('90001', KLANG, 'ไม่รู้หมู่', {}),
      fromFile('90001', '', 'ไร้ตำบล', { บ้านเลขที่: '7', หมู่ที่: "'09" }),
      // Of the unit by its screener, in a village of another unit
      fromFile('90001', NUN, 'ต่างตำบล', { บ้านเลขที่: '8', หมู่ที่: "'02" }),
      fromFile('90002', NUN, 'หน่วยอื่น', { บ้านเลขที่: '99/1', หมู่ที่: "'02" }),
      waiting('2570', '90001', KLANG, 'รอ ตัวอย่าง', 70, "'09", VOLUNTEER),

      // Stored before the source rows were kept
      screened('2569', '90001', KLANG, 'สองแหล่งต่างกัน ตัวอย่าง', 2500, 0, VOLUNTEER),
      screened('2569', '90001', KLANG, 'ไม่มีในทะเบียน ตัวอย่าง', 2500, 0, VOLUNTEER),
      waiting('2569', '90001', KLANG, 'รอ ตัวอย่าง', 69, "'09", VOLUNTEER),
    ]);
    for (const name of ['super', 'unit', 'staff']) {
      const session = await createSession(env.DB, `vil-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const read = async (path: string, who: string, query = '', year = '2570'): Promise<unknown> => {
    const res = await app.request(
      `${ORIGIN}/api/elderly/${path}?budgetYear=${year}${query}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } },
      testEnv,
    );
    expect(res.status).toBe(200);
    return res.json();
  };
  const people = async (who: string, query?: string, year?: string) =>
    elderlyPeopleResponseSchema.strict().parse(await read('people', who, query, year));
  const exported = async (who: string, year?: string) =>
    elderlyPeopleExportResponseSchema.strict().parse(await read('people/export', who, '', year));
  const summary = async (who: string) =>
    elderlySummaryResponseSchema.strict().parse(await read('summary', who));
  const find = <T extends { name: string }>(records: T[], name: string) =>
    records.find((r) => r.name === `${name} ตัวอย่าง`);

  it.each([
    ['ไม่มีในทะเบียน', 9, 'บ้านวังดิน'],
    ['สองแหล่งต่างกัน', 9, 'บ้านวังดิน'],
    ['ไฟล์ไม่ระบุหมู่', 3, 'บ้านต้นผึ้ง'],
    ['ไม่รู้หมู่', null, ''],
    ['ไร้ตำบล', null, ''],
    ['ต่างตำบล', 2, 'บ้านหนุนใต้'],
  ])('places %s in หมู่ที่ %s', async (name, villageNo, villageName) => {
    const { records } = await people('unit');
    expect(find(records, name)).toMatchObject({ villageNo, villageName });
  });

  it('counts each village with the people that its list holds', async () => {
    for (const who of ['super', 'unit']) {
      const { units } = await summary(who);
      const own = units.find((u) => u.unitCode === '90001');
      expect(own?.villages).toMatchObject([
        { tambon: KLANG, villageNo: 3, screened: 1, waiting: 0 },
        { tambon: KLANG, villageNo: 9, screened: 2, waiting: 1 },
        { tambon: NUN, villageNo: 2, screened: 1, waiting: 0 },
      ]);
      expect(own?.withoutVillage).toMatchObject({ screened: 2, waiting: 0 });
      for (const v of own?.villages ?? []) {
        const { total } = await people(who, `&unit=90001&village=${v.tambon}|${v.villageNo}`);
        expect(total).toBe(v.screened + v.waiting);
      }
    }
  });

  it('takes the main village of an อสม. from the same villages', async () => {
    const { volunteers } = elderlyVolunteersResponseSchema
      .strict()
      .parse(await read('volunteers', 'unit'));
    expect(volunteers).toMatchObject([{ village: { tambon: KLANG, villageNo: 9 } }]);
  });

  it.each([
    ['ไม่มีในทะเบียน', '12/3'],
    ['สองแหล่งต่างกัน', '-'],
    ['ไฟล์ไม่ระบุหมู่', '45'],
    // The row of the file is here and says nothing
    ['ไม่รู้หมู่', ''],
    // Of the waiting list, whose rows the Excel file holds whole
    ['รอ', null],
  ])('gives the house number of %s as the file has it', async (name, houseNumber) => {
    expect(find((await people('unit')).records, name)).toMatchObject({ houseNumber });
    expect(find((await exported('unit')).records, name)).toMatchObject({ houseNumber });
  });

  it('has no house number for a year without source rows, and the village of the registry', async () => {
    const { records } = await people('unit', '', '2569');
    expect(find(records, 'สองแหล่งต่างกัน')).toMatchObject({ houseNumber: null, villageNo: 3 });
    expect(find(records, 'ไม่มีในทะเบียน')).toMatchObject({ houseNumber: null, villageNo: null });
  });

  it('never gives the birth date or the masked ID', async () => {
    for (const path of ['people', 'people/export', 'summary', 'volunteers', 'results']) {
      const body = JSON.stringify(await read(path, 'super'));
      expect(body, path).not.toContain('30-11-2500');
      expect(body, path).not.toContain('12345678');
    }
  });

  it('gives a unit user no row of another unit, also by its village', async () => {
    const own = await people('unit');
    expect(new Set(own.records.map((r) => r.unitCode))).toEqual(new Set(['90001']));
    expect((await people('unit', `&village=${NUN}|2`)).records.map((r) => r.name)).toEqual([
      'ต่างตำบล ตัวอย่าง',
    ]);
    const other = await people('staff');
    expect(other.records.map((r) => r.name)).toEqual(['หน่วยอื่น ตัวอย่าง']);
    expect((await people('staff', `&village=${KLANG}|9`)).total).toBe(0);
    const { units } = await summary('staff');
    expect(units.map((u) => u.unitCode)).toEqual(['90002']);
  });
});
