import { env } from 'cloudflare:workers';
import { elderlyPeopleResponseSchema, elderlySummaryResponseSchema } from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { citizen, screened, syncedRun, waiting } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-28T09:00:00+07:00');
const KLANG = 'บ้านกลาง';
const UNIT = '90001';
const VOLUNTEER = 'สมหญิง ตัวอย่าง';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-matching' };

/** Synthetic: the 8 digits of one person and of another, as the lists and the registry show them. */
const ID_A = '11111111XXXXX';
const ID_B = '22222222XXXXX';
const REGISTRY_A = '1-1111-1111X-XX-X';
const REGISTRY_B = '2-2222-2222X-XX-X';

/** What the file says about a person. A blank ID or date: the file does not say. */
interface Said {
  id?: string;
  /** With the year, as the file writes it. */
  born?: string;
  year?: number;
}

const sourceOf = ({ id, born }: Said) => ({
  ...(id !== undefined && { เลขบัตรประชาชน: id }),
  ...(born !== undefined && { 'วัน/เดือน/ปี(เกิด)': born }),
});

/** Of the year before; the number of dimensions at risk tells which row was found. */
const before = (name: string, risks: number, said: Said = {}) =>
  screened(
    '2569',
    UNIT,
    KLANG,
    `${name} ตัวอย่าง`,
    said.year ?? 2500,
    risks,
    VOLUNTEER,
    undefined,
    sourceOf(said),
  );

const now = (name: string, said: Said = {}, houseNumber = '1') =>
  screened('2570', UNIT, KLANG, `${name} ตัวอย่าง`, said.year ?? 2500, 0, VOLUNTEER, undefined, {
    ...sourceOf(said),
    บ้านเลขที่: houseNumber,
  });

/** Born in 2500 by their age, and without a birth date, as the list has it. */
const waits = (name: string, id?: string) =>
  waiting('2570', UNIT, KLANG, `${name} ตัวอย่าง`, 69, '3', VOLUNTEER, sourceOf({ id }));

const inRegistry = (
  name: string,
  group: 'กลุ่มติดบ้าน' | 'กลุ่มติดเตียง',
  shown: Parameters<typeof citizen>[6] = {},
  year: number | '' = 2500,
) => citizen(`${name} ตัวอย่าง`, year, KLANG, '3', 'หญิง', group, shown);

describe('the same person by the 8 digits and the birth date (#220, ADR-0029)', () => {
  let cookie = '';

  beforeAll(async () => {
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
        "INSERT INTO units (code, name, tambon, hospcode9, service_type, active) VALUES (?, 'รพ.สต.ตัวอย่างหนึ่ง', ?, 'GA0090001', 'รพ.สต.', 1)",
      ).bind(UNIT, KLANG),
      env.DB.prepare(
        "INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES ('540602003', '54060203', '540602', ?, 3, 'บ้านต้นผึ้ง', ?, 1, 1)",
      ).bind(KLANG, UNIT),
      env.DB.prepare(
        "INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES ('mat-super@example.test', '', '', 'SUPER_ADMIN', 1)",
      ),
      ...['2569', '2570'].flatMap((year) => [
        ...syncedRun(year, 'ELDERLY_OK'),
        ...syncedRun(year, 'ELDERLY_WAIT'),
      ]),

      // Against the year before
      now('เลขต่าง', { id: ID_A }),
      before('เลขต่าง', 1, { id: ID_B }),
      now('เลขแยกคน', { id: ID_A }),
      before('เลขแยกคน', 1, { id: ID_A }),
      before('เลขแยกคน', 3, { id: ID_B }),
      now('ปีก่อนไม่มีเลข', { id: ID_A }),
      before('ปีก่อนไม่มีเลข', 2),
      now('ปีนี้ไม่มีเลข'),
      before('ปีนี้ไม่มีเลข', 2, { id: ID_A }),
      now('วันเกิดตรง', { born: '30-11-2500' }),
      before('วันเกิดตรง', 1, { born: '30-11-2500' }),
      before('วันเกิดตรง', 3, { born: '01-02-2500' }),
      now('วันเกิดคนละแบบ', { born: '05/01/2500' }),
      before('วันเกิดคนละแบบ', 1, { born: '1957-01-05T00:00:00.000Z' }),
      before('วันเกิดคนละแบบ', 3, { born: '01-05-2500' }),
      now('ปีเกิดตรง', { born: '30-11-2500' }),
      before('ปีเกิดตรง', 1, { born: '01-02-2500' }),
      before('ปีเกิดตรง', 3, { born: '30-11-2501', year: 2501 }),
      now('ห่างหนึ่งปี', { id: ID_A, born: '30-11-2500' }),
      before('ห่างหนึ่งปี', 2, { id: ID_A, born: '30-11-2501', year: 2501 }),
      now('เลขตรงแต่ห่างสองปี', { id: ID_A }),
      before('เลขตรงแต่ห่างสองปี', 2, { id: ID_A, year: 2502 }),
      waits('รอเลขแยกคน', ID_A),
      before('รอเลขแยกคน', 1, { id: ID_A, born: '30-11-2500' }),
      before('รอเลขแยกคน', 3, { id: ID_B, born: '30-11-2500' }),
      waits('รอเทียบปี'),
      before('รอเทียบปี', 1, { born: '30-11-2500' }),
      before('รอเทียบปี', 3, { born: '30-11-2499', year: 2499 }),
      now('ยังเข้ากันสองคน', { id: ID_A }),
      before('ยังเข้ากันสองคน', 1, { id: ID_A }),
      before('ยังเข้ากันสองคน', 3),

      // Against the registry
      now('ทะเบียนเลขต่าง', { id: ID_A }),
      inRegistry('ทะเบียนเลขต่าง', 'กลุ่มติดเตียง', { id: REGISTRY_B }),
      waits('ทะเบียนเลขแยกคน', ID_A),
      inRegistry('ทะเบียนเลขแยกคน', 'กลุ่มติดบ้าน', { id: REGISTRY_A }),
      inRegistry('ทะเบียนเลขแยกคน', 'กลุ่มติดเตียง', { id: REGISTRY_B }),
      now('ทะเบียนไม่มีเลข', { id: ID_A }),
      inRegistry('ทะเบียนไม่มีเลข', 'กลุ่มติดบ้าน'),
      now('ทะเบียนวันเกิดแยกคน', { born: '09-04-2500' }),
      inRegistry('ทะเบียนวันเกิดแยกคน', 'กลุ่มติดบ้าน', { day: '9', month: '04' }),
      inRegistry('ทะเบียนวันเกิดแยกคน', 'กลุ่มติดเตียง', { day: '10', month: '04' }),
      now('ทะเบียนสองคน', { id: ID_A, born: '09-04-2500' }),
      inRegistry('ทะเบียนสองคน', 'กลุ่มติดบ้าน', { id: REGISTRY_A }),
      inRegistry('ทะเบียนสองคน', 'กลุ่มติดเตียง'),
      now('ทะเบียนไม่มีปีเกิด', { id: ID_A }),
      inRegistry('ทะเบียนไม่มีปีเกิด', 'กลุ่มติดบ้าน', { id: REGISTRY_A }, ''),

      // Two rows of one name on the lists of this year
      now('บัญชีเดียวสองคน', { id: ID_A }, '11'),
      now('บัญชีเดียวสองคน', { id: ID_B }, '22'),
      before('บัญชีเดียวสองคน', 1, { id: ID_A }),
      before('บัญชีเดียวสองคน', 3, { id: ID_B }),
      now('บัญชีเดียวคนละวันเกิด', { born: '01-02-2500' }),
      now('บัญชีเดียวคนละวันเกิด', { born: '30-11-2500' }),
      now('ซ้ำจริง', { id: ID_A, born: '01-02-2500' }),
      now('ซ้ำจริง', { id: ID_A, born: '01-02-2500' }),
      // One of the two rows has no birth date, in either order
      now('ซ้ำวันเกิดก่อน', { born: '01-02-2500' }),
      now('ซ้ำวันเกิดก่อน'),
      now('ซ้ำวันเกิดหลัง'),
      now('ซ้ำวันเกิดหลัง', { born: '01-02-2500' }),
      now('สองบัญชีคนละคน', { id: ID_A }),
      waits('สองบัญชีคนละคน', ID_B),
      now('สองบัญชีคนเดียว', { id: ID_A }),
      waits('สองบัญชีคนเดียว', ID_A),
    ]);
    cookie = (await createSession(env.DB, 'mat-super@example.test', NOW)).rawToken;
  });

  const app = createApp({ now: () => NOW });
  const read = async (path: string): Promise<unknown> => {
    const res = await app.request(
      `${ORIGIN}/api/elderly/${path}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookie}` } },
      testEnv,
    );
    expect(res.status).toBe(200);
    return res.json();
  };
  const find = async (name: string) =>
    elderlyPeopleResponseSchema
      .strict()
      .parse(await read(`people?budgetYear=2570&search=${encodeURIComponent(`${name} ตัวอย่าง`)}`))
      .records.filter((record) => record.name === `${name} ตัวอย่าง`);
  const summary = async () =>
    elderlySummaryResponseSchema.strict().parse(await read('summary?budgetYear=2570')).total;

  it.each([
    ['somebody else when the digits differ', 'เลขต่าง', null],
    ['the namesake with the same digits', 'เลขแยกคน', 1],
    ['a row without digits by the other rules', 'ปีก่อนไม่มีเลข', 2],
    ['a row with digits when this year has none', 'ปีนี้ไม่มีเลข', 2],
    ['an equal birth date before an equal birth year', 'วันเกิดตรง', 1],
    ['the same date in another notation', 'วันเกิดคนละแบบ', 1],
    ['an equal birth year before one a year apart', 'ปีเกิดตรง', 1],
    ['a birth year one apart when nobody is closer', 'ห่างหนึ่งปี', 2],
    ['nobody by the digits alone', 'เลขตรงแต่ห่างสองปี', null],
    ['for someone waiting, the namesake with the same digits', 'รอเลขแยกคน', 1],
    ['for someone waiting, the birth year of their age', 'รอเทียบปี', 1],
    ['the most dimensions at risk when two still fit', 'ยังเข้ากันสองคน', 3],
  ])('finds in the year before %s', async (_, name, lastYearRisks) => {
    expect(await find(name)).toMatchObject([{ lastYearRisks }]);
  });
  it.each([
    ['nobody when the digits differ', 'ทะเบียนเลขต่าง', null],
    ['the namesake with the same digits', 'ทะเบียนเลขแยกคน', 'homebound'],
    ['an entry without digits by the other rules', 'ทะเบียนไม่มีเลข', 'homebound'],
    ['an equal birth date before an equal birth year', 'ทะเบียนวันเกิดแยกคน', 'homebound'],
    ['nobody when two entries still fit', 'ทะเบียนสองคน', null],
    ['an entry without a birth year by name and tambon', 'ทะเบียนไม่มีปีเกิด', 'homebound'],
  ])('finds in the registry %s', async (_, name, dependency) => {
    expect(await find(name)).toMatchObject([{ dependency }]);
  });

  it('gives each of two people of one name on one list their own result', async () => {
    const records = await find('บัญชีเดียวสองคน');
    expect(new Map(records.map((r) => [r.houseNumber, r.lastYearRisks]))).toEqual(
      new Map([
        ['11', 1],
        ['22', 3],
      ]),
    );
  });

  it('counts as repeated, or as on both lists, only who can be one person', async () => {
    expect((await summary())?.quality).toMatchObject({ repeatedScreened: 3, onBothLists: 1 });
  });

  it('counts only people with a birth year as aged 60 or over in the registry', async () => {
    // Nine entries, one of them without a birth year
    expect((await summary())?.registry).toMatchObject({ aged60: 8 });
  });

  it('returns neither the digits nor the birth date', async () => {
    for (const path of [
      'people',
      'people/export',
      'summary',
      'results',
      'volunteers',
      'screeners',
    ]) {
      const body = JSON.stringify(await read(`${path}?budgetYear=2570`));
      expect(body, path).not.toMatch(
        /idDigits|birthDay|1{8}|2{8}|1-1111|2-2222|\d\d[-/]\d\d[-/]2(?:499|50\d)|1957-01-05/,
      );
    }
  });

  it('leaves the totals of people screened and waiting as they are without the two', async () => {
    const totals = async () => {
      const total = await summary();
      return [total?.screened, total?.waiting];
    };
    const withBoth = await totals();
    await env.DB.batch([
      ...['elderly_ok_records', 'elderly_wait_records'].map((table) =>
        env.DB.prepare(
          `UPDATE ${table} SET record_json = json_remove(record_json, '$."เลขบัตรประชาชน"', '$."วัน/เดือน/ปี(เกิด)"')`,
        ),
      ),
      env.DB.prepare(
        "UPDATE personal_records SET cid_masked = '', birth_day = '', birth_month = ''",
      ),
    ]);
    // Without the two, another namesake is found, and still nobody is dropped
    expect(await find('วันเกิดตรง')).toMatchObject([{ lastYearRisks: 3 }]);
    expect(await totals()).toEqual(withBoth);
    expect(withBoth).toEqual([27, 5]);
  });
});
