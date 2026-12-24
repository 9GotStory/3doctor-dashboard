// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../src/shared/index';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readRepoFile = (file: string) => fs.readFileSync(path.join(repoRoot, file), 'utf8');

describe('release metadata', () => {
  it('publishes the same stable version in package.json and APP_VERSION', () => {
    const { version } = JSON.parse(readRepoFile('package.json')) as { version: string };

    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_VERSION).toBe(version);
  });

  it('describes the app in Thai before React loads', () => {
    const html = readRepoFile('index.html');

    expect(html).toContain('<title>3Doctor สสอ.สอง</title>');
    expect(html).toMatch(/<meta\s+name="description"\s+content="[^"]*[ก-๙][^"]*"\s*\/>/);
  });
});

describe('rollout wizard (scripts/rollout-wizard.sh)', () => {
  const wizard = readRepoFile('scripts/rollout-wizard.sh');

  it('is valid bash', () => {
    const result = spawnSync('bash', ['-n', path.join(repoRoot, 'scripts', 'rollout-wizard.sh')]);
    expect(result.status).toBe(0);
  });

  it('configures all six Worker secrets', () => {
    for (const secret of [
      'OAUTH_CLIENT_ID',
      'OAUTH_CLIENT_SECRET',
      'LOGIN_PID',
      'LOGIN_PASSWORD',
      'SYNC_RUNNER_TOKEN',
      'PERSONAL_PII_KEY',
    ]) {
      expect(wizard).toContain(`"${secret}"`);
    }
  });

  it('deploys only through the guarded script, after offering migrations', () => {
    expect(wizard).toContain('pnpm "deploy:${target_env}"');
    expect(wizard).not.toMatch(/wrangler deploy/);
    expect(wizard).toContain('d1 migrations apply');
    expect(wizard).toContain('migrations/*.sql');
    expect(wizard.indexOf('d1 migrations apply')).toBeLessThan(
      wizard.indexOf('pnpm "deploy:${target_env}"'),
    );
  });

  it('points operators to the daily and weekly systemd timers', () => {
    expect(wizard).toContain('3doctor-sync.timer');
    expect(wizard).toContain('3doctor-personal-sync.timer');
    expect(wizard).toContain('docs/deployment.md');
    expect(wizard).not.toMatch(/crontab/);
  });
});
