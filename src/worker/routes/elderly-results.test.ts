import { env } from 'cloudflare:workers';
import {
  elderlyPeopleExportResponseSchema,
  elderlyPeopleResponseSchema,
  elderlyResultsResponseSchema,
  elderlyScreenersResponseSchema,
  elderlySummaryResponseSchema,
  elderlyVolunteersResponseSchema,
  type ElderlyPeopleResponse,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';
import { citizen, screened, syncedRun, waiting } from './elderly-test-data';

const ORIGIN = 'https://dashboard.example.test';
const NOW = Date.parse('2026-12-25T09:00:00+07:00');
const KLANG = 'บ้านกลาง';
const NUN = 'บ้านหนุน';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-elderly' };

const ALL_NORMAL = 'ปกติหมด ตัวอย่าง';
const ALL_RISK = 'เสี่ยงหมด ตัวอย่าง';
const FOUR_PEOPLE = 'สี่คน ตัวอย่าง';

describe('elderly screening results and lists (#103, ADR-0020)', () => {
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
      unit.bind('90000', 'สสอ.ตัวอย่าง', KLANG, 'GA0090000', 'สำนักงานสาธารณสุขอำเภอ'),
      unit.bind('90001', 'รพ.สต.ตัวอย่างหนึ่ง', KLANG, 'GA0090001', 'รพ.สต.'),
      unit.bind('90002', 'รพ.สต.ตัวอย่างสอง', NUN, 'GA0090002', 'รพ.สต.'),
      village.bind('540602003', '54060203', '540602', KLANG, 3, 'บ้านต้นผึ้ง', '90001'),
      village.bind('540602009', '54060209', '540602', KLANG, 9, 'บ้านวังดิน', '90001'),
      village.bind('540601002', '54060102', '540601', NUN, 2, 'บ้านหนุนใต้', '90002'),
      user.bind('elr-super@example.test', '', '', 'SUPER_ADMIN'),
      user.bind('elr-unit@example.test', KLANG, '90001', 'UNIT_ADMIN'),
      user.bind('elr-staff@example.test', NUN, '90002', 'STAFF'),
      user.bind('elr-unscoped@example.test', '', '', 'STAFF'),
      ...['2569', '2570'].flatMap((year) => [
        ...syncedRun(year, 'ELDERLY_OK'),
        ...syncedRun(year, 'ELDERLY_WAIT'),
      ]),

      screened('2569', '90001', KLANG, 'ก1 ตัวอย่าง', 2500, 'RNNNNNNNN'),
      screened('2569', '90001', KLANG, 'ข1 ตัวอย่าง', 2485, 'RNNNNNNNN'),
      screened('2569', '90001', KLANG, 'ข2 ตัวอย่าง', 2485, 'NRNNNNNNN'),
      screened('2569', '90001', KLANG, 'ร1 ตัวอย่าง', 2487, 3),
      screened('2569', '90001', KLANG, 'ร2 ตัวอย่าง', 2499, 0),

      ...[1, 2, 3, 4, 5].map((n) =>
        screened('2570', '90001', KLANG, `ก${n} ตัวอย่าง`, 2500, 0, ALL_NORMAL),
      ),
      screened('2570', '90001', KLANG, 'ข1 ตัวอย่าง', 2485, 2, ALL_RISK),
      ...[2, 3, 4, 5, 6].map((n) =>
        screened('2570', '90001', KLANG, `ข${n} ตัวอย่าง`, 2485, 1, ALL_RISK),
      ),
      // At risk in the summary only
      screened('2570', '90001', KLANG, 'ค1 ตัวอย่าง', 2500, 0, FOUR_PEOPLE, 'เสี่ยง'),
      // The second dimension holds a value that is not known
      screened('2570', '90001', KLANG, 'ค2 ตัวอย่าง', 2500, 'R?NNNNNNN', FOUR_PEOPLE),
      screened('2570', '90001', KLANG, 'ค3 ตัวอย่าง', 2500, 'NNNNNNNNR', FOUR_PEOPLE),
      screened('2570', '90001', KLANG, 'ค4 ตัวอย่าง', 2500, 3, FOUR_PEOPLE),
      // Somebody else of the same name in another unit
      screened('2570', '90002', NUN, 'ง1 ตัวอย่าง', 2500, 'NRNNNNNNN', ALL_NORMAL),
      ...[2, 3, 4, 5].map((n) =>
        screened('2570', '90002', NUN, `ง${n} ตัวอย่าง`, 2500, 0, ALL_NORMAL),
      ),
      // Stored under the district office
      screened('2570', '90000', KLANG, 'จ1 ตัวอย่าง', 2500, 1, ALL_NORMAL),

      waiting('2570', '90001', KLANG, 'ร2 ตัวอย่าง', 70, '3', FOUR_PEOPLE),
      waiting('2570', '90001', KLANG, 'ร1 ตัวอย่าง', 82, '9', FOUR_PEOPLE),
      waiting('2570', '90002', NUN, 'ร3 ตัวอย่าง', 65, '2', ''),

      citizen('ก1 ตัวอย่าง', 2500, KLANG, '3', 'หญิง', 'กลุ่มติดสังคม'),
      citizen('ข1 ตัวอย่าง', 2485, KLANG, '9', 'ชาย', 'กลุ่มติดเตียง'),
      citizen('ข2 ตัวอย่าง', 2485, KLANG, '9', 'หญิง', 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ'),
      citizen('ร1 ตัวอย่าง', 2487, KLANG, '9', 'หญิง', 'กลุ่มติดบ้าน'),
    ]);
    for (const name of ['super', 'unit', 'staff', 'unscoped']) {
      const session = await createSession(env.DB, `elr-${name}@example.test`, NOW);
      cookies[name] = session.rawToken;
    }
  });

  const app = createApp({ now: () => NOW });
  const request = (path: string, who: string, query = '', bindings = testEnv) =>
    app.request(
      `${ORIGIN}/api/elderly/${path}?budgetYear=2570${query}`,
      cookies[who]
        ? { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[who]}` } }
        : undefined,
      bindings,
    );
  const read = async (path: string, who: string, query?: string): Promise<unknown> => {
    const res = await request(path, who, query);
    expect(res.status).toBe(200);
    return res.json();
  };
  const results = async (who: string, query?: string) =>
    elderlyResultsResponseSchema.strict().parse(await read('results', who, query));
  const screeners = async (who: string, query?: string) =>
    elderlyScreenersResponseSchema.strict().parse(await read('screeners', who, query));
  const people = async (who: string, query?: string) =>
    elderlyPeopleResponseSchema.strict().parse(await read('people', who, query));
  const summary = async (who: string, query?: string) =>
    elderlySummaryResponseSchema.strict().parse(await read('summary', who, query));
  const namesOf = (body: ElderlyPeopleResponse) => body.records.map((r) => r.name.split(' ')[0]);

  describe('GET /api/elderly/results', () => {
    it('counts people at risk in each dimension and by number of dimensions', async () => {
      const { total } = await results('super');
      expect(total?.screened).toBe(21);
      expect(total?.riskCounts).toEqual({ none: 10, one: 9, two: 1, threeOrMore: 1 });
      expect(total?.dimensions[0]).toEqual({ risk: 9, normal: 12 });
      // One person has no known result here
      expect(total?.dimensions[1]).toEqual({ risk: 3, normal: 17 });
      expect(total?.dimensions[8]).toEqual({ risk: 1, normal: 20 });
    });

    it('describes one dimension by sex, age, other dimensions and last year', async () => {
      const { total } = await results('super');
      const none = { risk: 0, normal: 0 };
      expect(total?.details[0]).toEqual({
        lastYear: { risk: 3, normal: 2 },
        sinceLastYear: { still: 1, resolved: 1, new: 1 },
        sex: { female: { risk: 1, normal: 1 }, male: { risk: 1, normal: 0 } },
        ageBands: [none, { risk: 3, normal: 12 }, none, none, { risk: 6, normal: 0 }, none, none],
        together: [9, 2, 1, 0, 0, 0, 0, 0, 0],
      });
    });

    it('gives the grid of units and dimensions with the number screened', async () => {
      const { units } = await results('super');
      expect(units.map((u) => [u.unitCode, u.screened, u.dimensions[0]?.risk])).toEqual([
        ['90001', 15, 8],
        ['90002', 5, 0],
        ['', 1, 1],
      ]);
    });

    it('compares volunteers from five people on, each within their unit', async () => {
      const { total, units } = await results('super');
      const uniform = {
        normal: { volunteers: 1, people: 5 },
        risk: { volunteers: 1, people: 6 },
      };
      expect(total?.screeners).toEqual({ all: 4, compared: 3, uniform });
      expect(total?.riskShares).toEqual([1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
      expect(units.map((u) => u.screeners)).toEqual([
        { all: 3, compared: 2, uniform },
        {
          all: 1,
          compared: 1,
          uniform: { normal: { volunteers: 0, people: 0 }, risk: { volunteers: 0, people: 0 } },
        },
        {
          all: 0,
          compared: 0,
          uniform: { normal: { volunteers: 0, people: 0 }, risk: { volunteers: 0, people: 0 } },
        },
      ]);
    });

    it('gives a unit user their own units only, also under a forged filter', async () => {
      const own = await results('staff');
      expect(own.units.map((u) => u.unitCode)).toEqual(['90002']);
      expect(own.total).toMatchObject({ screened: 5, screeners: { all: 1 } });
      expect((await results('staff', '&unit=90001')).total).toBeNull();
      expect((await results('unit')).units.map((u) => u.unitCode)).toEqual(['90001']);
      expect(await results('unscoped')).toMatchObject({ total: null, units: [] });
    });

    it('shows last year as missing when it was never synced', async () => {
      const setRun = (run: string | null) =>
        env.DB.prepare(
          "UPDATE sync_meta SET active_run_id = ? WHERE budget_year = '2569' AND module_key = 'ELDERLY_OK'",
        )
          .bind(run)
          .run();
      await setRun(null);
      try {
        const { total } = await results('super');
        expect(total?.details[0]).toMatchObject({ lastYear: null, sinceLastYear: null });
        const list = await people('super', '&noLastYear=1');
        expect(list).toMatchObject({ hasLastYear: false, total: 0 });
      } finally {
        await setRun('ELDERLY_OK-2569');
      }
    });

    it('returns no name and no registry field', async () => {
      const text = JSON.stringify(await read('results', 'super'));
      expect(text).not.toMatch(/ตัวอย่าง"|ปกติหมด|ห้ามแสดง|synthetic/);
    });

    it('counts a dimension without a known result in the data quality', async () => {
      expect((await summary('super')).total?.quality).toMatchObject({
        riskWithoutDimension: 1,
        withoutDimensionResult: 1,
      });
    });
  });

  describe('GET /api/elderly/screeners', () => {
    it('lists who recorded one result for everyone, most people first', async () => {
      const body = await screeners('super');
      expect(body).toMatchObject({ total: 2, page: 1, pages: 1 });
      expect(body.records).toMatchObject([
        {
          name: ALL_RISK,
          unitCode: '90001',
          screened: 6,
          atRisk: 6,
          result: 'risk',
          village: { tambon: KLANG, villageNo: 9, villageName: 'บ้านวังดิน' },
        },
        { name: ALL_NORMAL, unitCode: '90001', screened: 5, atRisk: 0, result: 'normal' },
      ]);
    });

    it('filters by result and by unit', async () => {
      const names = async (query: string) =>
        (await screeners('super', query)).records.map((r) => r.name);
      expect(await names('&result=normal')).toEqual([ALL_NORMAL]);
      expect(await names('&unit=90002')).toEqual([]);
      expect((await request('screeners', 'super', '&result=wrong')).status).toBe(400);
    });

    it('never returns a volunteer of another unit', async () => {
      expect((await screeners('unit')).records.map((r) => r.unitCode)).toEqual(['90001', '90001']);
      expect((await screeners('staff')).total).toBe(0);
      expect((await screeners('staff', '&unit=90001')).total).toBe(0);
      expect((await screeners('unscoped')).total).toBe(0);
    });

    it('needs the signing secret', async () => {
      const bare = { ...testEnv, SYNC_RUNNER_TOKEN: '', PERSONAL_PII_KEY: '' };
      expect((await request('screeners', 'super', '', bare)).status).toBe(503);
    });
  });

  describe('GET /api/elderly/people', () => {
    it('gives each person their results and what the other sources say', async () => {
      const { records, total } = await people('super');
      expect(total).toBe(24);
      const find = (name: string) => records.find((r) => r.name.startsWith(name));
      expect(find('ร1')).toEqual({
        prefix: 'นาย',
        name: 'ร1 ตัวอย่าง',
        age: 82,
        unitCode: '90001',
        unitName: 'รพ.สต.ตัวอย่างหนึ่ง',
        tambon: KLANG,
        villageNo: 9,
        villageName: 'บ้านวังดิน',
        volunteer: FOUR_PEOPLE,
        group: 'waiting',
        lastYearRisks: 3,
        dependency: 'homebound',
        results: null,
      });
      expect(find('ค2')).toMatchObject({
        group: 'oneOrTwo',
        villageNo: null,
        lastYearRisks: null,
        dependency: null,
        results: ['risk', null, ...Array.from({ length: 7 }, () => 'normal')],
      });
      expect(find('ค1')).toMatchObject({ group: 'normal' });
    });

    it('starts with who should be screened first, then the most dimensions at risk', async () => {
      expect(namesOf(await people('super')).slice(0, 5)).toEqual(['ร1', 'ร2', 'ร3', 'ค4', 'ข1']);
    });

    it('sorts by name and by tambon', async () => {
      expect(namesOf(await people('super', '&sort=name_asc'))[0]).toBe('ก1');
      expect(namesOf(await people('super', '&sort=name_desc'))[0]).toBe('ร3');
      expect((await people('super', '&sort=tambon_desc')).records[0]?.tambon).toBe(NUN);
    });

    it.each([
      ['&group=waiting', ['ร1', 'ร2', 'ร3']],
      ['&group=screened&unit=90002', ['ง1', 'ง2', 'ง3', 'ง4', 'ง5']],
      ['&group=threeOrMore', ['ค4']],
      ['&group=waiting&riskLastYear=1', ['ร1']],
      ['&group=waiting&aged80=1', ['ร1']],
      ['&homebound=1', ['ข1', 'ร1']],
      ['&group=waiting&noLastYear=1', ['ร3']],
      ['&dimension=9', ['ค3']],
      ['&withoutUnit=1&dimension=1', ['จ1']],
      ['&tambon=บ้านหนุน&unit=90001', []],
      ['&tambon=บ้านกลาง&unit=90001&group=waiting', ['ร1', 'ร2']],
      ['&unit=90002&dimension=2', ['ง1']],
      ['&unit=90001&village=บ้านกลาง|9', ['ข1', 'ข2', 'ร1']],
      ['&search=บ้านวังดิน', ['ข1', 'ข2', 'ร1']],
      ['&search=สี่คน&group=waiting', ['ร1', 'ร2']],
      ['&search=ต.บ้านกลาง&group=waiting', ['ร1', 'ร2']],
      ['&search=ร1  ตัวอย่าง', ['ร1']],
    ])('filters by %s', async (query, names) => {
      const body = await people('super', query);
      expect(namesOf(body).sort()).toEqual(names);
      expect(body.total).toBe(names.length);
    });

    it('finds as many people as the figures it is opened from', async () => {
      const count = async (query: string) => (await people('super', query)).total;
      const { total, units } = await summary('super');
      const grid = (await results('super')).units;
      expect(await count('&group=waiting&riskLastYear=1')).toBe(
        total?.priority.riskLastYear?.people,
      );
      expect(await count('&group=waiting&aged80=1')).toBe(total?.priority.aged80.people);
      expect(await count('&group=waiting&homebound=1')).toBe(total?.priority.homebound);
      expect(await count('&group=normal')).toBe(total?.groups.normal);
      for (const unit of units) {
        const chosen = unit.unitCode === '' ? '&withoutUnit=1' : `&unit=${unit.unitCode}`;
        const cells = grid.find((u) => u.unitCode === unit.unitCode)?.dimensions ?? [];
        expect(cells).toHaveLength(9);
        for (const [i, cell] of cells.entries()) {
          expect(await count(`${chosen}&dimension=${i + 1}`)).toBe(cell.risk);
        }
        for (const v of unit.villages) {
          expect(await count(`${chosen}&village=${v.tambon}|${v.villageNo}`)).toBe(
            v.screened + v.waiting,
          );
        }
      }
    });

    it('gives a unit user their own units only, also under a forged filter', async () => {
      const own = await people('staff');
      expect(own.total).toBe(6);
      expect(new Set(own.records.map((r) => r.unitCode))).toEqual(new Set(['90002']));
      expect(own.records[0]?.name).toBe('ร3 ตัวอย่าง');
      for (const query of ['&unit=90001', '&village=บ้านกลาง|9', '&search=ข1']) {
        expect((await people('staff', query)).total).toBe(0);
      }
      const unitAdmin = await people('unit');
      expect(new Set(unitAdmin.records.map((r) => r.unitCode))).toEqual(new Set(['90001']));
      expect((await people('unscoped')).total).toBe(0);
    });

    describe('of one อสม. (#175)', () => {
      const hashOf = async (name: string, unitCode: string) => {
        const { volunteers } = elderlyVolunteersResponseSchema.parse(
          await read('volunteers', 'super'),
        );
        const found = volunteers.find((v) => v.name === name && v.unitCode === unitCode);
        return `&screenerHash=${found?.screenerHash}`;
      };

      it.each([
        ['', ['ค1', 'ค2', 'ค3', 'ค4', 'ร1', 'ร2']],
        ['&group=waiting', ['ร1', 'ร2']],
        ['&group=waiting&aged80=1', ['ร1']],
        ['&dimension=9', ['ค3']],
        ['&village=บ้านกลาง|3&unit=90001', ['ร2']],
        ['&search=ค4', ['ค4']],
        // The name stays known where the other filters leave no one
        ['&group=waiting&dimension=9', []],
      ])('narrows together with "%s"', async (query, names) => {
        const body = await people('super', `${await hashOf(FOUR_PEOPLE, '90001')}${query}`);
        expect(namesOf(body).sort()).toEqual(names);
        expect(body).toMatchObject({ total: names.length, volunteer: FOUR_PEOPLE });
      });

      it('does not mix two อสม. of one name in two units', async () => {
        const body = await people('super', await hashOf(ALL_NORMAL, '90002'));
        expect(namesOf(body).sort()).toEqual(['ง1', 'ง2', 'ง3', 'ง4', 'ง5']);
      });

      it('gives the Excel file the same people', async () => {
        const hash = await hashOf(FOUR_PEOPLE, '90001');
        const body = elderlyPeopleExportResponseSchema.parse(
          await read('people/export', 'super', `&group=waiting${hash}`),
        );
        expect(body.records.map((r) => r.name)).toEqual(['ร1 ตัวอย่าง', 'ร2 ตัวอย่าง']);
        const outside = await read('people/export', 'staff', hash);
        expect(outside).toMatchObject({ records: [] });
      });

      it('returns no one for a hash of nobody, and refuses a malformed one', async () => {
        for (const path of ['people', 'people/export']) {
          expect(await read(path, 'super', `&screenerHash=${'0'.repeat(32)}`)).toMatchObject({
            records: [],
          });
          expect((await request(path, 'super', '&screenerHash=นางทดสอบ')).status).toBe(400);
        }
      });

      it('needs the signing secret only for this filter', async () => {
        const bare = { ...testEnv, SYNC_RUNNER_TOKEN: '', PERSONAL_PII_KEY: '' };
        expect((await request('people', 'super', '', bare)).status).toBe(200);
        const hash = `&screenerHash=${'0'.repeat(32)}`;
        expect((await request('people', 'super', hash, bare)).status).toBe(503);
      });
    });

    it('returns fifty people a page and the last page for a page too far', async () => {
      await env.DB.batch(
        Array.from({ length: 51 }, (_, i) =>
          waiting('2570', '90002', NUN, `เพิ่ม${i} ตัวอย่าง`, 66, '2', ''),
        ),
      );
      try {
        const first = await people('super');
        expect(first).toMatchObject({ total: 75, page: 1, pages: 2 });
        expect(first.records).toHaveLength(50);
        const last = await people('super', '&page=9');
        expect(last.page).toBe(2);
        expect(last.records).toHaveLength(25);
      } finally {
        await env.DB.prepare(
          "DELETE FROM elderly_wait_records WHERE record_json LIKE '%เพิ่ม%'",
        ).run();
      }
    });

    it('never takes an unknown result for normal, nor an impossible birth year for an age', async () => {
      await env.DB.batch([
        ...[1, 2, 3, 4, 5].map((n) =>
          screened('2570', '90002', NUN, `ฮ${n} ตัวอย่าง`, 2575, 'N????????', 'ไม่มีผล ตัวอย่าง'),
        ),
        screened('2569', '90002', NUN, 'ร3 ตัวอย่าง', 2504, '?????????', 'ไม่มีผล ตัวอย่าง'),
      ]);
      try {
        const { total } = await results('staff');
        expect(total).toMatchObject({
          screened: 10,
          riskCounts: { none: 4, one: 1, two: 0, threeOrMore: 0 },
          screeners: { all: 2, compared: 1, uniform: { normal: { volunteers: 0 } } },
        });
        expect((await screeners('staff')).total).toBe(0);
        expect((await summary('staff')).total).toMatchObject({
          groups: { normal: 4, oneOrTwo: 1, threeOrMore: 0 },
          quality: { withoutDimensionResult: 5 },
        });
        const list = await people('staff');
        expect(list.records.find((r) => r.name.startsWith('ฮ1'))).toMatchObject({
          group: null,
          age: null,
        });
        expect(list.records.find((r) => r.name.startsWith('ร3'))?.lastYearRisks).toBeNull();
      } finally {
        await env.DB.prepare(
          "DELETE FROM elderly_ok_records WHERE screener = 'ไม่มีผล ตัวอย่าง'",
        ).run();
      }
    });

    it('finds a service unit by the short name on the page', async () => {
      const rename = (name: string) =>
        env.DB.prepare("UPDATE units SET name = ? WHERE code = '90002'").bind(name).run();
      await rename('โรงพยาบาลส่งเสริมสุขภาพตำบลตัวอย่างสอง');
      try {
        expect((await people('super', '&search=รพ.สต.ตัวอย่างสอง')).total).toBe(6);
      } finally {
        await rename('รพ.สต.ตัวอย่างสอง');
      }
    });

    it('refuses a filter it does not know', async () => {
      for (const query of ['&group=all', '&dimension=0', '&dimension=10', '&aged80=yes']) {
        expect((await request('people', 'super', query)).status).toBe(400);
      }
    });

    it('returns no registry field beyond village and dependency group', async () => {
      const text = JSON.stringify(await read('people', 'super'));
      expect(text).not.toMatch(/ห้ามแสดง|synthetic|X-XXXX|0000000000|หญิง|ชาย/);
    });
  });

  describe('GET /api/elderly/people/export', () => {
    const exported = async (who: string, query?: string) =>
      elderlyPeopleExportResponseSchema.strict().parse(await read('people/export', who, query));

    it('gives the whole list in one answer, in the order of the pages', async () => {
      await env.DB.batch(
        Array.from({ length: 51 }, (_, i) =>
          waiting('2570', '90002', NUN, `เพิ่ม${i} ตัวอย่าง`, 66, '2', ''),
        ),
      );
      try {
        const { records } = await exported('super');
        expect(records).toHaveLength(75);
        const first = await people('super');
        expect(records.slice(0, 50).map((r) => r.name)).toEqual(first.records.map((r) => r.name));
      } finally {
        await env.DB.prepare(
          "DELETE FROM elderly_wait_records WHERE record_json LIKE '%เพิ่ม%'",
        ).run();
      }
    });

    it('adds the columns of the source lists to what the page shows', async () => {
      const { records } = await exported('super', '&search=ร1');
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        name: 'ร1 ตัวอย่าง',
        dependency: 'homebound',
        lastYearRisks: 3,
        birthYear: null,
        source: {
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'ร1 ตัวอย่าง',
          'อายุ (ปี)': 82,
          หมู่ที่: '9',
          'อสม.รับผิดชอบ': FOUR_PEOPLE,
          หน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
          ชื่อหมู่บ้าน: 'บ้านวังดิน',
        },
      });
      const [screenedPerson] = (await exported('super', '&search=ข1')).records;
      expect(screenedPerson).toMatchObject({ birthYear: 2485, source: null });
    });

    it('keeps the filters and the scope of the list', async () => {
      for (const query of ['&group=waiting', '&group=screened', '&dimension=1', '&aged80=1']) {
        expect((await exported('super', query)).records).toHaveLength(
          (await people('super', query)).total,
        );
      }
      expect((await exported('staff')).records).toHaveLength(6);
      expect((await exported('staff', '&unit=90001')).records).toHaveLength(0);
      expect((await exported('unscoped')).records).toHaveLength(0);
      expect((await request('people/export', 'super', '&group=x')).status).toBe(400);
    });

    it('returns no national ID and no registry field beyond village and dependency group', async () => {
      const text = JSON.stringify(await read('people/export', 'super'));
      expect(text).not.toMatch(/ห้ามแสดง|synthetic|X-XXXX|0000000000|หญิง|ชาย|เลขบัตรประชาชน/);
    });
  });

  it('refuses all of them without a session', async () => {
    for (const path of ['results', 'screeners', 'people', 'people/export']) {
      expect((await request(path, 'nobody')).status).toBe(401);
    }
  });
});
