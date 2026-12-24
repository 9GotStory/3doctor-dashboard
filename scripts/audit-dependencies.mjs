#!/usr/bin/env node
/**
 * Online check of production dependencies against known vulnerabilities (#63).
 *
 * `pnpm audit` exits 1 both when it finds a vulnerability and when the registry
 * cannot answer. This wrapper gives the two cases different exit codes.
 *
 * Needs the network, so it is not part of `pnpm verify`.
 *
 * Usage:
 *   node scripts/audit-dependencies.mjs
 *
 * Exit codes:
 *   0  no high or critical vulnerability
 *   1  at least one high or critical vulnerability
 *   2  the audit did not complete, so nothing is known either way
 */

import { spawnSync } from 'node:child_process';

const audit = spawnSync('pnpm', ['audit', '--prod', '--audit-level', 'high', '--json'], {
  encoding: 'utf8',
});

let report;
try {
  report = JSON.parse(audit.stdout);
} catch {
  // An outage can leave stdout empty. The cause is then on stderr.
}

if (!report?.advisories) {
  console.error(report?.error?.message ?? audit.error?.message ?? audit.stderr);
  console.error(
    '⚠️ AUDIT INCOMPLETE: no result from the registry. This is not a finding; run it again.',
  );
  process.exitCode = 2;
} else if (audit.status === 0) {
  console.log('✅ No high or critical vulnerability in production dependencies.');
} else {
  for (const advisory of Object.values(report.advisories)) {
    const { severity, module_name, patched_versions, title, url } = advisory;
    console.error(`${severity}: ${module_name} (fixed in ${patched_versions}): ${title}\n  ${url}`);
  }
  console.error('❌ VULNERABLE: upgrade the packages above.');
  process.exitCode = 1;
}
