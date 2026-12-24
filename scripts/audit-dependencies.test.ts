// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'audit-dependencies.mjs');

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Runs the audit with a stand-in `pnpm` that replays output recorded from pnpm 12.30.1. */
function runAudit(pnpm: { stdout?: string; stderr?: string; status: number }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-dependencies-'));
  tempDirs.push(dir);
  fs.writeFileSync(
    path.join(dir, 'pnpm'),
    `#!${process.execPath}
process.stdout.write(${JSON.stringify(pnpm.stdout ?? '')});
process.stderr.write(${JSON.stringify(pnpm.stderr ?? '')});
process.exitCode = ${pnpm.status};
`,
    { mode: 0o755 },
  );
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: { PATH: dir },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

const FINDING = JSON.stringify({
  advisories: {
    '1254464': {
      title: 'pnpm v12 global-virtual-store escape',
      module_name: 'pnpm',
      patched_versions: '>=12.10.0',
      severity: 'critical',
      url: 'https://github.com/advisories/GHSA-jg5c-8mvg-5wph',
    },
  },
  metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 1 } },
});

describe('audit-dependencies', () => {
  it('exits 1 and names the package, fix and advisory when a vulnerability is found', () => {
    const { status, output } = runAudit({ stdout: FINDING, status: 1 });

    expect(status).toBe(1);
    expect(output).toContain('VULNERABLE');
    expect(output).toContain('critical');
    expect(output).toContain('pnpm');
    expect(output).toContain('>=12.10.0');
    expect(output).toContain('https://github.com/advisories/GHSA-jg5c-8mvg-5wph');
  });

  it('says so when a vulnerability has no fixed version', () => {
    const { status, output } = runAudit({
      stdout: FINDING.replace('">=12.10.0"', 'null'),
      status: 1,
    });

    expect(status).toBe(1);
    expect(output).toContain('no fixed version');
    expect(output).not.toContain('null');
  });

  it.each([
    [
      'an error report',
      {
        stdout: JSON.stringify({
          error: {
            code: 'ERR_PNPM_AUDIT_BAD_RESPONSE',
            message: 'Failed to request the audit endpoint: Connection refused',
          },
        }),
      },
      'Connection refused',
    ],
    [
      'no report at all',
      { stderr: 'Error: ERR_PNPM_AUDIT_BAD_RESPONSE\n  x The audit endpoint responded with 500' },
      'responded with 500',
    ],
  ])('exits 2 with the cause when a registry outage gives %s', (_case, pnpm, cause) => {
    const { status, output } = runAudit({ ...pnpm, status: 1 });

    expect(status).toBe(2);
    expect(output).toContain('AUDIT INCOMPLETE');
    expect(output).toContain(cause);
    expect(output).not.toContain('VULNERABLE');
  });

  it('exits 0 when the registry reports no vulnerability', () => {
    const { status, output } = runAudit({
      stdout: JSON.stringify({
        advisories: {},
        metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0 } },
      }),
      status: 0,
    });

    expect(status).toBe(0);
    expect(output).toContain('No high or critical');
  });
});
