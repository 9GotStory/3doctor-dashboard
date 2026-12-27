import { env } from 'cloudflare:workers';
import { RESPONSE_COLUMNS, type GenericRecord } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { screened, syncedRun } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const YEAR = '2570';
const TAMBON = 'บ้านกลาง';
const UNIT = '90001';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-columns' };

const NEW_COLUMN = 'คอลัมน์ที่ต้นทางเพิ่ม';
const NEW_VALUE = 'ค่าที่ยังไม่มีใครตัดสินใจ';
/** Stored in both elderly lists since #184, and read only to match people (ADR-0029). */
const MASKED_ID = '12345678XXXXX';
const ROLE_NAMES = ['SUPER_ADMIN', 'ADMIN', 'UNIT_ADMIN', 'STAFF'];

// Every column of the source files, in their order, with synthetic values
const NCDS_ROW = {
  ลำดับ: 1,
  คำนำหน้า: 'นาง',
  'ชื่อ-นามสกุล': 'สมหญิง ตัวอย่าง',
  จังหวัด: 'แพร่',
  อำเภอ: 'สอง',
  ตำบล: TAMBON,
  สังกัดหน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
  'กลุ่มบัญชี อสม.': 'กลุ่มตัวอย่าง',
  สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
  'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป': 'ดำเนินการสำเร็จ (3 คน)',
  สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ: 'ยังไม่ดำเนินการ',
  'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)': 'ยังไม่ดำเนินการ',
  สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่: 'ยังไม่ดำเนินการ',
  'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน': 'ยังไม่ดำเนินการ',
};
const CARB_ROW = {
  ลำดับ: 1,
  คำนำหน้า: 'นาง',
  'ชื่อ-นามสกุล': 'สมหญิง ตัวอย่าง',
  จังหวัด: 'แพร่',
  อำเภอ: 'สอง',
  ตำบล: TAMBON,
  สังกัดหน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
  สถานะนับคาร์บตนเอง: 'ดำเนินการสำเร็จ',
  สถานะนับคาร์บประชาชน: 'ยังไม่ดำเนินการ',
};
const WAIT_ROW = {
  ลำดับ: 1,
  คำนำหน้า: 'นาย',
  'ชื่อ-นามสกุล': 'รอหนึ่ง ตัวอย่าง',
  'อายุ (ปี)': 71,
  บ้านเลขที่: '99/9',
  หมู่ที่: '3',
  ตำบล: TAMBON,
  อำเภอ: 'สอง',
  จังหวัด: 'แพร่',
  'อสม.รับผิดชอบ': 'สมหญิง ตัวอย่าง',
};
/** What the Worker adds to a row of the waiting list from its own area data. */
const WAIT_ADDED = { unit_code: UNIT, หน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง', ชื่อหมู่บ้าน: 'บ้านต้นผึ้ง' };

/** Every endpoint that reads the report files. */
const ENDPOINTS = [
  'tambons',
  'dashboard/units',
  'dashboard/overview',
  'dashboard/volunteers-started',
  `dashboard/unit-volunteers?unit=${UNIT}`,
  `dashboard/unit-detail?unit=${UNIT}`,
  'dashboard/trends',
  'ncds',
  'ncds?care=1',
  'ncds/last-year',
  'carb/summary',
  'elderly',
  'elderly/screened',
  'elderly/wait',
  'elderly/wait?sort=name_asc',
  'elderly/action-plan',
  'elderly/summary',
  'elderly/results',
  'elderly/volunteers',
  'elderly/screeners',
  'elderly/people',
  'elderly/people/export',
];

it('lists the columns that someone decided on (#181, #186)', () => {
  expect(RESPONSE_COLUMNS.ELDERLY_WAIT).toEqual(Object.keys(WAIT_ROW));
  expect(RESPONSE_COLUMNS.NCDS).toEqual(Object.keys(NCDS_ROW));
  expect(RESPONSE_COLUMNS.ELDERLY_OK).toEqual(['บ้านเลขที่', 'หมู่ที่']);
  expect(Object.keys(RESPONSE_COLUMNS)).toHaveLength(3);
});

describe('columns that a response may carry (#181, ADR-0027)', () => {
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const row = (table: string, runId: string, index: number, record: object) =>
      env.DB.prepare(
        `INSERT INTO ${table} (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(YEAR, runId, index, TAMBON, UNIT, JSON.stringify(record));
    const user = env.DB.prepare(
      'INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES (?, ?, ?, ?, 1)',
    );
    const added = { [NEW_COLUMN]: NEW_VALUE };
    const addedElderly = { ...added, เลขบัตรประชาชน: MASKED_ID };

    await env.DB.batch([
      ...[
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
        'personal_records',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(
        "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, 'รพ.สต.ตัวอย่างหนึ่ง', ?, 'GA0090001', 'รพ.สต.', 1)",
      ).bind(UNIT, TAMBON),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602003', '54060203', '540602', ?, 3, 'บ้านต้นผึ้ง', ?, 1, 1)",
      ).bind(TAMBON, UNIT),
      ...ROLE_NAMES.map((role) => {
        const isDistrict = role === 'SUPER_ADMIN' || role === 'ADMIN';
        return user.bind(
          `columns-${role}@example.test`,
          isDistrict ? '' : TAMBON,
          isDistrict ? '' : UNIT,
          role,
        );
      }),
      ...syncedRun(YEAR, 'NCDS'),
      ...syncedRun(YEAR, 'CARB'),
      ...syncedRun(YEAR, 'ELDERLY_WAIT'),
      ...syncedRun(YEAR, 'ELDERLY_OK'),
      row('ncds_records', `NCDS-${YEAR}`, 0, { ...NCDS_ROW, ...added }),
      // The source left most columns out of this row
      row('ncds_records', `NCDS-${YEAR}`, 1, { 'ชื่อ-นามสกุล': 'สั้น ตัวอย่าง', ...added }),
      row('carb_records', `CARB-${YEAR}`, 0, { ...CARB_ROW, ...added }),
      row('elderly_wait_records', `ELDERLY_WAIT-${YEAR}`, 0, { ...WAIT_ROW, ...addedElderly }),
      row('elderly_wait_records', `ELDERLY_WAIT-${YEAR}`, 1, {
        'ชื่อ-นามสกุล': 'รอสอง ตัวอย่าง',
        ...addedElderly,
      }),
      screened(YEAR, UNIT, TAMBON, 'หนึ่ง ตัวอย่าง', 2500, 1, 'สมหญิง ตัวอย่าง'),
      env.DB.prepare('UPDATE elderly_ok_records SET record_json = ?').bind(
        JSON.stringify(addedElderly),
      ),
    ]);

    for (const role of ROLE_NAMES) {
      const session = await createSession(env.DB, `columns-${role}@example.test`, NOW);
      cookies[role] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const read = async (role: string, endpoint: string) => {
    const url = new URL(`${ORIGIN}/api/${endpoint}`);
    url.searchParams.set('budgetYear', YEAR);
    const res = await app.request(
      url.toString(),
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[role]}` } },
      testEnv,
    );
    expect(res.status, endpoint).toBe(200);
    return res.text();
  };
  const readRows = async <T = GenericRecord>(role: string, endpoint: string) =>
    (JSON.parse(await read(role, endpoint)) as { records: T[] }).records;

  describe.each(ROLE_NAMES)('%s', (role) => {
    it('gets the NCDs rows with the columns of the source file only', async () => {
      const [full, short] = await readRows(role, 'ncds');
      expect(full).toEqual({ ...NCDS_ROW, unit_code: UNIT });
      expect(short).toEqual({ 'ชื่อ-นามสกุล': 'สั้น ตัวอย่าง', unit_code: UNIT });
    });

    // The work sheets read this endpoint too, and take the order of their columns from it
    it('gets the waiting list with the columns of the source file only, in their order', async () => {
      for (const endpoint of ['elderly/wait', 'elderly/wait?sort=name_asc']) {
        const rows = await readRows(role, endpoint);
        const full = rows.find((r) => r['ชื่อ-นามสกุล'] === WAIT_ROW['ชื่อ-นามสกุล']);
        expect(full).toEqual({ ...WAIT_ROW, ...WAIT_ADDED });
        expect(Object.keys(full ?? {}).slice(0, 10)).toEqual(Object.keys(WAIT_ROW));
        expect(rows.find((r) => r['ชื่อ-นามสกุล'] === 'รอสอง ตัวอย่าง')).toEqual({
          'ชื่อ-นามสกุล': 'รอสอง ตัวอย่าง',
          unit_code: UNIT,
          หน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
        });
      }
    });

    it('gets the list of people for its Excel file with the same columns', async () => {
      const people = await readRows<{ name: string; source: GenericRecord | null }>(
        role,
        'elderly/people/export',
      );
      const sourceOf = (name: string) => people.find((person) => person.name === name)?.source;
      expect(sourceOf('รอหนึ่ง ตัวอย่าง')).toEqual({ ...WAIT_ROW, ...WAIT_ADDED });
      expect(sourceOf('รอสอง ตัวอย่าง')).toEqual({
        'ชื่อ-นามสกุล': 'รอสอง ตัวอย่าง',
        unit_code: UNIT,
        หน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
      });
      expect(sourceOf('หนึ่ง ตัวอย่าง')).toBeNull();
    });

    it.each(ENDPOINTS)('never gets a column that nobody decided on from %s', async (endpoint) => {
      const body = await read(role, endpoint);
      expect(body).not.toContain(NEW_COLUMN);
      expect(body).not.toContain(NEW_VALUE);
      expect(body).not.toContain('เลขบัตรประชาชน');
      expect(body).not.toContain('12345678');
    });
  });

  it('does not find a person by the value of such a column', async () => {
    const search = (text: string) =>
      readRows('SUPER_ADMIN', `elderly/wait?search=${encodeURIComponent(text)}`);
    expect(await search('รอหนึ่ง')).toHaveLength(1);
    expect(await search(NEW_VALUE)).toHaveLength(0);
    expect(await search('12345678')).toHaveLength(0);
    const people = await read('SUPER_ADMIN', 'elderly/people?search=12345678');
    expect((JSON.parse(people) as { total: number }).total).toBe(0);
  });
});
