#!/usr/bin/env node
/**
 * Offline Governance & Separate PDPA / Synthetic Data / Artifact Verifier
 * (`npm run verify:governance`).
 *
 * Runs two explicitly separated verification phases (both 100% offline, zero
 * external network calls, and intentionally separate from Gitleaks secret scans):
 *
 *   Phase 1 — Governance & Isolation Hygiene (`--only=governance`)
 *     - Single-line `CLAUDE.md` === "@AGENTS.md\n"
 *     - Zero bundled local skills, project hooks, or `.mcp.json`
 *     - `.clasp.json` and `.env*` / `.clasprc*` untracked (never reads `.clasp.json`)
 *     - `.impeccable/` ignored in both `.gitignore` and `.claspignore` & untracked
 *     - `.nvmrc` pins Node 26
 *     - Quality-only CI guardrails (when `.github/workflows/ci.yml` exists)
 *
 *   Phase 2 — PDPA / Synthetic Data & Artifact Compliance (`--only=pdpa`)
 *     - Zero tracked spreadsheet exports (`.xlsx`, `.xls`, `.csv`)
 *     - Zero unwanted tracked artifacts (`.impeccable/`, `frontend/dist/`, `.scratch/`, `*.bak`, `src/*.js`)
 *     - Synthetic-only test fixtures (zero real emails, real 13-digit national IDs, or real phone numbers)
 *     - Static presence of PDPA/RBAC/Tambon invariants in `src/*.gs`
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function gitLsFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return output.split('\0').filter(Boolean);
}

// ───────────────────────────────────────────────────────────────────────────
//  Phase 1: Governance & Isolation Hygiene
// ───────────────────────────────────────────────────────────────────────────

function verifyGovernanceHygiene(trackedFiles) {
  const failures = [];

  // 1. Single-line CLAUDE.md adapter contract
  const claudePath = path.join(REPO_ROOT, 'CLAUDE.md');
  if (!fs.existsSync(claudePath)) {
    failures.push('CLAUDE.md is missing');
  } else {
    const rawClaude = fs.readFileSync(claudePath, 'utf8');
    if (rawClaude !== '@AGENTS.md\n') {
      failures.push(`CLAUDE.md must be strictly "@AGENTS.md\\n", got ${JSON.stringify(rawClaude)}`);
    }
  }

  // 2. Zero bundled local skills, project hooks, or MCP configs (on disk AND tracked)
  const forbiddenPaths = [
    '.agents',
    '.claude/skills',
    '.claude/hooks',
    '.claude/settings.json',
    '.claude/settings.local.json',
    'skills-lock.json',
    '.mcp.json',
  ];
  for (const rel of forbiddenPaths) {
    if (fs.existsSync(path.join(REPO_ROOT, rel))) {
      failures.push(`Forbidden bundled agent/skill/hook/MCP path exists: ${rel}`);
    }
  }
  const trackedForbidden = trackedFiles.filter(
    (f) =>
      f.startsWith('.agents/') ||
      f.startsWith('.claude/') ||
      f === 'skills-lock.json' ||
      f === '.mcp.json',
  );
  if (trackedForbidden.length > 0) {
    failures.push(`Forbidden agent/skill/hook/MCP files tracked in Git: ${trackedForbidden.join(', ')}`);
  }

  // 3. Secrets & clasp project files must NOT be tracked in Git (never read .clasp.json!)
  const trackedSensitive = trackedFiles.filter((f) => {
    const base = path.posix.basename(f);
    if (base === '.clasp.json.example' || base === '.env.example') return false;
    return (
      /^\.clasp.*\.json$/i.test(base) ||
      /^\.clasprc/i.test(base) ||
      /^\.env(?:\.|$)/i.test(base) ||
      /\.secret$/i.test(base)
    );
  });
  if (trackedSensitive.length > 0) {
    failures.push(`Sensitive local config/credential files tracked in Git: ${trackedSensitive.join(', ')}`);
  }

  // Verify .clasp.json.example contains placeholder only
  const claspExamplePath = path.join(REPO_ROOT, '.clasp.json.example');
  if (!fs.existsSync(claspExamplePath)) {
    failures.push('.clasp.json.example is missing');
  } else {
    const parsed = JSON.parse(fs.readFileSync(claspExamplePath, 'utf8'));
    if (!parsed.scriptId || !String(parsed.scriptId).includes('YOUR_')) {
      failures.push('.clasp.json.example scriptId must be a placeholder (YOUR_...)');
    }
  }

  // 4. .impeccable/ ignored in BOTH .gitignore and .claspignore (and untracked)
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
  const claspignore = fs.readFileSync(path.join(REPO_ROOT, '.claspignore'), 'utf8');
  if (!/^\.impeccable\/?$/m.test(gitignore)) {
    failures.push('.gitignore must ignore .impeccable/');
  }
  if (!/^\.impeccable\/\*\*$/m.test(claspignore)) {
    failures.push('.claspignore must ignore .impeccable/**');
  }

  // 5. Node runtime pin (.nvmrc === "26")
  const nvmrcPath = path.join(REPO_ROOT, '.nvmrc');
  if (!fs.existsSync(nvmrcPath) || fs.readFileSync(nvmrcPath, 'utf8').trim() !== '26') {
    failures.push('.nvmrc must pin Node 26');
  }

  // 6. Lean quality-only CI invariants across all workflow files
  const workflowsDir = path.join(REPO_ROOT, '.github', 'workflows');
  if (fs.existsSync(workflowsDir)) {
    const workflowFiles = fs
      .readdirSync(workflowsDir)
      .filter((f) => /\.(?:ya?ml)$/i.test(f))
      .sort();
    for (const wf of workflowFiles) {
      const wfRel = `.github/workflows/${wf}`;
      const ci = fs.readFileSync(path.join(workflowsDir, wf), 'utf8');
      if (!/permissions:\s*\r?\n\s*contents:\s*read\b/.test(ci)) {
        failures.push(`${wfRel} must declare least-privilege permissions: contents: read`);
      }
      if (/\b(?:write-all|packages:\s*write|contents:\s*write|deployments:\s*write|id-token:\s*write)\b/.test(ci)) {
        failures.push(`${wfRel} must not request write permissions`);
      }
      if (/\bclasp\s+(?:push|deploy|redeploy|version)\b|\bwrangler\s+deploy\b/i.test(ci)) {
        failures.push(`${wfRel} must not contain deployment automation commands`);
      }
      if (/\$\{\{\s*secrets\./i.test(ci)) {
        failures.push(`${wfRel} must not reference repository secrets`);
      }
    }
  }

  if (failures.length > 0) {
    throw new Error(`Governance & Isolation Hygiene FAILED:\n  - ${failures.join('\n  - ')}`);
  }

  console.log('✅ [1/2] Governance & Isolation Hygiene passed');
}

// ───────────────────────────────────────────────────────────────────────────
//  Phase 2: PDPA / Synthetic Data & Artifact Compliance (Separate from Gitleaks)
// ───────────────────────────────────────────────────────────────────────────

const ALLOWED_SYNTHETIC_EMAILS = new Set([
  'user@example.com',
  'user@gmail.com',
  'user+vip@gmail.com',
  'user+tag@gmail.com',
  'user@googlemail.com',
  'user+news@googlemail.com',
  'user+vip@yahoo.com',
  'user@hss.moph.go.th',
]);

const ALLOWED_SYNTHETIC_IDS = new Set([
  '1234567890123',
  '9876543210987',
  '1111111111111',
  '0000000000000',
]);

const ALLOWED_SYNTHETIC_PHONES = new Set([
  '0812345678',
  '0612345678',
  '+66812345678',
]);

function isAllowedSyntheticEmail(email) {
  const lower = email.toLowerCase();
  if (ALLOWED_SYNTHETIC_EMAILS.has(lower)) return true;
  if (/@(?:example\.com|example\.org|example\.net|example\.test|offline\.invalid|invalid\.test)$/.test(lower)) {
    return true;
  }
  return false;
}

function verifyPdpaAndSyntheticCompliance(trackedFiles) {
  const failures = [];

  // 1. Zero tracked spreadsheet exports (.xlsx, .xls, .csv)
  const trackedDataExports = trackedFiles.filter((f) => /\.(?:xlsx|xls|csv)$/i.test(f));
  if (trackedDataExports.length > 0) {
    failures.push(`Live/raw data export files must never be tracked in Git: ${trackedDataExports.join(', ')}`);
  }

  // 2. Zero unwanted tracked artifacts
  const unwantedArtifacts = trackedFiles.filter(
    (f) =>
      f.startsWith('.impeccable/') ||
      f.includes('/.impeccable/') ||
      f.startsWith('frontend/dist/') ||
      f.startsWith('.scratch/') ||
      f === 'code.js' ||
      /^src\/.*\.js$/.test(f) ||
      /\.(?:bak|backup|backup-pre-refactor|log|swp|swo)$/i.test(f),
  );
  if (unwantedArtifacts.length > 0) {
    failures.push(`Unwanted build/runtime/backup artifacts tracked in Git: ${unwantedArtifacts.join(', ')}`);
  }

  // 3. Synthetic-only test fixture verification (scan all test files on disk)
  const testFiles = [];
  for (const rel of trackedFiles) {
    if (
      rel === 'src/Tests.gs' ||
      rel.startsWith('tests/') ||
      /^frontend\/src\/.*\.(?:test|spec)\.[tj]sx?$/.test(rel)
    ) {
      testFiles.push(rel);
    }
  }
  // Also scan any untracked new test files under tests/ and frontend/src/ (pre-commit safety)
  const extraTestRoots = [
    { dir: path.join(REPO_ROOT, 'tests'), filter: () => true },
    { dir: path.join(REPO_ROOT, 'frontend', 'src'), filter: (rel) => /\.(?:test|spec)\.[tj]sx?$/.test(rel) },
  ];
  for (const { dir: rootDir, filter } of extraTestRoots) {
    if (!fs.existsSync(rootDir)) continue;
    const stack = [rootDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          const rel = path.relative(REPO_ROOT, full).split(path.sep).join('/');
          if (filter(rel) && !testFiles.includes(rel)) testFiles.push(rel);
        }
      }
    }
  }

  const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  const thaiIdRe = /\b\d{13}\b/g;
  const dashedIdRe = /\b\d-\d{4}-\d{5}-\d{2}-\d\b/g;
  const thaiPhoneRe = /(?:\+66|0)[689]\d{8}\b/g;

  for (const rel of testFiles.sort()) {
    const fullPath = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');

    for (const match of content.matchAll(emailRe)) {
      if (!isAllowedSyntheticEmail(match[0])) {
        failures.push(`Non-synthetic email found in test file ${rel}: ${match[0]}`);
      }
    }

    for (const match of content.matchAll(thaiIdRe)) {
      if (!ALLOWED_SYNTHETIC_IDS.has(match[0])) {
        failures.push(`Potential real 13-digit national ID found in test file ${rel}`);
      }
    }

    for (const match of content.matchAll(dashedIdRe)) {
      if (match[0] !== '1-2345-67890-12-3') {
        failures.push(`Potential real dashed national ID found in test file ${rel}`);
      }
    }

    for (const match of content.matchAll(thaiPhoneRe)) {
      if (!ALLOWED_SYNTHETIC_PHONES.has(match[0])) {
        failures.push(`Potential real Thai mobile number found in test file ${rel}`);
      }
    }
  }

  // 4. Static PDPA / RBAC / Tambon scoping invariant presence in GAS runtime
  const utilsCode = fs.readFileSync(path.join(REPO_ROOT, 'src', 'Utils.gs'), 'utf8');
  const userAuthCode = fs.readFileSync(path.join(REPO_ROOT, 'src', 'UserAuth.gs'), 'utf8');
  const clientApiCode = fs.readFileSync(path.join(REPO_ROOT, 'src', 'ClientApi.gs'), 'utf8');
  const syncApiCode = fs.readFileSync(path.join(REPO_ROOT, 'src', 'SyncApi.gs'), 'utf8');

  if (!utilsCode.includes('function maskPII(') || !utilsCode.includes('function maskName(')) {
    failures.push('PDPA masking functions (maskPII, maskName) missing from src/Utils.gs');
  }
  if (!userAuthCode.includes('function filterByTambon(') || !userAuthCode.includes("'__NO_TAMBON__'")) {
    failures.push('Tambon scoping or fail-closed __NO_TAMBON__ sentinel missing from src/UserAuth.gs');
  }
  if (!clientApiCode.includes('user.role') || !clientApiCode.includes('maskNames')) {
    failures.push('Role-isolated cache keys or PDPA maskNames guard missing from src/ClientApi.gs');
  }
  if (!syncApiCode.includes('ROLES.SUPER_ADMIN')) {
    failures.push('SUPER_ADMIN RBAC guard missing from src/SyncApi.gs');
  }

  if (failures.length > 0) {
    throw new Error(`PDPA / Synthetic Data & Artifact Compliance FAILED:\n  - ${failures.join('\n  - ')}`);
  }

  console.log(`✅ [2/2] PDPA / Synthetic Data & Artifact Compliance passed (${testFiles.length} test files audited; separate from Gitleaks)`);
}

function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const mode = onlyArg ? onlyArg.slice('--only='.length) : 'all';

  if (!['all', 'governance', 'pdpa'].includes(mode)) {
    throw new Error(`Unsupported --only mode "${mode}" (expected: all, governance, pdpa)`);
  }

  const trackedFiles = gitLsFiles();

  if (mode === 'all' || mode === 'governance') {
    verifyGovernanceHygiene(trackedFiles);
  }
  if (mode === 'all' || mode === 'pdpa') {
    verifyPdpaAndSyntheticCompliance(trackedFiles);
  }
}

try {
  main();
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
