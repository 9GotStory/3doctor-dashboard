#!/usr/bin/env node
/**
 * 3Doctor Dashboard v6.0.0 — Headless Thailand Sync Runner (ADR-0007)
 *
 * Intended to run on a 6-hour OS schedule (cron / systemd timer / Task Scheduler)
 * from a Thailand network host so Cloudflare Anycast routes `/api/sync/fetch-raw`
 * through `colo: "BKK"` automatically without storing MOPH credentials on the cron host.
 *
 * Pipeline per module:
 *   1. POST /api/sync/fetch-raw  (Worker Proxy-Fetch -> streams raw .xlsx + X-CF-Colo)
 *   2. Shared `src/shared/excel-parser.ts` (SheetJS parse, strips เลขบัตรประชาชน, SHA-256 hash)
 *   3. POST /api/sync/touch      (1 D1 row write skip when content_hash is unchanged)
 *   4. POST /api/sync/stage -> POST /api/sync/chunk (~250 rows) -> POST /api/sync/commit
 *      (calls POST /api/sync/abort on mid-sync failure so active data stays 100% intact)
 *
 * Environment variables:
 *   WORKER_URL         Target Worker origin (e.g. https://3doctor-dashboard.example.workers.dev)
 *   SYNC_RUNNER_TOKEN  Shared bearer token verified timing-safely by Worker
 *
 * Usage:
 *   node scripts/th-sync-runner.mjs [--url <origin>] [--module ALL|NCDS|CARB|ELDERLY_WAIT|ELDERLY_OK|ELDERLY]
 *     [--year <YYYY_BE>] [--chunk-size 250] [--max-retries 2] [--retry-delay-ms 5000]
 *     [--inter-module-delay-ms 2000] [--dry-run] [--now <ISO>]
 */

import { pathToFileURL } from 'node:url';
import { loadSharedModules } from './lib/shared-loader.mjs';

const DEFAULT_CHUNK_SIZE = 250;
const MAX_CHUNK_SIZE = 500;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 5000;
const DEFAULT_INTER_MODULE_DELAY_MS = 2000;
const REQUEST_TIMEOUT_MS = 60_000;

function createTimeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

function scrubFatalMessage(msg, token) {
  let safe = String(msg ?? '');
  if (token) {
    safe = safe.split(token).join('[REDACTED_TOKEN]');
  }
  return safe
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')
    .replace(/\b\d-\d{4}-\d{5}-\d{2}-\d\b/g, 'X-XXXX-XXXXX-XX-X')
    .replace(/\b0[689]\d{8}\b/g, 'XXX')
    .replace(/\+66[689]\d{8}\b/g, '+66XXX');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveInt(raw, flagName, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!/^\d+$/.test(String(raw))) {
    throw new Error(`${flagName} must be an integer between ${min} and ${max}`);
  }
  const value = Number.parseInt(String(raw), 10);
  if (value < min || value > max) {
    throw new Error(`${flagName} must be between ${min} and ${max}`);
  }
  return value;
}

export function parseCliArgs(argv, env = process.env) {
  const opts = {
    workerUrl: (env.WORKER_URL ?? '').trim(),
    token: (env.SYNC_RUNNER_TOKEN ?? '').trim(),
    moduleArg: 'ALL',
    yearArg: '',
    chunkSize: DEFAULT_CHUNK_SIZE,
    maxRetries: DEFAULT_MAX_RETRIES,
    retryDelayMs: DEFAULT_RETRY_DELAY_MS,
    interModuleDelayMs: DEFAULT_INTER_MODULE_DELAY_MS,
    dryRun: false,
    nowIso: (env.SYNC_NOW_ISO ?? '').trim(),
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--url':
        opts.workerUrl = next().trim();
        break;
      case '--module':
        opts.moduleArg = next().trim().toUpperCase();
        break;
      case '--year':
      case '--budget-year':
        opts.yearArg = next().trim();
        break;
      case '--chunk-size':
        opts.chunkSize = parsePositiveInt(next(), '--chunk-size', { min: 1, max: MAX_CHUNK_SIZE });
        break;
      case '--max-retries':
        opts.maxRetries = parsePositiveInt(next(), '--max-retries', { min: 1, max: 10 });
        break;
      case '--retry-delay-ms':
        opts.retryDelayMs = parsePositiveInt(next(), '--retry-delay-ms', { min: 0, max: 300_000 });
        break;
      case '--inter-module-delay-ms':
        opts.interModuleDelayMs = parsePositiveInt(next(), '--inter-module-delay-ms', {
          min: 0,
          max: 300_000,
        });
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--now':
        opts.nowIso = next().trim();
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  opts.workerUrl = opts.workerUrl.replace(/\/+$/, '');
  return opts;
}

function createSafeLogger(maskPII, secretToken, logStream = console) {
  const scrub = (msg) => {
    let text = String(msg ?? '');
    if (secretToken) {
      text = text.split(secretToken).join('[REDACTED_TOKEN]');
    }
    return maskPII(text);
  };

  return {
    info: (msg) => logStream.log(scrub(msg)),
    warn: (msg) => logStream.warn(scrub(msg)),
    error: (msg) => logStream.error(scrub(msg)),
  };
}

async function readErrorMessage(response, maskPII) {
  const text = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(text);
    const errMsg = parsed?.error?.message || parsed?.error || text;
    return maskPII(String(errMsg)).slice(0, 200);
  } catch {
    return maskPII(text).slice(0, 200);
  }
}

async function postJson(fetchFn, url, token, payload, maskPII) {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: createTimeoutSignal(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const msg = await readErrorMessage(res, maskPII);
    throw new Error(`HTTP ${res.status} from ${new URL(url).pathname}: ${msg}`);
  }

  return res.json();
}

async function syncSingleModuleOnce({
  fetchFn,
  workerUrl,
  token,
  moduleKey,
  budgetYear,
  chunkSize,
  dryRun,
  shared,
  log,
}) {
  const { parseExcelBuffer, maskPII } = shared;

  // 1. Fetch raw .xlsx stream via Worker Proxy-Fetch (colo: "BKK")
  const rawRes = await fetchFn(`${workerUrl}/api/sync/fetch-raw`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ moduleKey, budgetYear }),
    signal: createTimeoutSignal(REQUEST_TIMEOUT_MS),
  });

  const colo = rawRes.headers.get('X-CF-Colo') || 'unknown';
  const fileName = rawRes.headers.get('X-Upstream-FileName') || 'export.xlsx';

  if (!rawRes.ok) {
    const msg = await readErrorMessage(rawRes, maskPII);
    throw new Error(`fetch-raw HTTP ${rawRes.status} (colo=${colo}): ${msg}`);
  }

  if (colo !== 'BKK' && colo !== 'local') {
    log.warn(
      `⚠️ [${moduleKey}] Worker executed at colo="${colo}" (expected "BKK" for Thailand routing)`,
    );
  }

  const buffer = await rawRes.arrayBuffer();
  log.info(`📦 [${moduleKey}] Downloaded ${buffer.byteLength} bytes (${fileName}, colo=${colo})`);

  // 2. Parse outside Worker via shared SheetJS parser (strips เลขบัตรประชาชน + computes SHA-256)
  const parsed = await parseExcelBuffer(buffer, moduleKey);
  log.info(
    `🧮 [${moduleKey}] Parsed ${parsed.rowCount} rows (hash=${parsed.contentHash.slice(0, 12)}...)`,
  );

  // 3. Content-hash skip check (1 D1 row write when unchanged)
  const touch = await postJson(
    fetchFn,
    `${workerUrl}/api/sync/touch`,
    token,
    {
      moduleKey,
      budgetYear,
      contentHash: parsed.contentHash,
      source: 'runner',
      colo,
    },
    maskPII,
  );

  if (touch?.skipped === true) {
    log.info(`⏭️ [${moduleKey}] Content unchanged — skipped rewrite (${parsed.rowCount} rows)`);
    return { moduleKey, status: 'skipped', rowCount: parsed.rowCount, colo };
  }

  if (dryRun) {
    log.info(`🧪 [${moduleKey}] Dry-run mode — would stage & commit ${parsed.rowCount} rows`);
    return { moduleKey, status: 'dry-run', rowCount: parsed.rowCount, colo };
  }

  // 4. Stage -> Chunk (~250 rows) -> Commit (with automatic Abort on failure)
  const staged = await postJson(
    fetchFn,
    `${workerUrl}/api/sync/stage`,
    token,
    {
      moduleKey,
      budgetYear,
      contentHash: parsed.contentHash,
      expectedRows: parsed.rowCount,
      source: 'runner',
      colo,
    },
    maskPII,
  );

  const runId = staged?.runId;
  if (!runId) {
    throw new Error(`stage did not return runId for ${moduleKey}`);
  }

  try {
    const totalChunks = Math.ceil(parsed.rows.length / chunkSize);
    for (
      let offset = 0, chunkIdx = 1;
      offset < parsed.rows.length;
      offset += chunkSize, chunkIdx++
    ) {
      const slice = parsed.rows.slice(offset, offset + chunkSize);
      const chunkRes = await postJson(
        fetchFn,
        `${workerUrl}/api/sync/chunk`,
        token,
        {
          runId,
          moduleKey,
          rows: slice,
        },
        maskPII,
      );
      log.info(
        `   ↳ [${moduleKey}] chunk ${chunkIdx}/${totalChunks}: received ${chunkRes.receivedRows}/${parsed.rowCount}`,
      );
    }

    const committed = await postJson(
      fetchFn,
      `${workerUrl}/api/sync/commit`,
      token,
      { runId },
      maskPII,
    );

    log.info(
      `✅ [${moduleKey}] Committed ${committed.rowCount} rows (updatedAt=${committed.updatedAt}, colo=${colo})`,
    );
    return { moduleKey, status: 'committed', rowCount: committed.rowCount, colo };
  } catch (err) {
    const reason = maskPII(err instanceof Error ? err.message : String(err)).slice(0, 500);
    try {
      await postJson(fetchFn, `${workerUrl}/api/sync/abort`, token, { runId, reason }, maskPII);
      log.warn(`🛑 [${moduleKey}] Aborted staged run ${runId} (active data preserved)`);
    } catch (abortErr) {
      log.error(
        `⚠️ [${moduleKey}] Failed to abort run ${runId}: ${abortErr instanceof Error ? abortErr.message : String(abortErr)}`,
      );
    }
    throw err;
  }
}

export async function runSyncRunner(
  argv,
  { env = process.env, fetchFn = fetch, logStream = console } = {},
) {
  const shared = await loadSharedModules();
  const { getCurrentBudgetYear, normalizeBudgetYear, resolveModuleKeys, maskPII } = shared;

  const opts = parseCliArgs(argv, env);
  if (opts.help) {
    logStream.log(
      [
        'Usage: WORKER_URL=https://<worker> SYNC_RUNNER_TOKEN=<token> node scripts/th-sync-runner.mjs [options]',
        '',
        'Options:',
        '  --url <origin>                 Worker origin (or WORKER_URL env)',
        '  --module <key>                 ALL | NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY (default: ALL)',
        '  --year <YYYY_BE>               4-digit Thai fiscal year 2565..2650 (default: Oct-1 ICT auto-detect)',
        '  --chunk-size <N>               Rows per /api/sync/chunk request (1..500, default: 250)',
        '  --max-retries <N>              Attempts per module (default: 2)',
        '  --retry-delay-ms <ms>          Delay between retries (default: 5000)',
        '  --inter-module-delay-ms <ms>   Delay between modules (default: 2000)',
        '  --dry-run                      Fetch, parse, and check /api/sync/touch without committing',
        '  --now <ISO>                    Override clock for fiscal year rollover testing',
      ].join('\n'),
    );
    return { ok: true, results: [] };
  }

  const log = createSafeLogger(maskPII, opts.token, logStream);

  if (!opts.workerUrl) {
    throw new Error('Missing WORKER_URL (set WORKER_URL env var or pass --url <origin>)');
  }
  try {
    new URL(opts.workerUrl);
  } catch {
    throw new Error('Invalid WORKER_URL format');
  }

  if (!opts.token) {
    throw new Error('Missing SYNC_RUNNER_TOKEN environment variable');
  }

  const modules = resolveModuleKeys(opts.moduleArg);
  if (!modules) {
    throw new Error(
      `Invalid --module "${opts.moduleArg}" (expected ALL, NCDS, CARB, ELDERLY_WAIT, ELDERLY_OK, or ELDERLY)`,
    );
  }

  const nowDate = opts.nowIso ? new Date(opts.nowIso) : new Date();
  if (Number.isNaN(nowDate.getTime())) {
    throw new Error(`Invalid --now timestamp: ${opts.nowIso}`);
  }

  const budgetYear = opts.yearArg
    ? normalizeBudgetYear(opts.yearArg)
    : getCurrentBudgetYear(nowDate);
  if (!budgetYear) {
    throw new Error(
      `Invalid --year "${opts.yearArg}" (expected 4-digit Thai fiscal year in 2565..2650)`,
    );
  }

  log.info(
    `▶ Starting TH Sync Runner: budgetYear=${budgetYear}, modules=[${modules.join(', ')}], chunkSize=${opts.chunkSize}, maxRetries=${opts.maxRetries}`,
  );

  const results = [];
  let failedCount = 0;

  for (let idx = 0; idx < modules.length; idx++) {
    const moduleKey = modules[idx];
    if (idx > 0 && opts.interModuleDelayMs > 0) {
      await sleep(opts.interModuleDelayMs);
    }

    let moduleSucceeded = false;
    let lastError = null;

    for (let attempt = 1; attempt <= opts.maxRetries; attempt++) {
      log.info(`── [${moduleKey}] attempt ${attempt}/${opts.maxRetries} (year=${budgetYear}) ──`);
      try {
        const res = await syncSingleModuleOnce({
          fetchFn,
          workerUrl: opts.workerUrl,
          token: opts.token,
          moduleKey,
          budgetYear,
          chunkSize: opts.chunkSize,
          dryRun: opts.dryRun,
          shared,
          log,
        });
        results.push(res);
        moduleSucceeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        log.error(`❌ [${moduleKey}] attempt ${attempt}/${opts.maxRetries} failed: ${lastError}`);
        if (attempt < opts.maxRetries && opts.retryDelayMs > 0) {
          await sleep(opts.retryDelayMs);
        }
      }
    }

    if (!moduleSucceeded) {
      failedCount += 1;
      results.push({
        moduleKey,
        status: 'failed',
        error: scrubFatalMessage(maskPII(lastError ?? 'unknown error'), opts.token),
      });
    }
  }

  if (failedCount > 0) {
    log.error(`⚠️ TH Sync Runner finished with ${failedCount}/${modules.length} failed module(s)`);
    return { ok: false, budgetYear, results };
  }

  log.info(
    `🎉 TH Sync Runner finished successfully (${modules.length}/${modules.length} modules, year=${budgetYear})`,
  );
  return { ok: true, budgetYear, results };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runSyncRunner(process.argv.slice(2))
    .then((summary) => {
      process.exit(summary.ok ? 0 : 1);
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      const token = (process.env.SYNC_RUNNER_TOKEN ?? '').trim();
      console.error(`❌ TH Sync Runner error: ${scrubFatalMessage(msg, token)}`);
      process.exit(1);
    });
}
