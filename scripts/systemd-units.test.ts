// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const unitDir = path.join(scriptsDir, 'systemd');
const readUnit = (name: string) => fs.readFileSync(path.join(unitDir, name), 'utf8');

/** Reads `Key=value` lines and rejects the wrapped lines that systemd silently ignores. */
function parseUnit(name: string): Map<string, string> {
  const settings = new Map<string, string>();
  for (const line of readUnit(name).split('\n')) {
    if (line === '' || line.startsWith('#') || /^\[\w+\]$/.test(line)) continue;
    const match = /^([A-Z]\w*)=(.*)$/.exec(line);
    if (!match) throw new Error(`${name}: systemd would ignore this line: ${line}`);
    settings.set(match[1]!, match[2]!);
  }
  return settings;
}

const HOUR = 3600;
const DAY = 24 * HOUR;

function toSeconds(value: string | undefined): number {
  const match = /^(\d+)(min|h|d)$/.exec(value ?? '');
  if (!match) throw new Error(`Unexpected time span: ${value}`);
  return Number(match[1]) * { min: 60, h: HOUR, d: DAY }[match[2] as 'min' | 'h' | 'd'];
}

describe.each([
  {
    unit: '3doctor-sync',
    module: 'ALL',
    schedule: '*-*-* 08:00:00',
    period: DAY,
    longestRun: 0.25 * HOUR,
  },
  {
    unit: '3doctor-personal-sync',
    module: 'PERSONAL',
    schedule: 'Sun *-*-* 03:00:00',
    period: 7 * DAY,
    longestRun: 2 * HOUR,
  },
])('scheduled sync unit $unit', ({ unit, module, schedule, period, longestRun }) => {
  it('runs the Sync Checkout and nothing from a development checkout', () => {
    const service = parseUnit(`${unit}.service`);

    expect(service.get('WorkingDirectory')).toBe('%h/.local/share/3doctor-sync/app');
    expect(service.get('ExecStart')).toMatch(
      /^%h\/\.local\/share\/3doctor-sync\/node scripts\/th-sync-runner\.mjs /,
    );
    expect(readUnit(`${unit}.service`)).not.toMatch(/\/home\/|\/dev\//);
  });

  it('passes options that the runner accepts, without --force', () => {
    const argv = parseUnit(`${unit}.service`).get('ExecStart')!.split(' ').slice(2);

    expect(argv.slice(0, 2)).toEqual(['--module', module]);
    expect(argv).not.toContain('--force');
    // --help parses every option before it and exits without any network request.
    const help = spawnSync(
      process.execPath,
      [path.join(scriptsDir, 'th-sync-runner.mjs'), ...argv, '--help'],
      { env: {}, encoding: 'utf8' },
    );
    expect(help.stderr).toBe('');
    expect(help.status).toBe(0);
  });

  it('retries a failed run, then alerts once', () => {
    const service = parseUnit(`${unit}.service`);

    expect(service.get('Restart')).toBe('on-failure');
    expect(service.get('OnFailure')).toBe('3doctor-sync-alert@%p.service');
    // The default mode runs OnFailure= after every failed attempt.
    expect(service.get('RestartMode')).toBe('direct');
  });

  it('uses up its retries before the next scheduled run', () => {
    const service = parseUnit(`${unit}.service`);
    const attempts = Number(service.get('StartLimitBurst'));
    const window = toSeconds(service.get('StartLimitIntervalSec'));
    const retrySpan = attempts * toSeconds(service.get('RestartSec'));

    expect(attempts).toBeGreaterThan(1);
    // A window shorter than the retries never reaches the limit, so it would retry forever.
    expect(window).toBeGreaterThan(retrySpan + attempts * longestRun);
    // The window also refuses scheduled runs. Keep it short, so that a late catch-up run
    // that fails does not block the next one.
    expect(window).toBeLessThanOrEqual(period / 4);
  });

  it('keeps its schedule and catches up after downtime', () => {
    const timer = parseUnit(`${unit}.timer`);

    expect(timer.get('OnCalendar')).toBe(`${schedule} Asia/Bangkok`);
    expect(timer.get('Persistent')).toBe('true');
    expect(timer.get('WantedBy')).toBe('timers.target');
  });
});

describe('Personal Registry refresh cycle (#64)', () => {
  it('refreshes all of about 32,700 people every two weekly runs', () => {
    const argv = parseUnit('3doctor-personal-sync.service').get('ExecStart')!.split(' ');
    const option = (name: string) => Number(argv[argv.indexOf(name) + 1]);

    expect(2 * option('--detail-limit')).toBeGreaterThan(32_700);
    // At 14 days or more, the run two weeks later could start too early and skip people.
    expect(option('--refresh-older-than-days')).toBeGreaterThan(7);
    expect(option('--refresh-older-than-days')).toBeLessThan(14);
  });
});

describe('sync failure alert (3doctor-sync-alert@.service)', () => {
  it('keeps trying until a desktop session can show the notification', () => {
    const alert = parseUnit('3doctor-sync-alert@.service');

    expect(alert.get('ExecStart')).toMatch(/^\/usr\/bin\/notify-send /);
    expect(alert.get('Restart')).toBe('on-failure');
    expect(alert.get('StartLimitIntervalSec')).toBe('0');
  });

  it('cannot read the runner credentials', () => {
    expect(readUnit('3doctor-sync-alert@.service')).not.toMatch(/EnvironmentFile|prod\.env/);
  });
});
