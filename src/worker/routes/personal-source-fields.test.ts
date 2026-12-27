import { env } from 'cloudflare:workers';
import {
  decryptPersonalPii,
  personalSyncDetailBatchResponseSchema,
  personalSyncListBatchResponseSchema,
  ROLES,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { cookieFor, get, PII_KEY, seedPlaces } from './personal-test-data';

/** What the registry stores next to its columns (#190, ADR-0027 decision 11). */

const NOW_MS = Date.UTC(2026, 11, 26, 3, 0, 0);
const CITIZEN_ID = '1234567890123';
const VOLUNTEER_ID = '9876543210987';
const UNEXPECTED_ID = '1111111111111';

const testEnv = {
  ...env,
  LOGIN_PID: 'synthetic-pid',
  LOGIN_PASSWORD: 'synthetic-password',
  SYNC_RUNNER_TOKEN: 'synthetic-source-fields-token',
  PERSONAL_PII_KEY: PII_KEY,
};

const FORM_FIELDS = `
  <input type="hidden" name="csrf_test_name" value="synthetic-csrf">
  <input type="hidden" name="ses_idName" value="4321">
  <input type="hidden" name="no" value="1">
  <input type="hidden" name="inputCid" value="${CITIZEN_ID}">
  <input type="text" name="hospcode" value="GA0000588">
  <select name="prename"><option value="005" selected>นาง</option></select>
  <input type="text" name="inputName" value="ทดสอบ">
  <input type="text" name="inputLastName" value="สมมุติ">
  <select name="sex"><option value="2" selected>หญิง</option></select>
  <select name="byear"><option value="2506" selected>2506</option></select>
  <input type="text" name="inputAddress" value="10/1">
  <input type="text" name="inputMoo" value="01">
  <select name="select_pv"><option value="54-แพร่" selected>แพร่</option></select>
  <select name="select_ap"><option value="5406-สอง" selected>สอง</option></select>
  <select name="select_tb"><option value="540602-บ้านกลาง" selected>บ้านกลาง</option></select>
  <input type="hidden" name="cidDoctor1" value="${VOLUNTEER_ID}">
  <input type="hidden" name="cidDoctor2" value="12345">
  <input type="hidden" name="cidDoctor3" value="6789">
  <select name="selDoctor1"><option value="">— เลือก —</option></select>
  <input type="text" name="nameDoctor1" value="นางอสม ตัวอย่าง">
  <input type="radio" name="disease_group" value="2" checked>
  <input type="radio" name="osk_status" value="1" checked>
  <input type="text" name="fieldOfTomorrow" value="ค่าที่ห้ามแสดง">`;

/** The source with one person in its registry. */
class Source {
  nowMs = NOW_MS;
  form = FORM_FIELDS;
  status = 'ดำเนินการแล้ว';
  addedCells: string[] = [];

  private readonly app = createApp({
    fetchFn: ((input: RequestInfo | URL) =>
      Promise.resolve(this.respond(new URL(String(input))))) as typeof fetch,
    now: () => this.nowMs,
  });

  private respond(url: URL): Response {
    const cookie = { headers: { 'Set-Cookie': '3doctor_ci4_session=mock; Path=/' } };
    if (url.pathname.endsWith('/main/login')) {
      return new Response('<input type="hidden" name="csrf_test_name" value="mock">', cookie);
    }
    if (url.pathname.endsWith('/main/checkLogin')) return Response.json({ status: true }, cookie);
    if (url.pathname.endsWith('/modalPersonal')) {
      return new Response(`<div id="formPersonal"><form id="myForm">${this.form}</form></div>`);
    }
    const button = `<button data-id="1" data-cid="${CITIZEN_ID}">ปุ่ม</button>`;
    const names = ['นาง', 'ทด**', 'สม**', 'บ้านกลาง', 'สอง', 'แพร่'];
    return Response.json({
      recordsTotal: 1,
      recordsFiltered: 1,
      data: [['', ...names, button, this.status, button, ...this.addedCells]],
    });
  }

  private async post(path: string, body: unknown) {
    this.nowMs += 60_000;
    const res = await this.app.request(
      path,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${testEnv.SYNC_RUNNER_TOKEN}`,
        },
        body: JSON.stringify(body),
      },
      testEnv,
    );
    expect(res.status).toBe(200);
    return res.json();
  }

  async syncList() {
    return personalSyncListBatchResponseSchema.parse(
      await this.post('/api/sync/personal/sync-list-batch', { start: 0, length: 25 }),
    );
  }

  async refreshDetails() {
    const refreshBefore = new Date(this.nowMs + 60_000).toISOString();
    return personalSyncDetailBatchResponseSchema.parse(
      await this.post('/api/sync/personal/sync-detail-batch', { refreshBefore }),
    );
  }
}

async function storedFields() {
  const row = await env.DB.prepare(
    "SELECT source_fields_json FROM personal_records WHERE personal_id = '1'",
  ).first<{ source_fields_json: string | null }>();
  return JSON.parse(row?.source_fields_json ?? 'null') as Record<
    'form' | 'list',
    Record<string, string>
  > | null;
}

describe('fields of the registry without a column (#190)', () => {
  beforeEach(async () => {
    await seedPlaces();
    await env.DB.prepare('DELETE FROM moph_upstream_session').run();
  });

  it('stores them with the raw codes once the form is read', async () => {
    const source = new Source();
    await source.syncList();
    expect(await storedFields()).toBeNull();

    await source.refreshDetails();
    expect(await storedFields()).toEqual({
      form: {
        csrf_test_name: 'synthetic-csrf',
        ses_idName: '4321',
        prename: '005',
        sex: '2',
        select_pv: '54-แพร่',
        select_ap: '5406-สอง',
        select_tb: '540602-บ้านกลาง',
        cidDoctor2: '12345',
        cidDoctor3: '6789',
        selDoctor1: '',
        disease_group: '2',
        osk_status: '1',
        fieldOfTomorrow: 'ค่าที่ห้ามแสดง',
      },
    });
  });

  it('writes a person again when such a field changes, but not for a new session', async () => {
    const source = new Source();
    await source.syncList();
    expect((await source.refreshDetails()).writtenCount).toBe(1);

    source.form = FORM_FIELDS.replace('synthetic-csrf', 'next-csrf').replace('4321', '8765');
    expect((await source.refreshDetails()).writtenCount).toBe(0);

    source.form = FORM_FIELDS.replace('value="12345"', 'value="54321"');
    expect((await source.refreshDetails()).writtenCount).toBe(1);
    expect((await storedFields())?.form.cidDoctor2).toBe('54321');
  });

  it('keeps list cells that the source adds next to the fields of the form', async () => {
    const source = new Source();
    await source.syncList();
    await source.refreshDetails();

    source.addedCells = ['ค่าใหม่'];
    await source.syncList();
    expect(await storedFields()).toMatchObject({
      list: { 'คอลัมน์ที่ 11': 'ค่าใหม่' },
      form: { cidDoctor2: '12345' },
    });

    source.form = FORM_FIELDS.replace('value="12345"', 'value="54321"');
    await source.refreshDetails();
    expect(await storedFields()).toMatchObject({
      list: { 'คอลัมน์ที่ 11': 'ค่าใหม่' },
      form: { cidDoctor2: '54321' },
    });

    source.addedCells = [];
    await source.syncList();
    const fields = await storedFields();
    expect(fields).not.toHaveProperty('list');
    expect(fields?.form.cidDoctor2).toBe('54321');
  });

  it('stores a national ID in any field as ciphertext only', async () => {
    const source = new Source();
    source.form = FORM_FIELDS.replace('ค่าที่ห้ามแสดง', UNEXPECTED_ID)
      .replace('value="12345"', 'value="1234-5678-90123"')
      .replace('value="10/1"', `value="10/1 (${UNEXPECTED_ID})"`)
      // Not 13 digits, but the field of a national ID all the same
      .replace(`value="${VOLUNTEER_ID}"`, 'value="G-98765"');
    source.addedCells = [`เลข ${UNEXPECTED_ID}`];
    await source.syncList();
    await source.refreshDetails();

    const { results } = await env.DB.prepare('SELECT * FROM personal_records').all();
    const stored = JSON.stringify(results);
    for (const id of [CITIZEN_ID, UNEXPECTED_ID, '1234-5678-90123', 'G-98765']) {
      expect(stored).not.toContain(id);
    }

    const fields = await storedFields();
    const open = async (cipher = '') => {
      expect(cipher).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
      return decryptPersonalPii(cipher, PII_KEY);
    };
    expect(await open(fields?.form.fieldOfTomorrow)).toBe(UNEXPECTED_ID);
    expect(await open(fields?.form.cidDoctor2)).toBe('1234-5678-90123');
    expect(await open(fields?.form.inputAddress)).toBe(`10/1 (${UNEXPECTED_ID})`);
    expect(await open(fields?.form.cidDoctor1)).toBe('G-98765');
    expect(await open(fields?.list['คอลัมน์ที่ 11'])).toBe(`เลข ${UNEXPECTED_ID}`);
  });

  it('adds nothing to a response of /api/personal, which stays closed to unit users', async () => {
    const source = new Source();
    await source.syncList();
    await source.refreshDetails();
    const endpoints = [
      '',
      '/1',
      '/summary',
      '/vulnerable',
      '/population',
      '/doctors',
      '/completeness',
      '/snapshots',
      '/volunteers',
      '/totals',
    ];
    const answers = async () => {
      const bodies: Record<string, string> = {};
      for (const endpoint of endpoints) {
        const res = await get(`/api/personal${endpoint}`);
        bodies[endpoint] = `${res.status} ${await res.text()}`;
      }
      return bodies;
    };

    const withFields = await answers();
    expect(JSON.stringify(withFields)).not.toMatch(/ค่าที่ห้ามแสดง|540602-|source_?fields/i);
    expect(withFields['/1']).toContain('สมมุติ');
    await env.DB.prepare('UPDATE personal_records SET source_fields_json = NULL').run();
    expect(await answers()).toEqual(withFields);

    for (const role of [ROLES.UNIT_ADMIN, ROLES.STAFF]) {
      const cookie = await cookieFor(role);
      for (const endpoint of endpoints) {
        expect((await get(`/api/personal${endpoint}`, cookie)).status, endpoint).toBe(403);
      }
    }
  });
});
