/**
 * Automated positive & negative path tests for Fail-Closed Deployment Guards
 * (`deploy.sh` and `deploy.ps1`).
 *
 * Uses isolated temporary Git repos and mock `npm` / `clasp` executables on PATH.
 * NEVER runs real `clasp push`, `clasp version`, or `clasp redeploy`.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEPLOY_SH = path.join(REPO_ROOT, 'deploy.sh');
const DEPLOY_PS1 = path.join(REPO_ROOT, 'deploy.ps1');

function createTempSandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '3doctor-deploy-guard-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const repoDir = path.join(root, 'repo');
  const binDir = path.join(root, 'mock-bin');
  const logFile = path.join(root, 'clasp-calls.log');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.mkdirSync(binDir, { recursive: true });

  const git = (...args) =>
    execFileSync('git', args, {
      cwd: repoDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Synthetic Tester',
        GIT_AUTHOR_EMAIL: 'tester@example.test',
        GIT_COMMITTER_NAME: 'Synthetic Tester',
        GIT_COMMITTER_EMAIL: 'tester@example.test',
      },
    }).trim();

  git('init', '-b', 'main');
  fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'appsscript.json'), '{"runtimeVersion":"V8"}\n');
  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 1; }\n');
  fs.writeFileSync(path.join(repoDir, 'src', 'Tests.gs'), 'function runAllTests() { return { passed: 1, failed: 0 }; }\n');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Synthetic Repo\n');
  fs.copyFileSync(DEPLOY_SH, path.join(repoDir, 'deploy.sh'));
  fs.copyFileSync(DEPLOY_PS1, path.join(repoDir, 'deploy.ps1'));
  git('add', '.');
  git('commit', '-m', 'chore: initial baseline');
  const baselineSha = git('rev-parse', 'HEAD');

  function writeMockBin({ verifyExitCode = 0, versionOutput = 'Created version 42.' } = {}) {
    const mockNpm = `#!/bin/sh
echo "mock-npm $*" >> "${logFile}"
exit ${verifyExitCode}
`;
    const mockClasp = `#!/bin/sh
echo "mock-clasp $*" >> "${logFile}"
if [ "$1" = "version" ]; then
  printf '%b\\n' "${versionOutput}"
fi
exit 0
`;
    fs.writeFileSync(path.join(binDir, 'npm'), mockNpm, { mode: 0o755 });
    fs.writeFileSync(path.join(binDir, 'clasp'), mockClasp, { mode: 0o755 });
  }

  function runDeploySh({ args = ['v5.6.0 - synthetic'], env = {}, input = 'DEPLOY\n' } = {}) {
    return spawnSync('bash', [path.join(repoDir, 'deploy.sh'), ...args], {
      cwd: repoDir,
      encoding: 'utf8',
      input,
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        CLASP_DEPLOY_ID: 'SYNTHETIC_DEPLOY_ID',
        ...env,
      },
    });
  }

  function readCalls() {
    if (!fs.existsSync(logFile)) return [];
    return fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean);
  }

  return { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls };
}

// ───────────────────────────────────────────────────────────────────────────
//  Negative paths (fail-closed)
// ───────────────────────────────────────────────────────────────────────────

test('deploy.sh NEGATIVE: failing offline verification aborts immediately with no bypass prompt', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 1 });

  // Introduce a genuine runtime delta so only offline tests fail
  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 2; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime delta');

  // Even if caller pipes "y\nDEPLOY\n", script must abort without calling clasp
  const res = runDeploySh({
    env: { LAST_DEPLOYED_REF: baselineSha },
    input: 'y\nDEPLOY\n',
  });

  assert.notEqual(res.status, 0, 'must exit non-zero when offline tests fail');
  assert.doesNotMatch(res.stdout + res.stderr, /Continue anyway/i, 'bypass prompt must not exist');
  const calls = readCalls();
  assert.ok(calls.some((c) => c === 'mock-npm run verify'), 'must execute npm run verify');
  assert.equal(calls.filter((c) => c.startsWith('mock-clasp')).length, 0, 'clasp must never run when tests fail');
});

test('deploy.sh NEGATIVE: missing Last Deployed Baseline aborts fail-closed', (t) => {
  const { repoDir, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0 });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 2; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime delta');

  const res = runDeploySh({ env: { LAST_DEPLOYED_REF: '' } });

  assert.notEqual(res.status, 0, 'must exit non-zero when no verifiable baseline exists');
  assert.match(res.stdout + res.stderr, /baseline/i);
  assert.equal(readCalls().filter((c) => c.startsWith('mock-clasp')).length, 0);
});

test('deploy.sh NEGATIVE: relative refs (HEAD~1, head~1, @~1, main~1) are rejected as unverifiable baselines', (t) => {
  const { repoDir, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0 });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 2; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime delta');

  for (const ref of ['HEAD~1', 'head~1', '@~1', 'main~1', 'HEAD', '@']) {
    const res = runDeploySh({ env: { LAST_DEPLOYED_REF: ref } });
    assert.notEqual(res.status, 0, `${ref} must be rejected as an unverifiable ref`);
  }
  assert.equal(readCalls().filter((c) => c.startsWith('mock-clasp')).length, 0);
});

test('deploy.sh NEGATIVE: dirty working tree aborts fail-closed', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0 });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 2; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime delta');

  // Leave uncommitted edit
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Dirty\n');

  const res = runDeploySh({ env: { LAST_DEPLOYED_REF: baselineSha } });

  assert.notEqual(res.status, 0, 'dirty tree must abort');
  assert.match(res.stdout + res.stderr, /clean|uncommitted|working tree/i);
  assert.equal(readCalls().filter((c) => c.startsWith('mock-clasp')).length, 0);
});

test('deploy.sh NEGATIVE: changes limited to src/Tests.gs and docs abort (no deployable runtime delta)', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0 });

  fs.writeFileSync(path.join(repoDir, 'src', 'Tests.gs'), 'function runAllTests() { return { passed: 2, failed: 0 }; }\n');
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# Docs only\n');
  git('add', 'src/Tests.gs', 'README.md');
  git('commit', '-m', 'test: update Tests.gs and docs only');

  const res = runDeploySh({ env: { LAST_DEPLOYED_REF: baselineSha } });

  assert.notEqual(res.status, 0, 'src/Tests.gs-only change must abort without deploying');
  assert.match(res.stdout + res.stderr, /Tests\.gs|runtime delta/i);
  assert.equal(readCalls().filter((c) => c.startsWith('mock-clasp')).length, 0);
});

test('deploy.sh NEGATIVE: missing explicit DEPLOY confirmation aborts before clasp', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0 });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 2; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime delta');

  const res = runDeploySh({ env: { LAST_DEPLOYED_REF: baselineSha }, input: 'no\n' });

  assert.notEqual(res.status, 0, 'non-DEPLOY confirmation must abort');
  assert.equal(readCalls().filter((c) => c.startsWith('mock-clasp')).length, 0);
});

// ───────────────────────────────────────────────────────────────────────────
//  Positive paths (clean tree + passing verify + baseline + runtime delta + confirmation)
// ───────────────────────────────────────────────────────────────────────────

test('deploy.sh POSITIVE: runtime src/*.gs delta + baseline + passing verify + DEPLOY invokes mocked clasp sequence', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0, versionOutput: 'Created version 77.' });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 99; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: update runtime Utils.gs');

  const res = runDeploySh({
    args: ['v5.6.0 - runtime update'],
    env: { LAST_DEPLOYED_REF: baselineSha },
    input: 'DEPLOY\n',
  });

  assert.equal(res.status, 0, `expected exit 0, got ${res.status}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
  const calls = readCalls();
  assert.deepEqual(calls, [
    'mock-npm run verify',
    'mock-clasp push',
    'mock-clasp version v5.6.0 - runtime update',
    'mock-clasp redeploy SYNTHETIC_DEPLOY_ID -V 77 -d v5.6.0 - runtime update',
  ]);
});

test('deploy.sh POSITIVE: appsscript.json delta + gas-deployed/* tag baseline succeeds cleanly', (t) => {
  const { repoDir, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({ verifyExitCode: 0, versionOutput: 'Created version 88.' });

  git('tag', 'gas-deployed/v5.5.0');
  fs.writeFileSync(path.join(repoDir, 'appsscript.json'), '{"runtimeVersion":"V8","timeZone":"Asia/Bangkok"}\n');
  git('add', 'appsscript.json');
  git('commit', '-m', 'chore: update appsscript manifest');

  // No LAST_DEPLOYED_REF env needed when verifiable gas-deployed/* tag exists
  const res = runDeploySh({
    args: ['v5.6.1 - manifest update'],
    env: { LAST_DEPLOYED_REF: '' },
    input: 'DEPLOY\n',
  });

  assert.equal(res.status, 0, `expected exit 0, got ${res.status}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
  assert.deepEqual(readCalls(), [
    'mock-npm run verify',
    'mock-clasp push',
    'mock-clasp version v5.6.1 - manifest update',
    'mock-clasp redeploy SYNTHETIC_DEPLOY_ID -V 88 -d v5.6.1 - manifest update',
  ]);
});

test('deploy.sh POSITIVE: parses Created version <N> cleanly even with ANSI codes and trailing digits', (t) => {
  const { repoDir, baselineSha, git, writeMockBin, runDeploySh, readCalls } = createTempSandbox(t);
  writeMockBin({
    verifyExitCode: 0,
    versionOutput: '\\033[32mCreated version 105.\\033[0m (notice: node 26)',
  });

  fs.writeFileSync(path.join(repoDir, 'src', 'Utils.gs'), 'function ok() { return 105; }\n');
  git('add', 'src/Utils.gs');
  git('commit', '-m', 'feat: runtime version parsing check');

  const res = runDeploySh({
    args: ['v5.6.2 - fix #999'],
    env: { LAST_DEPLOYED_REF: baselineSha },
    input: 'DEPLOY\n',
  });

  assert.equal(res.status, 0, `expected exit 0, got ${res.status}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`);
  assert.deepEqual(readCalls(), [
    'mock-npm run verify',
    'mock-clasp push',
    'mock-clasp version v5.6.2 - fix #999',
    'mock-clasp redeploy SYNTHETIC_DEPLOY_ID -V 105 -d v5.6.2 - fix #999',
  ]);
});

// ───────────────────────────────────────────────────────────────────────────
//  PowerShell guard parity check (`deploy.ps1`)
// ───────────────────────────────────────────────────────────────────────────

test('deploy.ps1 enforces identical fail-closed guard contract (no bypass, baseline, Tests.gs exclusion, npm run verify)', () => {
  const ps1 = fs.readFileSync(DEPLOY_PS1, 'utf8');

  assert.doesNotMatch(ps1, /Continue anyway/i, 'deploy.ps1 must remove Continue anyway bypass completely');
  assert.doesNotMatch(ps1, /clasp run runAllTests/i, 'deploy.ps1 must run offline npm run verify instead of clasp run');
  assert.match(ps1, /Invoke-GitProbe/, 'deploy.ps1 must safely handle native git stderr probes');
  assert.match(ps1, /git status --porcelain/, 'deploy.ps1 must enforce clean working tree');
  assert.match(ps1, /LAST_DEPLOYED_REF/, 'deploy.ps1 must support verifiable LAST_DEPLOYED_REF baseline');
  assert.match(ps1, /gas-deployed\/\*/, 'deploy.ps1 must support verifiable gas-deployed/* baseline tag');
  assert.match(ps1, /\[~\^\]/, 'deploy.ps1 must reject relative ~ / ^ refs');
  assert.match(ps1, /--no-renames/, 'deploy.ps1 must disable rename hiding in git diff');
  assert.match(ps1, /src\/Tests\.gs/, 'deploy.ps1 must exclude src/Tests.gs from deployable runtime delta');
  assert.match(ps1, /created version\\s\+\(\\d\+\)/i, 'deploy.ps1 must parse Created version <N> explicitly');
  assert.match(ps1, /npm run verify/, 'deploy.ps1 must run offline verification gate');
  assert.match(ps1, /DEPLOY/, 'deploy.ps1 must require explicit DEPLOY confirmation');
});
