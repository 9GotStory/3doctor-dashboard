import { env } from 'cloudflare:workers';
import {
  CARB_STATUS_COLUMNS,
  elderlyPeopleResponseSchema,
  NCDS_STATUS_COLUMNS,
  unitVolunteersResponseSchema,
  volunteersStartedResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession, HTTPS_SESSION_COOKIE_NAME } from '../services/session';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://dashboard.example.test';
const NOW_MS = Date.parse('2026-12-20T05:00:00Z');
const DONE = 'ดำเนินการสำเร็จ (5 คน)';
const NOT_DONE = 'ยังไม่ดำเนินการ';

/** Synthetic rows: service unit, tambon, prefix, name, and the positions of the items done. */
type ReportRow = [unit: string, tambon: string, prefix: string, name: string, done: number[]];

const NCDS: ReportRow[] = [
  ['A', 'บ้านกลาง', 'นาง', 'หนึ่ง  ทดสอบ', []],
  // Later items done, and earlier ones not
  ['A', 'บ้านกลาง', 'นาย', 'สอง ทดสอบ', [1, 2, 4]],
  ['A', 'บ้านกลาง', 'นาง', 'สาม ทดสอบ', [0, 1, 2, 3, 4, 5]],
  ['A', 'บ้านหนุน', 'นาง', 'สี่ ทดสอบ', []],
  // Two people of one name, who did different items
  ['A', 'บ้านกลาง', 'นาง', 'ซ้ำ ทดสอบ', [0]],
  ['A', 'บ้านกลาง', 'นาง', 'ซ้ำ ทดสอบ', [0, 1]],
  // Two people of one name in two tambons
  ['A', 'บ้านกลาง', 'นาง', 'แฝด ทดสอบ', []],
  ['A', 'บ้านหนุน', 'นาย', 'แฝด ทดสอบ', [0]],
  // Same name as an อสม. of unit A who has started
  ['B', 'บ้านหนุน', 'นาย', 'สอง ทดสอบ', []],
  ['', 'บ้านกลาง', 'นาง', 'ไร้หน่วย ทดสอบ', []],
  ['OFFICE', 'บ้านกลาง', 'นาง', 'สำนักงาน ทดสอบ', []],
];
const CARB_DONE: Record<string, number[]> = { 'A|สอง ทดสอบ': [1], 'A|สาม ทดสอบ': [0, 1] };
const CARB: ReportRow[] = [
  ...NCDS.map(([unit, tambon, prefix, name]): ReportRow => [
    unit,
    tambon,
    prefix,
    name,
    CARB_DONE[`${unit}|${name}`] ?? [],
  ]),
  // On this report only
  ['A', 'บ้านกลาง', 'นาง', 'ห้า ทดสอบ', []],
  ['A', 'บ้านกลาง', 'นาง', 'คู่ ทดสอบ', []],
  ['A', 'บ้านกลาง', 'นาย', 'คู่ ทดสอบ', []],
];
/** Service unit, tambon, name on the elderly list, people. */
const WAITING: Array<[string, string, string, number]> = [
  ['A', 'บ้านกลาง', 'หนึ่ง ทดสอบ', 2],
  ['A', 'บ้านหนุน', 'นางหนึ่ง ทดสอบ', 1],
  ['A', 'บ้านกลาง', 'นายสอง ทดสอบ', 2],
  ['A', 'บ้านหนุน', 'สี่ ทดสอบ', 4],
  ['A', 'บ้านกลาง', 'ซ้ำ ทดสอบ', 3],
  ['A', 'บ้านกลาง', 'แฝด ทดสอบ', 1],
  ['A', 'บ้านกลาง', 'คนอื่น ทดสอบ', 1],
  ['A', 'บ้านกลาง', '', 1],
  ['B', 'บ้านหนุน', 'สอง ทดสอบ', 5],
];
const SCREENED: Array<[string, string, string, number]> = [
  // The tambon of a screened row says nothing about its unit (ADR-0023)
  ['A', 'เตาปูน', 'นาง สาม ทดสอบ', 2],
  ['A', 'บ้านกลาง', 'สาม ทดสอบ', 1],
  ['A', 'บ้านกลาง', 'ซ้ำ ทดสอบ', 1],
  ['B', 'บ้านหนุน', 'หนึ่ง ทดสอบ', 6],
];
/** หมอคนที่ 1, tambon, village number, people. */
const REGISTRY: Array<[string, string, string, number]> = [
  ['นางหนึ่ง ทดสอบ', 'บ้านกลาง', '1', 1],
  ['นาง หนึ่ง ทดสอบ', 'บ้านหนุน', '03', 2],
  // Lives in a village of unit B
  ['นายสอง ทดสอบ', 'บ้านหนุน', '2', 3],
  ['นางซ้ำ ทดสอบ', 'บ้านกลาง', '1', 1],
  ['นางแฝด ทดสอบ', 'บ้านกลาง', '1', 1],
  ['นางห้า ทดสอบ', 'บ้านกลาง', '1', 1],
];

const HASH = expect.stringMatching(/^[0-9a-f]{32}$/) as string;
const cookies: Record<string, string> = {};
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: 'synthetic-runner-token-volunteers' };

async function signIn() {
  for (const user of ['super', 'admin', 'head', 'staff', 'both', 'office', 'lost']) {
    cookies[user] = (await createSession(env.DB, `uv-${user}@example.test`, NOW_MS)).rawToken;
  }
}

const request = (user: string, query: string, bindings = testEnv, now = NOW_MS) =>
  createApp({ now: () => now }).request(
    `${ORIGIN}/api/dashboard/unit-volunteers?budgetYear=2570${query}`,
    { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[user]}` } },
    bindings,
  );

/** The elderly people waiting with the อสม. of a hash. */
async function loadPeople(user: string, screenerHash: string, query = '') {
  const res = await createApp({ now: () => NOW_MS }).request(
    `${ORIGIN}/api/elderly/people?budgetYear=2570&group=waiting&screenerHash=${screenerHash}${query}`,
    { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies[user]}` } },
    testEnv,
  );
  expect(res.status).toBe(200);
  return elderlyPeopleResponseSchema.strict().parse(await res.json());
}

async function load(user: string, query = '&unit=A') {
  const res = await request(user, query);
  expect(res.status).toBe(200);
  return unitVolunteersResponseSchema.parse(await res.json());
}

const items = (...positions: number[]) => ({ kind: 'items', items: positions });
const screen = (people: number) => ({ kind: 'screen', people });
/** What the row of someone without any item done says. */
const ALL_MISSING = {
  notOnReports: [],
  ncdsMissing: [0, 1, 2, 3, 4, 5],
  carbMissing: [0, 1],
  nextSteps: { ncds: items(0), carb: items(0, 1), elderly: null },
};
/** Whose work cannot be told apart. */
const NOT_KNOWN = {
  ncdsMissing: null,
  carbMissing: null,
  nextSteps: { ncds: null, carb: null, elderly: null },
};

const setSynced = (moduleKey: string, runId: string | null) =>
  env.DB.prepare('UPDATE sync_meta SET active_run_id = ? WHERE module_key = ?')
    .bind(runId, moduleKey)
    .run();

describe('GET /api/dashboard/unit-volunteers (#174, ADR-0026)', () => {
  beforeAll(async () => {
    const insertReport = (
      table: 'ncds_records' | 'carb_records',
      columns: readonly string[],
      rows: ReportRow[],
    ) =>
      rows.map(([unit, tambon, prefix, name, done], i) =>
        env.DB.prepare(
          `INSERT INTO ${table} (budget_year, sync_run_id, row_index, tambon, unit_code, record_json)
           VALUES ('2570', 'run', ?, ?, ?, ?)`,
        ).bind(
          i,
          tambon,
          unit,
          JSON.stringify({
            คำนำหน้า: prefix,
            'ชื่อ-นามสกุล': name,
            ...Object.fromEntries(columns.map((c, n) => [c, done.includes(n) ? DONE : NOT_DONE])),
          }),
        ),
      );
    const repeat = <T>(people: number, make: () => T) => Array.from({ length: people }, make);
    let row = 0;
    await env.DB.batch([
      ...[
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'personal_records',
        'sync_runs',
        'villages',
        'units',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
      env.DB.prepare(
        `INSERT INTO units (code, name, tambon, service_type, active) VALUES
         ('A', 'รพ.สต.เอ', 'บ้านกลาง', '', 1),
         ('B', 'รพ.สต.บี', 'บ้านหนุน', '', 1),
         ('OFFICE', 'สำนักงานสาธารณสุขอำเภอทดสอบ', 'บ้านกลาง', 'สำนักงานสาธารณสุขอำเภอ', 1)`,
      ),
      env.DB.prepare(
        `INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES
         ('1', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านหนึ่ง', 'A', 1, 1),
         ('2', '54060102', '540601', 'บ้านหนุน', 2, 'บ้านสอง', 'B', 1, 1),
         ('3', '54060103', '540601', 'บ้านหนุน', 3, 'บ้านสาม', 'A', 1, 1)`,
      ),
      env.DB.prepare(
        `INSERT OR REPLACE INTO users (email, tambon, unit_code, role, active) VALUES
         ('uv-super@example.test', '', '', 'SUPER_ADMIN', 1),
         ('uv-admin@example.test', '', '', 'ADMIN', 1),
         ('uv-head@example.test', 'บ้านกลาง', 'A', 'UNIT_ADMIN', 1),
         ('uv-staff@example.test', 'บ้านกลาง', 'A', 'STAFF', 1),
         ('uv-both@example.test', 'บ้านกลาง,บ้านหนุน', 'A,B', 'STAFF', 1),
         ('uv-office@example.test', 'บ้านกลาง', 'OFFICE', 'STAFF', 1),
         ('uv-lost@example.test', '', '', 'STAFF', 1)`,
      ),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES ('run', '2570', 'NCDS', 'committed')",
      ),
      env.DB.prepare(
        `INSERT INTO sync_meta (budget_year, module_key, active_run_id) VALUES
         ('2570', 'NCDS', 'run'), ('2570', 'CARB', 'run'),
         ('2570', 'ELDERLY_WAIT', 'run'), ('2570', 'ELDERLY_OK', 'run')`,
      ),
      ...insertReport('ncds_records', NCDS_STATUS_COLUMNS, NCDS),
      ...insertReport('carb_records', CARB_STATUS_COLUMNS, CARB),
      ...WAITING.flatMap(([unit, tambon, name, people]) =>
        repeat(people, () =>
          env.DB.prepare(
            `INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json)
             VALUES ('2570', 'run', ?, ?, ?, ?)`,
          ).bind(
            row++,
            tambon,
            unit,
            JSON.stringify({ 'อสม.รับผิดชอบ': name, 'ชื่อ-นามสกุล': 'ประชากรสมมติ ห้ามแสดง' }),
          ),
        ),
      ),
      ...SCREENED.flatMap(([unit, tambon, name, people]) =>
        repeat(people, () =>
          env.DB.prepare(
            `INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, unit_code, full_name, screener, summary_result)
             VALUES ('2570', 'run', ?, ?, ?, 'ประชากรสมมติ ห้ามแสดง', ?, 'ปกติ')`,
          ).bind(row++, tambon, unit, name),
        ),
      ),
      ...REGISTRY.flatMap(([doctor, tambon, moo, people]) =>
        repeat(people, () =>
          env.DB.prepare(
            `INSERT INTO personal_records (personal_id, cid_masked, cid_encrypted, cid_hmac, prefix,
               first_name, last_name, birth_year_be, address, moo, tambon, doctor1_name, is_active)
             VALUES (?, 'X-XXXX-XXXXX-XX-X', 'synthetic-cipher', 'synthetic-hmac', 'นาย',
               'ประชากรสมมติ', 'ห้ามแสดง', '2500', '99/9', ?, ?, ?, 1)`,
          ).bind(`uv-${row++}`, moo, tambon, doctor),
        ),
      ),
    ]);
    await signIn();
  });

  describe('scope', () => {
    it('gives every role that has the unit in scope the same list', async () => {
      const list = await load('staff');
      expect(list.volunteers).not.toHaveLength(0);
      for (const user of ['super', 'admin', 'head', 'both']) {
        expect(await load(user)).toEqual(list);
      }
    });

    it.each([
      ['a unit of someone else, for STAFF', 'staff', 'B'],
      ['a unit of someone else, for UNIT_ADMIN', 'head', 'B'],
      ['any unit, for a reader without an active unit', 'lost', 'A'],
      ['the marker of a reader without an active unit', 'lost', '__NO_UNIT__'],
      ['the district office, for its own account', 'office', 'OFFICE'],
      ['the district office, for ADMIN', 'admin', 'OFFICE'],
      ['a unit that does not exist, for SUPER_ADMIN', 'super', 'NONE'],
    ])('refuses %s, and names nobody', async (_, user, unit) => {
      const res = await request(user, `&unit=${unit}`);
      expect(res.status).toBe(403);
      expect(await res.text()).not.toContain('ทดสอบ');
    });

    it.each(['', '&unit=', '&unit=A,B', '&unit=A&unit=B'])(
      'answers for exactly one unit: "%s" is refused for every role',
      async (query) => {
        for (const user of ['super', 'admin', 'head', 'staff', 'both', 'lost']) {
          const res = await request(user, query);
          expect(res.status).toBe(400);
          expect(await res.text()).not.toContain('ทดสอบ');
        }
      },
    );

    it('names no อสม. of another unit, of no unit or of the district office', async () => {
      const names = (await load('both')).volunteers?.map(({ name }) => name) ?? [];
      expect(names.filter((name) => name.includes('สอง'))).toEqual(['นายสอง ทดสอบ']);
      expect(names.join()).not.toMatch(/ไร้หน่วย|สำนักงาน/);
      expect((await load('both', '&unit=B')).volunteers).toEqual([
        {
          name: 'นายสอง ทดสอบ',
          people: 1,
          sharedBy: 1,
          village: { tambon: 'บ้านหนุน', villageNo: 2, villageName: 'บ้านสอง' },
          ncdsDone: 0,
          carbDone: 0,
          screened: 0,
          waiting: 5,
          screenerHash: HASH,
          ...ALL_MISSING,
          nextSteps: { ...ALL_MISSING.nextSteps, elderly: screen(5) },
        },
      ]);
    });

    it('needs a login', async () => {
      const res = await createApp().request(
        `${ORIGIN}/api/dashboard/unit-volunteers?unit=A`,
        {},
        env,
      );
      expect(res.status).toBe(401);
    });
  });

  it('puts the three jobs of each อสม. side by side, fewest jobs and most waiting first', async () => {
    const one = { tambon: 'บ้านกลาง', villageNo: 1, villageName: 'บ้านหนึ่ง' };
    const three = { tambon: 'บ้านหนุน', villageNo: 3, villageName: 'บ้านสาม' };
    const nothing = {
      people: 1,
      sharedBy: 1,
      village: null,
      ncdsDone: 0,
      carbDone: 0,
      screened: 0,
      screenerHash: null,
      ...ALL_MISSING,
    };
    const shared = { ...nothing, people: 2, sharedBy: 2, ...NOT_KNOWN };
    const waitingWith = (people: number, steps: object = ALL_MISSING.nextSteps) => ({
      waiting: people,
      screenerHash: HASH,
      nextSteps: { ...steps, elderly: screen(people) },
    });
    expect(await load('staff')).toEqual({
      budgetYear: '2570',
      unitCode: 'A',
      isYearEnded: false,
      volunteers: [
        { ...nothing, name: 'นางสี่ ทดสอบ', ...waitingWith(4) },
        // Two spellings on the waiting list, and most of the people in care in village 3
        { ...nothing, name: 'นางหนึ่ง ทดสอบ', village: three, ...waitingWith(3) },
        { ...shared, name: 'นางคู่ ทดสอบ', waiting: 0, notOnReports: ['ncds'] },
        // On the นับคาร์บ report only: nothing is known of the NCDs items
        {
          ...nothing,
          name: 'นางห้า ทดสอบ',
          village: one,
          waiting: 0,
          notOnReports: ['ncds'],
          ncdsMissing: null,
          nextSteps: { ncds: null, carb: items(0, 1), elderly: null },
        },
        { ...shared, name: 'นางแฝด ทดสอบ', ncdsDone: 1, waiting: 0 },
        // The people in care live in a village of unit B
        {
          ...nothing,
          name: 'นายสอง ทดสอบ',
          ncdsDone: 3,
          carbDone: 1,
          ncdsMissing: [0, 3, 5],
          carbMissing: [0],
          ...waitingWith(2, { ncds: items(0), carb: items(0) }),
        },
        // One row for two people: what anyone of the name did, and nobody waiting
        { ...shared, name: 'นางซ้ำ ทดสอบ', ncdsDone: 2, screened: 1, waiting: 0 },
        {
          ...nothing,
          name: 'นางสาม ทดสอบ',
          ncdsDone: 6,
          carbDone: 2,
          screened: 3,
          waiting: 0,
          ncdsMissing: [],
          carbMissing: [],
          nextSteps: { ncds: null, carb: null, elderly: null },
        },
      ],
      waitingUnmatched: 6,
      registryStatus: 'ok',
    });
  });

  it.each([
    '',
    `&tambon=${encodeURIComponent('บ้านกลาง')}`,
    `&tambon=${encodeURIComponent('บ้านหนุน')}`,
  ])('adds up to the bars of the unit (filter "%s")', async (tambon) => {
    const res = await createApp({ now: () => NOW_MS }).request(
      `${ORIGIN}/api/dashboard/volunteers-started?budgetYear=2570&unit=A${tambon}`,
      { headers: { Cookie: `${HTTPS_SESSION_COOKIE_NAME}=${cookies.staff}` } },
      env,
    );
    const { total } = volunteersStartedResponseSchema.parse(await res.json());
    const list = await load('staff', `&unit=A${tambon}`);
    const sums = { volunteers: [0, 0, 0, 0], waiting: [0, 0, 0, 0] };
    for (const v of list.volunteers ?? []) {
      const jobs = [v.ncdsDone, v.carbDone, v.screened].filter((done) => done > 0).length;
      sums.volunteers[jobs]! += v.people;
      sums.waiting[jobs]! += v.waiting;
    }
    expect({ ...sums, waitingUnmatched: list.waitingUnmatched }).toEqual(total);
  });

  describe('from an อสม. to the people waiting with them (#175)', () => {
    const hashOf = async (user: string, unit: string, name: string) => {
      const { volunteers } = await load(user, `&unit=${unit}`);
      const hash = volunteers?.find((v) => v.name.includes(name))?.screenerHash;
      return hash ?? expect.fail(`no hash for ${name}`);
    };

    it.each(['', 'บ้านกลาง', 'บ้านหนุน'])(
      'lists as many people as wait on the row (tambon "%s")',
      async (tambon) => {
        const area = `&unit=A${tambon && `&tambon=${encodeURIComponent(tambon)}`}`;
        const { volunteers } = await load('staff', area);
        const opened = volunteers?.filter(({ waiting }) => waiting > 0) ?? [];
        expect(opened).not.toHaveLength(0);
        for (const { name, waiting, screenerHash } of opened) {
          const people = await loadPeople('staff', screenerHash ?? '', area);
          expect(people.total).toBe(waiting);
          // The elderly lists may leave the prefix out
          expect(name).toContain(people.volunteer);
        }
      },
    );

    it('still finds the people when the tambon changes to one that spells the name differently', async () => {
      const hash = await hashOf('staff', 'A', 'หนึ่ง');
      expect((await loadPeople('staff', hash)).total).toBe(3);
      for (const [tambon, people] of [
        ['บ้านกลาง', 2],
        ['บ้านหนุน', 1],
      ] as const) {
        const list = await loadPeople('staff', hash, `&tambon=${encodeURIComponent(tambon)}`);
        expect(list.total).toBe(people);
        expect(list.volunteer).toContain('หนึ่ง ทดสอบ');
      }
    });

    it('has no hash for an อสม. without anyone waiting, nor for a shared name', async () => {
      const { volunteers } = await load('staff');
      const closed = volunteers?.filter(({ screenerHash }) => screenerHash === null);
      expect(closed?.map(({ name }) => name)).toEqual([
        'นางคู่ ทดสอบ',
        'นางห้า ทดสอบ',
        'นางแฝด ทดสอบ',
        'นางซ้ำ ทดสอบ',
        'นางสาม ทดสอบ',
      ]);
    });

    it('returns no one for an อสม. outside the scope of the reader', async () => {
      const hash = await hashOf('both', 'B', 'สอง');
      expect((await loadPeople('both', hash)).total).toBe(5);
      for (const user of ['staff', 'head', 'lost']) {
        for (const query of ['', '&unit=B', '&unit=A,B']) {
          expect(await loadPeople(user, hash, query)).toMatchObject({
            records: [],
            total: 0,
            volunteer: null,
          });
        }
      }
    });

    it('needs the signing secret', async () => {
      const bare = { ...testEnv, SYNC_RUNNER_TOKEN: '', PERSONAL_PII_KEY: '' };
      expect((await request('staff', '&unit=A', bare)).status).toBe(503);
    });
  });

  it('still knows of a namesake in a tambon that is not chosen', async () => {
    const list = await load('staff', `&unit=A&tambon=${encodeURIComponent('บ้านกลาง')}`);
    expect(list.volunteers?.find(({ name }) => name.includes('แฝด'))).toMatchObject({
      name: 'นางแฝด ทดสอบ',
      people: 1,
      sharedBy: 2,
      village: null,
      waiting: 0,
    });
    // สี่ belongs to the other tambon
    expect(list.volunteers?.some(({ name }) => name.includes('สี่'))).toBe(false);
  });

  it('returns no citizen, national ID or count of the registry', async () => {
    const body = await (await request('admin', '&unit=A')).text();
    expect(body).not.toMatch(/ประชากรสมมติ|ห้ามแสดง|X-XXXX|synthetic|99\/9|aged|chronic|cid/);
  });

  it('keeps the list when the registry has nobody in the unit', async () => {
    await env.DB.prepare('UPDATE personal_records SET is_active = 0').run();
    const list = await load('staff');
    await env.DB.prepare('UPDATE personal_records SET is_active = 1').run();
    expect(list.registryStatus).toBe('empty');
    expect(list.volunteers).toHaveLength(8);
    expect(list.volunteers?.every(({ village }) => village === null)).toBe(true);
  });

  it('has no list while a job has no data for the year', async () => {
    await setSynced('CARB', null);
    const list = await load('staff');
    await setSynced('CARB', 'run');
    expect(list).toEqual({
      budgetYear: '2570',
      unitCode: 'A',
      isYearEnded: false,
      volunteers: null,
      waitingUnmatched: 0,
      registryStatus: null,
    });
  });

  it('has the missing items and no next step once the fiscal year has ended', async () => {
    const at = async (time: string) => {
      const now = Date.parse(time);
      cookies.late = (await createSession(env.DB, 'uv-staff@example.test', now)).rawToken;
      const res = await request('late', '&unit=A', testEnv, now);
      return unitVolunteersResponseSchema.parse(await res.json());
    };
    const running = await at('2027-09-30T23:59:00+07:00');
    const ended = await at('2027-10-01T00:00:00+07:00');
    const none = { ncds: null, carb: null, elderly: null };
    expect(running.isYearEnded).toBe(false);
    expect(running.volunteers?.[0]?.nextSteps).not.toEqual(none);
    expect(ended).toEqual({
      ...running,
      isYearEnded: true,
      volunteers: running.volunteers?.map((v) => ({ ...v, nextSteps: none })),
    });
    // The logins above ended the sessions of the others
    await signIn();
  });
});
