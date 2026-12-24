#!/usr/bin/env node
/**
 * Operator-issued Test Sessions for local and Staging (ADR-0015, #54).
 *
 * Writes a real session row for a fixed test account to D1 and saves the matching
 * cookie as a Playwright storage-state file, so signed-in pages can be checked
 * without Google login. The Worker treats it like any other session.
 *
 * Usage:
 *   pnpm test-session create --env local --role <STAFF|UNIT_ADMIN|ADMIN|SUPER_ADMIN> [--unit <code>[,<code>]]
 *   pnpm test-session create --env staging --role <STAFF|UNIT_ADMIN> --url <origin> [--unit <code>[,<code>]]
 *   pnpm test-session revoke --env <local|staging>
 *
 * `--url` is the Staging origin the cookie belongs to; it defaults to $WORKER_URL.
 * Production is always refused. The saved file is a credential until `revoke`.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadExpectedEnvConfig } from './deploy-worker.mjs';
import {
  buildCreateStatements,
  buildRevokeStatements,
  buildStorageState,
  createSessionToken,
  TEST_ACCOUNT_BY_ROLE,
  UNIT_LOOKUP_SQL,
} from './lib/test-session-contract.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DUMMY_DB_ID = '00000000-0000-0000-0000-000000000000';
const UNIT_SCOPED_ROLES = ['STAFF', 'UNIT_ADMIN'];
const ROLES_BY_ENV = {
  local: [...UNIT_SCOPED_ROLES, 'ADMIN', 'SUPER_ADMIN'],
  staging: UNIT_SCOPED_ROLES,
};
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function parseCommand(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      env: { type: 'string' },
      role: { type: 'string' },
      unit: { type: 'string' },
      url: { type: 'string' },
    },
  });
  const [command, ...extra] = positionals;
  if ((command !== 'create' && command !== 'revoke') || extra.length > 0) {
    throw new Error('Usage: pnpm test-session <create|revoke> --env <local|staging> ...');
  }
  if (!Object.hasOwn(ROLES_BY_ENV, values.env ?? '')) {
    throw new Error('--env is required and must be "local" or "staging".');
  }
  if (command === 'revoke') {
    if (values.role !== undefined || values.unit !== undefined || values.url !== undefined) {
      throw new Error('revoke ends every Test Session; it accepts only --env.');
    }
    return { command, env: values.env };
  }

  const allowedRoles = ROLES_BY_ENV[values.env];
  if (!allowedRoles.includes(values.role)) {
    throw new Error(`--role is required and must be one of ${allowedRoles.join(', ')}.`);
  }
  if (values.unit !== undefined && !UNIT_SCOPED_ROLES.includes(values.role)) {
    throw new Error(`--unit does not apply to ${values.role}, which is district-wide.`);
  }
  if (values.url !== undefined && values.env === 'local') {
    throw new Error('--url applies only to --env staging.');
  }
  return { command, env: values.env, role: values.role, unit: values.unit, url: values.url };
}

/** Fails closed unless the Staging database is configured and provably not Production. */
function loadStagingConfig(cwd) {
  const databaseId = (config) =>
    String(config.d1_databases?.find((d) => d.binding === 'DB')?.database_id ?? '')
      .trim()
      .toLowerCase();
  const staging = loadExpectedEnvConfig(cwd, 'staging');
  const stagingId = databaseId(staging);
  const productionId = databaseId(loadExpectedEnvConfig(cwd, 'production'));
  if (!stagingId || stagingId === DUMMY_DB_ID) {
    throw new Error('Staging database ID is missing or is the dummy ID.');
  }
  if (!productionId || stagingId === productionId) {
    throw new Error('Staging database ID cannot be told apart from Production.');
  }
  return staging;
}

/** The cookie must only ever be saved for the Staging Worker's own host. */
function resolveStagingHost(rawUrl, workerName) {
  const url = URL.parse(rawUrl ?? '');
  if (!url || url.protocol !== 'https:' || !url.hostname.startsWith(`${workerName}.`)) {
    throw new Error(`--url (or WORKER_URL) must be the Staging origin, https://${workerName}.<…>.`);
  }
  return url.hostname;
}

function spawnWrangler(cwd, args) {
  // An inherited CLOUDFLARE_ENV must never pick the environment for this script
  const env = { ...process.env };
  delete env.CLOUDFLARE_ENV;
  const res = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`wrangler exited with ${res.status}\n${res.stderr}${res.stdout}`.trim());
  }
  return res.stdout;
}

/** Resolves `--unit` (default: first active unit) to active codes and the tambons they cover. */
function resolveUnits(requested, rows) {
  const activeCodes = new Set(rows.map((r) => r.code));
  if (activeCodes.size === 0) {
    throw new Error('No active units in this database. For local, run pnpm db:prepare:local.');
  }
  const units =
    requested === undefined
      ? [...activeCodes].slice(0, 1)
      : [...new Set(requested.split(',').map((code) => code.trim()))];
  const unknown = units.filter((code) => !activeCodes.has(code));
  if (unknown.length > 0) {
    throw new Error(`--unit must name active units; not active: "${unknown.join(', ')}".`);
  }
  const covered = rows.filter((r) => units.includes(r.code) && r.tambon).map((r) => r.tambon);
  return { units, tambons: [...new Set(covered)].sort() };
}

async function createTestSession(opts, { execute, hosts, stateDir, out }) {
  const { units, tambons } = UNIT_SCOPED_ROLES.includes(opts.role)
    ? resolveUnits(opts.unit, execute(UNIT_LOOKUP_SQL))
    : { units: [], tambons: [] };
  const { rawToken, tokenHash } = await createSessionToken();

  // Write the file first, so a session never exists without the file that uses it
  const file = path.join(stateDir, `${opts.env}-${opts.role.toLowerCase()}.json`);
  const pendingFile = `${file}.${process.pid}.tmp`;
  const state = buildStorageState({ env: opts.env, hosts, rawToken, nowMs: Date.now() });
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(pendingFile, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    execute(buildCreateStatements({ role: opts.role, units, tambons, tokenHash }).join('; '));
    fs.renameSync(pendingFile, file);
  } finally {
    fs.rmSync(pendingFile, { force: true });
  }

  out(`Test Session ready on ${opts.env}: ${TEST_ACCOUNT_BY_ROLE[opts.role]}`);
  out(`  units: ${units.join(',') || '(district-wide)'}`);
  out(`  browser state (a credential, keep it private): ${file}`);
  out(`  open it with:  playwright-cli state-load ${file}`);
  out(`  when finished: pnpm test-session revoke --env ${opts.env}`);
}

export async function runTestSession(argv, deps = {}) {
  const {
    cwd = REPO_ROOT,
    stateDir = path.join(os.homedir(), '.config', '3doctor-test-session'),
    env = process.env,
    runWrangler = (args) => spawnWrangler(cwd, args),
    out = console.log,
    err = console.error,
  } = deps;
  try {
    const opts = parseCommand(argv);
    let hosts = LOCAL_HOSTS;
    let target = ['--local'];
    if (opts.env === 'staging') {
      const staging = loadStagingConfig(cwd);
      target = ['--remote', '--env', 'staging'];
      if (opts.command === 'create') {
        hosts = [resolveStagingHost(opts.url ?? env.WORKER_URL, staging.name)];
      }
    }

    // `DB` + explicit --config resolves to the database ID checked above, never a name lookup
    const config = path.join(cwd, 'wrangler.jsonc');
    const execute = (sql) => {
      const args = ['d1', 'execute', 'DB', ...target, '--config', config, '--json'];
      return JSON.parse(runWrangler([...args, '--command', sql]))[0].results;
    };

    if (opts.command === 'create') {
      await createTestSession(opts, { execute, hosts, stateDir, out });
    } else {
      execute(buildRevokeStatements().join('; '));
      out(`All Test Sessions on ${opts.env} are ended and their accounts are inactive.`);
    }
    return 0;
  } catch (error) {
    err(`Test Session failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runTestSession(process.argv.slice(2));
}
