// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadExpectedEnvConfig, validateRedirectedWranglerConfig } from './deploy-worker.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const deployGuardScript = path.join(repoRoot, 'scripts', 'deploy-worker.mjs');

const tempDirs: string[] = [];

function createTempProject(opts: {
  redirectConfig?: Record<string, unknown> | null;
  distWranglerPath?: string;
  distWranglerJson?: Record<string, unknown>;
}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-deploy-guard-test-'));
  tempDirs.push(dir);

  const defaultWrangler = `{
    "name": "3doctor-dashboard-local",
    "vars": { "APP_ENV": "local" },
    "d1_databases": [
      {
        "binding": "DB",
        "database_name": "3doctor-dashboard-db-local",
        "database_id": "00000000-0000-0000-0000-000000000000",
        "migrations_dir": "migrations"
      }
    ],
    "env": {
      "staging": {
        "name": "3doctor-staging",
        "vars": { "APP_ENV": "staging" },
        "d1_databases": [
          {
            "binding": "DB",
            "database_name": "3doctor-dashboard-db-staging",
            "database_id": "11111111-2222-3333-4444-555555555555",
            "migrations_dir": "migrations"
          }
        ]
      },
      "production": {
        "name": "3doctor",
        "vars": { "APP_ENV": "production" },
        "d1_databases": [
          {
            "binding": "DB",
            "database_name": "3doctor-dashboard-db-production",
            "database_id": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
            "migrations_dir": "migrations"
          }
        ]
      }
    }
  }`;

  fs.writeFileSync(path.join(dir, 'wrangler.jsonc'), defaultWrangler, 'utf8');

  if (opts.redirectConfig !== null && opts.redirectConfig !== undefined) {
    const redirectDir = path.join(dir, '.wrangler', 'deploy');
    fs.mkdirSync(redirectDir, { recursive: true });
    fs.writeFileSync(
      path.join(redirectDir, 'config.json'),
      JSON.stringify(opts.redirectConfig),
      'utf8',
    );
  }

  if (opts.distWranglerPath && opts.distWranglerJson) {
    const fullDistPath = path.join(dir, opts.distWranglerPath);
    fs.mkdirSync(path.dirname(fullDistPath), { recursive: true });
    fs.writeFileSync(fullDistPath, JSON.stringify(opts.distWranglerJson), 'utf8');
  }

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('deploy-worker.mjs (Fail-Closed Deploy Guard, #41)', () => {
  it('CLI fails fast on invalid or "local" target environment', () => {
    const res = spawnSync(process.execPath, [deployGuardScript, 'local'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Usage: node scripts/deploy-worker.mjs <staging|production>');
  });

  it('rejects a local redirect config targeting 3doctor-dashboard-local / dummy D1 UUID', () => {
    const dir = createTempProject({
      redirectConfig: { configPath: '../../dist/3doctor_dashboard_local/wrangler.json' },
      distWranglerPath: 'dist/3doctor_dashboard_local/wrangler.json',
      distWranglerJson: {
        name: '3doctor-dashboard-local',
        vars: { APP_ENV: 'local' },
        d1_databases: [
          {
            binding: 'DB',
            database_name: '3doctor-dashboard-db-local',
            database_id: '00000000-0000-0000-0000-000000000000',
          },
        ],
      },
    });

    const expected = loadExpectedEnvConfig(dir, 'staging');
    const errors = validateRedirectedWranglerConfig(dir, 'staging', expected);
    expect(errors.join('\n')).toContain('3doctor-dashboard-local');
    expect(errors.join('\n')).toContain('targetEnvironment');
    expect(errors.join('\n')).toContain('database_id');
  });

  it('rejects mismatched Worker name, targetEnvironment, APP_ENV, or D1 database_id across environments', () => {
    const dir = createTempProject({
      redirectConfig: { configPath: '../../dist/3doctor_dashboard_local/wrangler.json' },
      distWranglerPath: 'dist/3doctor_dashboard_local/wrangler.json',
      distWranglerJson: {
        name: '3doctor-staging',
        targetEnvironment: 'staging',
        vars: { APP_ENV: 'staging' },
        d1_databases: [
          {
            binding: 'DB',
            database_name: '3doctor-dashboard-db-staging',
            database_id: '11111111-2222-3333-4444-555555555555',
          },
        ],
      },
    });

    const expectedProd = loadExpectedEnvConfig(dir, 'production');
    const errors = validateRedirectedWranglerConfig(dir, 'production', expectedProd);
    expect(errors.join('\n')).toContain('expected Worker name "3doctor"');
    expect(errors.join('\n')).toContain('expected targetEnvironment "production"');
    expect(errors.join('\n')).toContain('expected vars.APP_ENV "production"');
    expect(errors.join('\n')).toContain('database_id');
  });

  it('passes when redirected dist wrangler.json matches target environment 100%', () => {
    const dir = createTempProject({
      redirectConfig: { configPath: '../../dist/3doctor_dashboard_local/wrangler.json' },
      distWranglerPath: 'dist/3doctor_dashboard_local/wrangler.json',
      distWranglerJson: {
        name: '3doctor-staging',
        targetEnvironment: 'staging',
        vars: { APP_ENV: 'staging' },
        d1_databases: [
          {
            binding: 'DB',
            database_name: '3doctor-dashboard-db-staging',
            database_id: '11111111-2222-3333-4444-555555555555',
          },
        ],
      },
    });

    const expectedStaging = loadExpectedEnvConfig(dir, 'staging');
    expect(validateRedirectedWranglerConfig(dir, 'staging', expectedStaging)).toEqual([]);

    const cliRes = spawnSync(
      process.execPath,
      [deployGuardScript, 'staging', '--verify-redirect-only'],
      { cwd: dir, encoding: 'utf8' },
    );
    expect(cliRes.status).toBe(0);
    expect(cliRes.stdout).toContain('Deploy redirect verified for "staging" (3doctor-staging)');
  });
});
