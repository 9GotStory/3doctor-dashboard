#!/usr/bin/env node
/**
 * Fail-Closed Cloudflare Worker Deploy Guard (#41).
 *
 * Prevents accidentally creating or deploying the local dev Worker
 * (`3doctor-dashboard-local` / dummy D1 `00000000-...`) when `.wrangler/deploy/config.json`
 * still points at a local build after `pnpm build` / `pnpm verify`.
 *
 * Usage:
 *   node scripts/deploy-worker.mjs <staging|production> [--dry-run] [--verify-redirect-only]
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';
const LOCAL_WORKER_PATTERNS = ['3doctor-dashboard-local', '3doctor_dashboard_local'];

function parseJsonc(raw) {
  const cleaned = raw.replace(/^\s*\/\/.*$/gm, '').replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(cleaned);
}

export function loadExpectedEnvConfig(cwd, targetEnv) {
  const wranglerPath = path.resolve(cwd, 'wrangler.jsonc');
  const rootConfig = parseJsonc(fs.readFileSync(wranglerPath, 'utf8'));
  const envConfig = rootConfig?.env?.[targetEnv];
  if (!envConfig) {
    throw new Error(`missing env.${targetEnv} in wrangler.jsonc`);
  }
  return envConfig;
}

export function validateRedirectedWranglerConfig(cwd, targetEnv, expectedEnv) {
  const errors = [];
  const redirectFile = path.resolve(cwd, '.wrangler', 'deploy', 'config.json');

  if (!fs.existsSync(redirectFile)) {
    errors.push(
      `missing ${path.relative(cwd, redirectFile)} — run CLOUDFLARE_ENV=${targetEnv} pnpm build first.`,
    );
    return errors;
  }

  const redirect = JSON.parse(fs.readFileSync(redirectFile, 'utf8'));
  const rawConfigPath = String(redirect?.configPath ?? '').trim();

  if (!rawConfigPath) {
    errors.push('.wrangler/deploy/config.json is missing "configPath".');
    return errors;
  }

  const resolvedTarget = path.resolve(path.dirname(redirectFile), rawConfigPath);
  const relToCwd = path.relative(cwd, resolvedTarget);
  if (relToCwd.startsWith('..') || path.isAbsolute(relToCwd)) {
    errors.push(`redirected configPath escapes repository root: "${rawConfigPath}".`);
    return errors;
  }

  if (!fs.existsSync(resolvedTarget)) {
    errors.push(`redirected wrangler config does not exist: "${relToCwd}".`);
    return errors;
  }

  const distConfig = JSON.parse(fs.readFileSync(resolvedTarget, 'utf8'));
  const expectedName = String(expectedEnv.name ?? '');
  const actualName = String(distConfig?.name ?? '');

  if (!actualName || LOCAL_WORKER_PATTERNS.includes(actualName)) {
    errors.push(`redirected Worker name "${actualName}" targets local dev Worker.`);
  }
  if (expectedName && actualName !== expectedName) {
    errors.push(`expected Worker name "${expectedName}" for "${targetEnv}", got "${actualName}".`);
  }

  const actualTargetEnv = String(distConfig?.targetEnvironment ?? '');
  if (actualTargetEnv !== targetEnv) {
    errors.push(
      `expected targetEnvironment "${targetEnv}", got "${actualTargetEnv || '(missing/local)'}".`,
    );
  }

  const actualAppEnv = String(distConfig?.vars?.APP_ENV ?? '');
  if (actualAppEnv !== targetEnv) {
    errors.push(`expected vars.APP_ENV "${targetEnv}", got "${actualAppEnv || '(missing)'}".`);
  }

  const expectedDb = (expectedEnv.d1_databases ?? []).find((d) => d.binding === 'DB');
  const actualDb = (distConfig?.d1_databases ?? []).find((d) => d.binding === 'DB');
  const expectedDbId = String(expectedDb?.database_id ?? '');
  const actualDbId = String(actualDb?.database_id ?? '');

  if (!actualDbId || actualDbId === DUMMY_UUID) {
    errors.push(`redirected D1 DB database_id is missing or dummy (${actualDbId || 'empty'}).`);
  } else if (expectedDbId && actualDbId !== expectedDbId) {
    errors.push(
      `redirected D1 DB database_id "${actualDbId}" does not match env.${targetEnv} "${expectedDbId}".`,
    );
  }

  return errors;
}

function runChecked(cwd, command, commandArgs, extraEnv = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) {
    console.error(`Deploy guard failed running ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function main() {
  const args = process.argv.slice(2);
  const targetEnv = args[0];
  const flags = new Set(args.slice(1));
  const allowedFlags = new Set(['--dry-run', '--verify-redirect-only']);

  const unknownFlags = [...flags].filter((f) => !allowedFlags.has(f));
  if ((targetEnv !== 'staging' && targetEnv !== 'production') || unknownFlags.length > 0) {
    console.error(
      'Usage: node scripts/deploy-worker.mjs <staging|production> [--dry-run] [--verify-redirect-only]',
    );
    if (unknownFlags.length > 0) {
      console.error(`Unknown flag(s): ${unknownFlags.join(', ')}`);
    }
    process.exit(1);
  }

  const dryRun = flags.has('--dry-run');
  const verifyRedirectOnly = flags.has('--verify-redirect-only');
  const cwd = process.cwd();

  // 1. Preflight check against wrangler.jsonc
  const preflightScript = path.resolve(__dirname, 'deployment-preflight.mjs');
  runChecked(cwd, process.execPath, [preflightScript, targetEnv]);

  let expectedEnv;
  try {
    expectedEnv = loadExpectedEnvConfig(cwd, targetEnv);
  } catch (err) {
    console.error(`Deploy guard failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  // 2. Build with explicit CLOUDFLARE_ENV=<targetEnv>
  if (!verifyRedirectOnly) {
    runChecked(cwd, 'pnpm', ['build'], { CLOUDFLARE_ENV: targetEnv });
  }

  // 3. Fail-closed verification of .wrangler/deploy/config.json -> dist/.../wrangler.json
  const errors = validateRedirectedWranglerConfig(cwd, targetEnv, expectedEnv);
  if (errors.length > 0) {
    console.error(`Deploy guard blocked "${targetEnv}" (refusing to deploy):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(`Deploy redirect verified for "${targetEnv}" (${expectedEnv.name}).`);

  if (verifyRedirectOnly || dryRun) {
    process.exit(0);
  }

  // 4. Execute Cloudflare Worker deploy
  runChecked(cwd, 'pnpm', ['exec', 'wrangler', 'deploy']);
}

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  main();
}
