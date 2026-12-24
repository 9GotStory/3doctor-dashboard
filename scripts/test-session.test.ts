// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runTestSession } from './test-session.mjs';

const STAGING_DB_ID = '11111111-2222-3333-4444-555555555555';
const PRODUCTION_DB_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const DUMMY_DB_ID = '00000000-0000-0000-0000-000000000000';
const STAGING_URL = 'https://3doctor-staging.example.workers.dev';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-session-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function writeWranglerConfig(stagingId?: string, productionId?: string) {
  const db = (id?: string) => (id === undefined ? [] : [{ binding: 'DB', database_id: id }]);
  fs.writeFileSync(
    path.join(root, 'wrangler.jsonc'),
    JSON.stringify({
      env: {
        staging: { name: '3doctor-staging', d1_databases: db(stagingId) },
        production: { name: '3doctor', d1_databases: db(productionId) },
      },
    }),
  );
}

/** Runs the CLI against a stubbed Wrangler that answers the unit lookup like D1 does. */
async function run(argv: string[], opts: { failWrites?: boolean; env?: object } = {}) {
  const calls: string[][] = [];
  const output: string[] = [];
  const stateDir = path.join(root, 'state');
  const code = await runTestSession(argv, {
    cwd: root,
    stateDir,
    env: { ...opts.env },
    out: (line) => output.push(line),
    err: (line) => output.push(line),
    runWrangler: (args) => {
      calls.push(args);
      const sql = args[args.indexOf('--command') + 1] ?? '';
      if (sql.startsWith('SELECT')) {
        return JSON.stringify([
          {
            success: true,
            results: [
              { code: '00588', tambon: 'บ้านกลาง' },
              { code: '00588', tambon: 'ห้วยหม้าย' },
              { code: '00589', tambon: 'บ้านหนุน' },
            ],
          },
        ]);
      }
      if (opts.failWrites) throw new Error('D1 write failed');
      return JSON.stringify([{ success: true, results: [] }]);
    },
  });
  return { code, calls, output: output.join('\n'), stateDir };
}

describe('test-session.mjs (ADR-0015, #54)', () => {
  describe('refuses before Wrangler runs', () => {
    it.each([
      ['production', ['create', '--env', 'production', '--role', 'STAFF']],
      ['production revoke', ['revoke', '--env', 'production']],
      ['an unknown environment', ['create', '--env', 'prod', '--role', 'STAFF']],
      ['a missing environment', ['create', '--role', 'STAFF']],
      ['a missing role', ['create', '--env', 'local']],
      ['an unknown role', ['create', '--env', 'local', '--role', 'OWNER']],
      ['ADMIN on staging', ['create', '--env', 'staging', '--role', 'ADMIN', '--url', STAGING_URL]],
      [
        'SUPER_ADMIN on staging',
        ['create', '--env', 'staging', '--role', 'SUPER_ADMIN', '--url', STAGING_URL],
      ],
      ['units for a district role', ['create', '--env', 'local', '--role', 'ADMIN', '--unit', '1']],
      ['a role on revoke', ['revoke', '--env', 'local', '--role', 'STAFF']],
      ['an unknown command', ['extend', '--env', 'local']],
      ['an unknown flag', ['revoke', '--env', 'local', '--remote']],
      ['staging without a URL', ['create', '--env', 'staging', '--role', 'STAFF']],
      [
        'the Production host as the staging URL',
        [
          'create',
          '--env',
          'staging',
          '--role',
          'STAFF',
          '--url',
          'https://3doctor.example.workers.dev',
        ],
      ],
      [
        'a staging URL outside workers.dev',
        [
          'create',
          '--env',
          'staging',
          '--role',
          'STAFF',
          '--url',
          'https://3doctor-staging.example.test',
        ],
      ],
      [
        'a plain HTTP staging URL',
        [
          'create',
          '--env',
          'staging',
          '--role',
          'STAFF',
          '--url',
          'http://3doctor-staging.example.workers.dev',
        ],
      ],
    ])('%s', async (_label, argv) => {
      writeWranglerConfig(STAGING_DB_ID, PRODUCTION_DB_ID);
      const res = await run(argv);
      expect(res.code).toBe(1);
      expect(res.calls).toEqual([]);
    });

    it.each([
      ['is missing', undefined, PRODUCTION_DB_ID],
      ['is the dummy ID', DUMMY_DB_ID, PRODUCTION_DB_ID],
      ['equals the Production ID', PRODUCTION_DB_ID, PRODUCTION_DB_ID],
      [
        'equals the Production ID in another case',
        PRODUCTION_DB_ID.toUpperCase(),
        PRODUCTION_DB_ID,
      ],
      ['cannot be compared with Production', STAGING_DB_ID, undefined],
    ])('when the Staging database ID %s', async (_label, stagingId, productionId) => {
      writeWranglerConfig(stagingId, productionId);
      for (const argv of [
        ['create', '--env', 'staging', '--role', 'STAFF', '--url', STAGING_URL],
        ['revoke', '--env', 'staging'],
      ]) {
        const res = await run(argv);
        expect(res.code).toBe(1);
        expect(res.calls).toEqual([]);
      }
    });
  });

  describe('create', () => {
    const createStaging = ['create', '--env', 'staging', '--role', 'STAFF', '--url', STAGING_URL];

    function readState(res: { output: string; stateDir: string }) {
      const [name] = fs.readdirSync(res.stateDir);
      const file = path.join(res.stateDir, name ?? '');
      expect(res.output).toContain(file);
      return { file, state: JSON.parse(fs.readFileSync(file, 'utf8')) };
    }

    beforeEach(() => writeWranglerConfig(STAGING_DB_ID, PRODUCTION_DB_ID));

    it('saves a private browser-state file and never reveals the raw token', async () => {
      const res = await run(createStaging);
      expect(res.code).toBe(0);

      const { file, state } = readState(res);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(state.cookies).toHaveLength(1);
      expect(state.cookies[0]).toMatchObject({
        name: '__Host-3doctor_session',
        domain: '3doctor-staging.example.workers.dev',
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      });

      const rawToken = state.cookies[0].value;
      expect(rawToken).toMatch(/^[\w-]{43}$/);
      expect(res.output).not.toContain(rawToken);
      expect(JSON.stringify(res.calls)).not.toContain(rawToken);
    });

    it('targets only the verified Staging database', async () => {
      const res = await run(createStaging);
      expect(res.calls.length).toBeGreaterThan(0);
      for (const args of res.calls) {
        expect(args.slice(0, 3)).toEqual(['d1', 'execute', 'DB']);
        expect(args).toContain('--remote');
        expect(args).not.toContain('--local');
        expect(args[args.indexOf('--env') + 1]).toBe('staging');
        expect(args[args.indexOf('--config') + 1]).toBe(path.join(root, 'wrangler.jsonc'));
      }
    });

    it.each(['STAFF', 'UNIT_ADMIN', 'ADMIN', 'SUPER_ADMIN'])(
      'creates %s on the local database only, for both loopback hosts',
      async (role) => {
        const res = await run(['create', '--env', 'local', '--role', role]);
        expect(res.code).toBe(0);
        for (const args of res.calls) {
          expect(args).toContain('--local');
          expect(args).not.toContain('--remote');
        }
        const { cookies } = readState(res).state;
        expect(cookies.map((c: { domain: string }) => c.domain)).toEqual([
          'localhost',
          '127.0.0.1',
        ]);
        for (const cookie of cookies) {
          expect(cookie).toMatchObject({ name: '3doctor_session', secure: false });
        }
      },
    );

    it('takes the Staging origin from WORKER_URL when --url is omitted', async () => {
      const res = await run(createStaging.slice(0, -2), { env: { WORKER_URL: STAGING_URL } });
      expect(res.code).toBe(0);
    });

    it('defaults to the first active unit and accepts several units', async () => {
      const first = await run(['create', '--env', 'local', '--role', 'STAFF']);
      expect(first.output).toContain('00588');
      expect(first.output).not.toContain('00589');

      const both = await run([
        'create',
        '--env',
        'local',
        '--role',
        'UNIT_ADMIN',
        '--unit',
        '00589, 00588',
      ]);
      expect(both.output).toContain('00589,00588');
    });

    it.each(['99999', '00588,99999', ''])(
      'refuses --unit "%s" when a unit is not active, without writing',
      async (unit) => {
        const res = await run(['create', '--env', 'local', '--role', 'STAFF', '--unit', unit]);
        expect(res.code).toBe(1);
        expect(res.calls).toHaveLength(1);
        expect(fs.existsSync(res.stateDir)).toBe(false);
      },
    );

    it('keeps no new browser-state file when the D1 write fails', async () => {
      const res = await run(['create', '--env', 'local', '--role', 'STAFF'], { failWrites: true });
      expect(res.code).toBe(1);
      expect(fs.readdirSync(res.stateDir)).toEqual([]);
    });

    it('replaces an earlier file for the same role, keeping it private', async () => {
      const argv = ['create', '--env', 'local', '--role', 'STAFF'];
      const { file, state } = readState(await run(argv));
      fs.chmodSync(file, 0o644);
      const next = readState(await run(argv));
      expect(next.file).toBe(file);
      expect(next.state.cookies[0].value).not.toBe(state.cookies[0].value);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    });
  });

  it('names only test accounts in every write to users and sessions', async () => {
    writeWranglerConfig(STAGING_DB_ID, PRODUCTION_DB_ID);
    const roles = ['STAFF', 'UNIT_ADMIN', 'ADMIN', 'SUPER_ADMIN'];
    const runs = [
      ...roles.map((role) => ['create', '--env', 'local', '--role', role]),
      ['revoke', '--env', 'local'],
    ];
    for (const argv of runs) {
      const { calls } = await run(argv);
      const sql = calls.at(-1)?.at(-1) ?? '';
      const writes = sql.split('; ').filter((s) => /\b(?:users|sessions)\b/.test(s));
      expect(writes.length).toBeGreaterThanOrEqual(2);
      for (const statement of writes) {
        const emails = statement.match(/[\w.+-]+@[\w.-]+/g) ?? [];
        expect(emails.length).toBeGreaterThan(0);
        for (const email of emails) {
          expect(email).toMatch(/^test-(?:staff|unit-admin|admin|super-admin)@offline\.invalid$/);
        }
      }
    }
  });

  it('revoke writes once to the chosen environment', async () => {
    writeWranglerConfig(STAGING_DB_ID, PRODUCTION_DB_ID);
    const staging = await run(['revoke', '--env', 'staging']);
    expect(staging.code).toBe(0);
    expect(staging.calls).toHaveLength(1);
    expect(staging.calls[0]).toContain('--remote');

    const local = await run(['revoke', '--env', 'local']);
    expect(local.calls).toHaveLength(1);
    expect(local.calls[0]).toContain('--local');
  });
});
