#!/usr/bin/env node
/**
 * Offline Governance & Separate PDPA / Synthetic Data / Artifact Verifier
 * (`pnpm verify:governance`).
 *
 * Runs two explicitly separated verification phases (both 100% offline, zero
 * external network calls, and intentionally separate from Gitleaks secret scans):
 *
 *   Phase 1 — Governance & Isolation Hygiene (`--only=governance`)
 *     - Single-line `CLAUDE.md` === "@AGENTS.md\n"
 *     - Zero bundled local skills, project hooks, or `.mcp.json`
 *     - `.dev.vars`, `.env*`, `.clasp*.json`, `.clasprc*`, `*.secret` untracked
 *     - `.dev.vars.example` exists and contains placeholder-only entries
 *     - `.impeccable/` and `.dev.vars` ignored in `.gitignore`
 *     - `.nvmrc` pins Node 26
 *     - `wrangler.jsonc` local dummy D1 ID & Static Assets routing invariants
 *     - Quality-only CI guardrails (`permissions: contents: read`, zero deploy secrets)
 *
 *   Phase 2 — PDPA / Synthetic Data & Artifact Compliance (`--only=pdpa`)
 *     - Zero tracked spreadsheet exports (`.xlsx`, `.xls`, `.csv`)
 *     - Zero unwanted tracked artifacts (`.impeccable/`, `dist/`, `.wrangler/`, `.scratch/`, `*.bak`)
 *     - Synthetic-only test & seed fixtures (zero real emails, real 13-digit national IDs, or real phones)
 *     - Static Cloudflare D1 schema PDPA invariants (`migrations/0001_init.sql`)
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

function parseJsonc(raw) {
  const cleaned = raw.replace(/^\s*\/\/.*$/gm, '').replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(cleaned);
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
    failures.push(
      `Forbidden agent/skill/hook/MCP files tracked in Git: ${trackedForbidden.join(', ')}`,
    );
  }

  // 3. Secrets & local config files must NOT be tracked in Git (never read `.dev.vars` or `.clasp.json`)
  const trackedSensitive = trackedFiles.filter((f) => {
    const base = path.posix.basename(f);
    if (base === '.dev.vars.example' || base === '.env.example') return false;
    return (
      /^\.dev\.vars(?:\.|$)/i.test(base) ||
      /^\.clasp.*\.json$/i.test(base) ||
      /^\.clasprc/i.test(base) ||
      /^\.env(?:\.|$)/i.test(base) ||
      /\.secret$/i.test(base)
    );
  });
  if (trackedSensitive.length > 0) {
    failures.push(
      `Sensitive local config/credential files tracked in Git: ${trackedSensitive.join(', ')}`,
    );
  }

  // Verify .dev.vars.example contains placeholders only (both active and commented KEY=VALUE templates)
  const devVarsExamplePath = path.join(REPO_ROOT, '.dev.vars.example');
  if (!fs.existsSync(devVarsExamplePath)) {
    failures.push('.dev.vars.example is missing');
  } else {
    const rawExample = fs.readFileSync(devVarsExamplePath, 'utf8');
    if (/GOCSPX-[A-Za-z0-9_-]+/.test(rawExample)) {
      failures.push('.dev.vars.example appears to contain a real Google OAuth client secret');
    }
    for (const line of rawExample.split(/\r?\n/)) {
      const stripped = line.trim().replace(/^#\s*/, '');
      const assignMatch = stripped.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (!assignMatch) continue;
      const [, key, rawVal] = assignMatch;
      const val = rawVal.trim();
      if (val && !/^(?:YOUR_|REPLACE_WITH_|replace-me)/i.test(val)) {
        failures.push(`.dev.vars.example assignment must use placeholder value, got key ${key}`);
      }
    }
  }

  // 4. .impeccable/ and .dev.vars ignored in .gitignore
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
  if (!/^\.impeccable\/?$/m.test(gitignore)) {
    failures.push('.gitignore must ignore .impeccable/');
  }
  if (!/^\.dev\.vars$/m.test(gitignore)) {
    failures.push('.gitignore must ignore .dev.vars');
  }

  // 5. Node runtime pin (.nvmrc === "26")
  const nvmrcPath = path.join(REPO_ROOT, '.nvmrc');
  if (!fs.existsSync(nvmrcPath) || fs.readFileSync(nvmrcPath, 'utf8').trim() !== '26') {
    failures.push('.nvmrc must pin Node 26');
  }

  // 6. wrangler.jsonc local D1 dummy ID & single-worker static assets routing invariants
  const wranglerPath = path.join(REPO_ROOT, 'wrangler.jsonc');
  if (!fs.existsSync(wranglerPath)) {
    failures.push('wrangler.jsonc is missing');
  } else {
    const wrangler = parseJsonc(fs.readFileSync(wranglerPath, 'utf8'));
    const localDb = (wrangler.d1_databases ?? []).find((d) => d.binding === 'DB');
    if (!localDb || localDb.database_id !== '00000000-0000-0000-0000-000000000000') {
      failures.push(
        'wrangler.jsonc local DB binding must use dummy database_id 00000000-0000-0000-0000-000000000000',
      );
    }
    const runWorkerFirst = wrangler.assets?.run_worker_first ?? [];
    if (!Array.isArray(runWorkerFirst) || !runWorkerFirst.includes('/api/*')) {
      failures.push('wrangler.jsonc assets.run_worker_first must include "/api/*"');
    }
    if (wrangler.assets?.not_found_handling !== 'single-page-application') {
      failures.push('wrangler.jsonc assets.not_found_handling must be "single-page-application"');
    }
    // `observability` is inherited by named environments unless they override it as a whole
    const observabilityConfigs = [
      ['observability', wrangler.observability],
      ...Object.entries(wrangler.env ?? {})
        .filter(([, cfg]) => cfg?.observability !== undefined)
        .map(([envName, cfg]) => [`env.${envName}.observability`, cfg.observability]),
    ];
    for (const [label, observability] of observabilityConfigs) {
      if (observability?.redact_query_string !== true) {
        failures.push(`wrangler.jsonc ${label}.redact_query_string must be true`);
      }
    }
    const secretVarNames = [
      'LOGIN_PID',
      'LOGIN_PASSWORD',
      'OAUTH_CLIENT_SECRET',
      'SYNC_RUNNER_TOKEN',
      'PERSONAL_PII_KEY',
    ];
    const varMaps = [
      ['vars', wrangler.vars],
      ...Object.entries(wrangler.env ?? {}).map(([envName, cfg]) => [
        `env.${envName}.vars`,
        cfg?.vars,
      ]),
    ];
    for (const [label, vars] of varMaps) {
      if (!vars || typeof vars !== 'object') continue;
      for (const secretKey of secretVarNames) {
        if (Object.hasOwn(vars, secretKey)) {
          failures.push(`wrangler.jsonc ${label} must NEVER declare Worker Secret "${secretKey}"`);
        }
      }
    }
  }

  // `strict-origin` keeps page query strings out of the Referer header, including same-origin requests
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  if (!/<meta\s+name="referrer"\s+content="strict-origin"\s*\/?>/.test(indexHtml)) {
    failures.push('index.html must declare <meta name="referrer" content="strict-origin" />');
  }

  // 7. Lean quality-only CI invariants across all workflow files
  const workflowsDir = path.join(REPO_ROOT, '.github', 'workflows');
  const workflowFiles = fs.existsSync(workflowsDir)
    ? fs
        .readdirSync(workflowsDir)
        .filter((f) => /\.(?:ya?ml)$/i.test(f))
        .sort()
    : [];
  if (workflowFiles.length === 0) {
    failures.push('.github/workflows/ must contain the quality verification CI workflow');
  }
  for (const wf of workflowFiles) {
    const wfRel = `.github/workflows/${wf}`;
    const ci = fs.readFileSync(path.join(workflowsDir, wf), 'utf8');
    if (!/permissions:\s*\r?\n\s*contents:\s*read\b/.test(ci)) {
      failures.push(`${wfRel} must declare least-privilege permissions: contents: read`);
    }
    if (
      /\b(?:write-all|packages:\s*write|contents:\s*write|deployments:\s*write|id-token:\s*write)\b/.test(
        ci,
      )
    ) {
      failures.push(`${wfRel} must not request write permissions`);
    }
    if (
      /\bclasp\s+(?:push|deploy|redeploy|version)\b|\bwrangler\s+deploy\b|\bwrangler\s+d1\s+migrations\s+apply\b[^\n]*--remote\b|cloudflare\/wrangler-action/i.test(
        ci,
      )
    ) {
      failures.push(`${wfRel} must not contain deployment or remote migration automation`);
    }
    if (/\$\{\{\s*secrets\./i.test(ci)) {
      failures.push(`${wfRel} must not reference repository secrets`);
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
  'user.name@gmail.com',
  'user+vip@gmail.com',
  'user+tag@gmail.com',
  'user@googlemail.com',
  'user+news@googlemail.com',
  'user.name+tag@googlemail.com',
  'user+vip@yahoo.com',
  'user@hss.moph.go.th',
]);

const ALLOWED_SYNTHETIC_IDS = new Set([
  '1234567890123',
  '9876543210987',
  '1111111111111',
  '0000000000000',
]);

const ALLOWED_SYNTHETIC_PHONES = new Set(['0812345678', '0612345678', '+66812345678']);

function isAllowedSyntheticEmail(email) {
  const lower = email.toLowerCase();
  if (ALLOWED_SYNTHETIC_EMAILS.has(lower)) return true;
  if (
    /@(?:example\.com|example\.org|example\.net|example\.test|offline\.invalid|invalid\.test)$/.test(
      lower,
    )
  ) {
    return true;
  }
  return false;
}

function walkMatchingFiles(rootDir, filter, out) {
  if (!fs.existsSync(rootDir)) return;
  const stack = [rootDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.wrangler') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        const rel = path.relative(REPO_ROOT, full).split(path.sep).join('/');
        if (filter(rel) && !out.includes(rel)) out.push(rel);
      }
    }
  }
}

function verifyPdpaAndSyntheticCompliance(trackedFiles) {
  const failures = [];

  // 1. Zero tracked spreadsheet exports (.xlsx, .xls, .csv)
  const trackedDataExports = trackedFiles.filter((f) => /\.(?:xlsx|xls|csv)$/i.test(f));
  if (trackedDataExports.length > 0) {
    failures.push(
      `Live/raw data export files must never be tracked in Git: ${trackedDataExports.join(', ')}`,
    );
  }

  // 2. Zero unwanted tracked artifacts
  const unwantedArtifacts = trackedFiles.filter(
    (f) =>
      f.startsWith('.impeccable/') ||
      f.includes('/.impeccable/') ||
      f.startsWith('dist/') ||
      f.startsWith('.wrangler/') ||
      f.startsWith('frontend/dist/') ||
      f.startsWith('.scratch/') ||
      f === 'code.js' ||
      /\.(?:bak|backup|backup-pre-refactor|log|swp|swo)$/i.test(f),
  );
  if (unwantedArtifacts.length > 0) {
    failures.push(
      `Unwanted build/runtime/backup artifacts tracked in Git: ${unwantedArtifacts.join(', ')}`,
    );
  }

  // 3. Synthetic-only test & seed fixture verification (tracked + untracked pre-commit safety)
  const fixtureFiles = [];
  const isFixtureOrTest = (rel) =>
    rel === 'scripts/seed.sql' ||
    /\.(?:test|spec)\.[cm]?[tj]sx?$/.test(rel) ||
    /(?:^|\/)(?:test|__fixtures__|fixtures)\//.test(rel) ||
    rel.startsWith('tests/');

  for (const rel of trackedFiles) {
    if (isFixtureOrTest(rel)) fixtureFiles.push(rel);
  }
  walkMatchingFiles(path.join(REPO_ROOT, 'src'), isFixtureOrTest, fixtureFiles);
  walkMatchingFiles(path.join(REPO_ROOT, 'scripts'), isFixtureOrTest, fixtureFiles);
  walkMatchingFiles(path.join(REPO_ROOT, 'frontend', 'src'), isFixtureOrTest, fixtureFiles);

  const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  const thaiIdRe = /\b\d{13}\b/g;
  const dashedIdRe = /\b\d-\d{4}-\d{5}-\d{2}-\d\b/g;
  const thaiPhoneRe = /(?:\+66|0)[689]\d{8}\b/g;

  for (const rel of fixtureFiles.sort()) {
    const fullPath = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');

    for (const match of content.matchAll(emailRe)) {
      if (!isAllowedSyntheticEmail(match[0])) {
        failures.push(`Non-synthetic email found in ${rel}: ${match[0]}`);
      }
    }

    for (const match of content.matchAll(thaiIdRe)) {
      if (!ALLOWED_SYNTHETIC_IDS.has(match[0])) {
        failures.push(`Potential real 13-digit national ID found in ${rel}`);
      }
    }

    for (const match of content.matchAll(dashedIdRe)) {
      if (match[0] !== '1-2345-67890-12-3') {
        failures.push(`Potential real dashed national ID found in ${rel}`);
      }
    }

    for (const match of content.matchAll(thaiPhoneRe)) {
      if (!ALLOWED_SYNTHETIC_PHONES.has(match[0])) {
        failures.push(`Potential real Thai mobile number found in ${rel}`);
      }
    }
  }

  // 4. Static D1 schema & PDPA Data Minimization invariants (ADR-0007)
  const migrationsDir = path.join(REPO_ROOT, 'migrations');
  const migrationPath = path.join(migrationsDir, '0001_init.sql');
  if (!fs.existsSync(migrationPath)) {
    failures.push('migrations/0001_init.sql is missing');
  } else {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const requiredTables = [
      'users',
      'units',
      'audit_log',
      'oauth_states',
      'sessions',
      'sync_runs',
      'sync_meta',
      'ncds_records',
      'carb_records',
      'elderly_wait_records',
      'elderly_ok_records',
    ];
    for (const table of requiredTables) {
      const re = new RegExp(`CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${table}\\b`, 'i');
      if (!re.test(sql)) {
        failures.push(`migrations/0001_init.sql is missing required table "${table}"`);
      }
    }
    if (!/\btoken_hash\s+TEXT\s+PRIMARY\s+KEY\b/i.test(sql)) {
      failures.push('migrations/0001_init.sql sessions table must key on SHA-256 token_hash');
    }

    // Scan all SQL migrations to ensure no column ever persists plaintext Thai national IDs
    // (ADR-0007 zero-storage on elderly_wait_records; ADR-0008 allows only cid_encrypted,
    // cid_masked, cid_hmac, and doctor1_cid_encrypted in personal_records)
    const sqlFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of sqlFiles) {
      const content = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const strippedSql = content
        .replace(/--[^\n]*/g, '')
        .replace(/CHECK\s*\([^)]*instr\s*\([^)]*"เลขบัตรประชาชน"[^)]*\)[^)]*\)/gi, '');
      if (
        /(?:เลขบัตรประชาชน|\bnational_id\b|\bid_card\b|\bcid\b|\bcitizen_cid\b|\bdoctor1_cid\b)/i.test(
          strippedSql,
        )
      ) {
        failures.push(
          `migrations/${file} must NOT declare any plaintext Thai national ID column (PDPA Data Minimization)`,
        );
      }
    }
  }

  const seedPath = path.join(REPO_ROOT, 'scripts', 'seed.sql');
  if (fs.existsSync(seedPath)) {
    const seedSql = fs.readFileSync(seedPath, 'utf8');
    if (/"เลขบัตรประชาชน"\s*:/.test(seedSql)) {
      failures.push('scripts/seed.sql must NOT embed เลขบัตรประชาชน in elderly_wait_records');
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `PDPA / Synthetic Data & Artifact Compliance FAILED:\n  - ${failures.join('\n  - ')}`,
    );
  }

  console.log(
    `✅ [2/2] PDPA / Synthetic Data & Artifact Compliance passed (${fixtureFiles.length} test/seed files audited; separate from Gitleaks)`,
  );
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
