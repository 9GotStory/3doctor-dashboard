#!/usr/bin/env node
/**
 * 3Doctor Dashboard v6.0.0 — Headless Thailand Sync Runner (ADR-0007)
 *
 * Intended to run on a daily OS schedule (cron / systemd timer / Task Scheduler)
 * from a Thailand network host so Cloudflare Anycast routes `/api/sync/fetch-raw`
 * through `colo: "BKK"` automatically without storing MOPH credentials on the cron host.
 *
 * Pipeline per module:
 *   1. POST /api/sync/fetch-raw  (Worker Proxy-Fetch -> streams raw .xlsx + X-CF-Colo)
 *   2. Shared `src/shared/excel-parser.ts` (SheetJS parse, cuts full national IDs, SHA-256 hash)
 *   3. POST /api/sync/touch      (1 D1 row write skip when content_hash is unchanged; bypassed by --force)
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
 *     [--inter-module-delay-ms 2000] [--force] [--accept-fewer-rows]
 *     [--accept-missing-columns] [--dry-run] [--now <ISO>]
 */

import { pathToFileURL } from 'node:url';
import { loadSharedModules } from './lib/shared-loader.mjs';

const DEFAULT_CHUNK_SIZE = 250;
const MAX_CHUNK_SIZE = 500;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 5000;
const DEFAULT_INTER_MODULE_DELAY_MS = 2000;
const DEFAULT_PERSONAL_PAGE_LENGTH = 500;
const DEFAULT_PERSONAL_LIST_PAGES = 3;
const DEFAULT_PERSONAL_DETAIL_BATCH = 15;
const DEFAULT_PERSONAL_BATCH_DELAY_MS = 1000;
// A few people can fail for their own reasons. This many whole batches means upstream is down.
const MAX_FAILED_DETAIL_BATCHES_IN_A_ROW = 10;
// Keep above FETCH_RAW_BUDGET_MS of the Worker (moph-ci4-client.ts), or its errors never arrive here
const REQUEST_TIMEOUT_MS = 60_000;

const PERSONAL_MODULE_MODES = new Set(['PERSONAL', 'PERSONAL_LIST', 'PERSONAL_DETAIL']);
const DATASET_ARGS = ['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK'];
const EXPLICIT_MODULE_ARGS = [...DATASET_ARGS, 'ELDERLY'];

/**
 * By the error code of a file that the Worker refused: what the operator checks, up to the condition
 * for accepting the file, and the option that accepts it.
 */
const REFUSED_FILE_CHECKS = {
  ROWS_DROPPED: {
    check: 'compare its number of rows with the refusal above. If the source really has so few',
    option: '--accept-fewer-rows',
  },
  COLUMNS_MISSING: {
    check: 'look for these columns, which the refusal above names. If they are gone for good',
    option: '--accept-missing-columns',
  },
};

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
    .replace(/\d{8}X{5}/gi, 'XXXXXXXXXXXXX')
    .replace(/\d-\d{4}-\d{3}XX-XX-X/gi, 'X-XXXX-XXXXX-XX-X')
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
    pageLength: DEFAULT_PERSONAL_PAGE_LENGTH,
    listPagesPerBatch: DEFAULT_PERSONAL_LIST_PAGES,
    listLimit: 0,
    detailBatchSize: DEFAULT_PERSONAL_DETAIL_BATCH,
    detailLimit: 0,
    startOffset: 0,
    refreshOlderThanDays: 0,
    forceRefresh: false,
    batchDelayMs: DEFAULT_PERSONAL_BATCH_DELAY_MS,
    dryRun: false,
    force: false,
    acceptFewerRows: false,
    acceptMissingColumns: false,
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
      case '--page-length':
        opts.pageLength = parsePositiveInt(next(), '--page-length', { min: 25, max: 1000 });
        break;
      case '--list-pages-per-batch':
        opts.listPagesPerBatch = parsePositiveInt(next(), '--list-pages-per-batch', {
          min: 1,
          max: 5,
        });
        break;
      case '--list-limit':
        opts.listLimit = parsePositiveInt(next(), '--list-limit', {
          min: 0,
          max: 1_000_000,
        });
        break;
      case '--detail-batch-size':
        opts.detailBatchSize = parsePositiveInt(next(), '--detail-batch-size', { min: 1, max: 20 });
        break;
      case '--detail-limit':
        opts.detailLimit = parsePositiveInt(next(), '--detail-limit', {
          min: 0,
          max: 1_000_000,
        });
        break;
      case '--start-offset':
        opts.startOffset = parsePositiveInt(next(), '--start-offset', {
          min: 0,
          max: 10_000_000,
        });
        break;
      case '--refresh-older-than-days':
        opts.refreshOlderThanDays = parsePositiveInt(next(), '--refresh-older-than-days', {
          min: 1,
          max: 3650,
        });
        break;
      case '--force-refresh':
        opts.forceRefresh = true;
        break;
      case '--batch-delay-ms':
        opts.batchDelayMs = parsePositiveInt(next(), '--batch-delay-ms', { min: 0, max: 300_000 });
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--accept-fewer-rows':
        opts.acceptFewerRows = true;
        break;
      case '--accept-missing-columns':
        opts.acceptMissingColumns = true;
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

/** Fails before any network request unless the option has one of the `allowed` modules. */
function assertExplicitModule(option, moduleArg, allowed = EXPLICIT_MODULE_ARGS) {
  if (allowed.includes(moduleArg)) return;
  const personalHint =
    option === '--force' && PERSONAL_MODULE_MODES.has(moduleArg)
      ? '. To re-fetch personal registry details, use --force-refresh instead'
      : '';
  throw new Error(
    `${option} requires an explicit --module (one of ${allowed.join(', ')})${personalHint}`,
  );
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

async function readError(response, maskPII) {
  const text = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(text);
    const errMsg = parsed?.error?.message || parsed?.error || text;
    return { code: parsed?.error?.code, message: maskPII(String(errMsg)).slice(0, 500) };
  } catch {
    return { message: maskPII(text).slice(0, 200) };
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
    const { code, message } = await readError(res, maskPII);
    const error = new Error(`HTTP ${res.status} from ${new URL(url).pathname}: ${message}`);
    throw Object.assign(error, { code });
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
  force,
  acceptFewerRows,
  acceptMissingColumns,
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
    const { message } = await readError(rawRes, maskPII);
    throw new Error(`fetch-raw HTTP ${rawRes.status} (colo=${colo}): ${message}`);
  }

  if (colo !== 'BKK' && colo !== 'local') {
    log.warn(
      `⚠️ [${moduleKey}] Worker executed at colo="${colo}" (expected "BKK" for Thailand routing)`,
    );
  }

  const buffer = await rawRes.arrayBuffer();
  log.info(`📦 [${moduleKey}] Downloaded ${buffer.byteLength} bytes (${fileName}, colo=${colo})`);

  // 2. Parse outside Worker via shared SheetJS parser (cuts full national IDs + computes SHA-256)
  const parsed = await parseExcelBuffer(buffer, moduleKey);
  log.info(
    `🧮 [${moduleKey}] Parsed ${parsed.rowCount} rows (hash=${parsed.contentHash.slice(0, 12)}...)`,
  );

  if (parsed.cutIdCount > 0) {
    log.warn(
      `⚠️ [${moduleKey}] ${parsed.cutIdCount} cells held a full 13-digit national ID. Only the first 8 digits are kept; tell the owner of the 3-doctor system`,
    );
  }

  // 3. Content-hash skip check (1 D1 row write when unchanged); a forced run always re-ingests
  if (!force) {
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
      titleLines: parsed.titleLines,
      headers: parsed.headers,
      cutIdCount: parsed.cutIdCount,
      source: 'runner',
      colo,
      ...(acceptFewerRows ? { acceptFewerRows: true } : {}),
      ...(acceptMissingColumns ? { acceptMissingColumns: true } : {}),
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

async function postJsonWithRetry({
  fetchFn,
  url,
  token,
  payload,
  maskPII,
  maxRetries,
  retryDelayMs,
  log,
  label,
}) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await postJson(fetchFn, url, token, payload, maskPII);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(`⚠️ [${label}] attempt ${attempt}/${maxRetries} failed: ${msg}`);
      if (attempt < maxRetries && retryDelayMs > 0) {
        await sleep(retryDelayMs);
      }
    }
  }
  throw lastErr;
}

/** Keeps the weekly totals per service unit. The refresh is committed, so an error never fails it. */
async function captureRegistrySnapshot({ opts, fetchFn, maskPII, log, payload }) {
  const moduleKey = 'PERSONAL_SNAPSHOT';
  try {
    const res = await postJsonWithRetry({
      fetchFn,
      url: `${opts.workerUrl}/api/sync/personal/snapshot`,
      token: opts.token,
      payload,
      maskPII,
      maxRetries: opts.maxRetries,
      retryDelayMs: opts.retryDelayMs,
      log,
      label: moduleKey,
    });
    if (!res.saved) {
      log.warn(
        `⚠️ [${moduleKey}] Not saved: too many people were not reached in this refresh. Run it again to keep this week`,
      );
      return { moduleKey, status: 'skipped' };
    }
    log.info(`✅ [${moduleKey}] Saved totals of ${res.unitCount} units for ${res.snapshotDate}`);
    return { moduleKey, status: 'committed', rowCount: res.unitCount };
  } catch (err) {
    const error = scrubFatalMessage(maskPII(String(err?.message ?? err)), opts.token);
    log.error(`⚠️ [${moduleKey}] Failed. The registry refresh itself is committed: ${error}`);
    return { moduleKey, status: 'failed', error };
  }
}

async function runPersonalRegistrySync({ opts, fetchFn, shared, log }) {
  const { maskPII } = shared;
  const runStage1 = opts.moduleArg === 'PERSONAL' || opts.moduleArg === 'PERSONAL_LIST';
  const runStage2 = opts.moduleArg === 'PERSONAL' || opts.moduleArg === 'PERSONAL_DETAIL';

  if (opts.dryRun) {
    log.info(
      `🧪 [${opts.moduleArg}] Dry-run mode — skipping live Worker mutations (pageLength=${opts.pageLength}, detailBatchSize=${opts.detailBatchSize})`,
    );
    return { ok: true, results: [{ moduleKey: opts.moduleArg, status: 'dry-run' }] };
  }

  const results = [];
  // Set once the whole list is scanned. A snapshot needs it, and the details of the same run
  let refreshStartedAt;

  if (runStage1) {
    let cursor = opts.startOffset;
    let scanId;
    let firstBatchAt;
    let totalScanned = 0;
    let totalWritten = 0;
    let totalSkipped = 0;
    let deactivatedCount = 0;
    let recordsTotal = 0;
    let batchNum = 0;

    const isFullScan = opts.startOffset === 0 && opts.listLimit === 0;

    log.info(
      `▶ [PERSONAL_LIST] Starting Stage 1 list sync (start=${cursor}, length=${opts.pageLength}, maxPages=${opts.listPagesPerBatch}, listLimit=${opts.listLimit || 'unlimited'}, fullScan=${isFullScan})`,
    );

    while (true) {
      if (opts.listLimit > 0 && totalScanned >= opts.listLimit) {
        log.info(
          `⏹️ [PERSONAL_LIST] Reached --list-limit=${opts.listLimit}. Resume with --module PERSONAL_LIST --start-offset ${cursor}`,
        );
        break;
      }

      batchNum += 1;
      const remainingRows = opts.listLimit > 0 ? opts.listLimit - totalScanned : 0;
      const effectiveLength =
        remainingRows > 0
          ? Math.max(25, Math.min(opts.pageLength, remainingRows))
          : opts.pageLength;
      const effectiveMaxPages =
        remainingRows > 0
          ? Math.max(
              1,
              Math.min(opts.listPagesPerBatch, Math.ceil(remainingRows / effectiveLength)),
            )
          : opts.listPagesPerBatch;

      const res = await postJsonWithRetry({
        fetchFn,
        url: `${opts.workerUrl}/api/sync/personal/sync-list-batch`,
        token: opts.token,
        payload: {
          start: cursor,
          length: effectiveLength,
          maxPages: effectiveMaxPages,
          fullScan: isFullScan,
          ...(scanId ? { scanId } : {}),
        },
        maskPII,
        maxRetries: opts.maxRetries,
        retryDelayMs: opts.retryDelayMs,
        log,
        label: `PERSONAL_LIST#${batchNum}`,
      });

      scanId = res.scanId;
      firstBatchAt ??= res.syncedAt;
      recordsTotal = res.recordsTotal ?? recordsTotal;
      totalScanned += res.rowsScanned ?? 0;
      totalWritten += res.rowsWritten ?? 0;
      totalSkipped += res.rowsSkipped ?? 0;
      deactivatedCount += res.deactivatedCount ?? 0;
      cursor = res.nextStart;

      log.info(
        `   ↳ [PERSONAL_LIST] batch #${batchNum}: nextStart=${cursor}/${recordsTotal} (+${res.rowsWritten} written, ${res.rowsSkipped} skipped, colo=${res.colo})`,
      );

      if (isFullScan && res.completed) refreshStartedAt = firstBatchAt;
      if (!res.hasMore || res.completed) break;
      if (opts.batchDelayMs > 0) await sleep(opts.batchDelayMs);
    }

    log.info(
      `✅ [PERSONAL_LIST] Completed: scanned=${totalScanned}, written=${totalWritten}, skipped=${totalSkipped}, deactivated=${deactivatedCount}`,
    );
    results.push({
      moduleKey: 'PERSONAL_LIST',
      status: 'committed',
      rowCount: totalScanned,
      writtenCount: totalWritten,
      deactivatedCount,
    });
  }

  if (runStage2) {
    // One cut-off for the whole run, so that a person fetched in this run is not due again.
    const refreshBefore = opts.forceRefresh ? new Date().toISOString() : undefined;
    let start = 0;
    let totalEnriched = 0;
    let totalWritten = 0;
    let totalFailed = 0;
    let failedBatchesInARow = 0;
    let batchNum = 0;

    log.info(
      `▶ [PERSONAL_DETAIL] Starting Stage 2 incremental detail sync (batchSize=${opts.detailBatchSize}, detailLimit=${opts.detailLimit || 'unlimited'}, refreshOlderThanDays=${opts.refreshOlderThanDays || 'off'})`,
    );

    while (true) {
      const totalRequested = totalEnriched + totalFailed;
      if (opts.detailLimit > 0 && totalRequested >= opts.detailLimit) {
        log.info(
          `⏹️ [PERSONAL_DETAIL] Reached --detail-limit=${opts.detailLimit}. The next run continues with the people who are still due`,
        );
        break;
      }

      batchNum += 1;
      const remainingAllowance =
        opts.detailLimit > 0
          ? Math.min(opts.detailBatchSize, opts.detailLimit - totalRequested)
          : opts.detailBatchSize;

      const res = await postJsonWithRetry({
        fetchFn,
        url: `${opts.workerUrl}/api/sync/personal/sync-detail-batch`,
        token: opts.token,
        payload: {
          start,
          maxModals: remainingAllowance,
          ...(refreshBefore ? { refreshBefore } : {}),
          ...(opts.refreshOlderThanDays > 0
            ? { refreshOlderThanDays: opts.refreshOlderThanDays }
            : {}),
        },
        maskPII,
        maxRetries: opts.maxRetries,
        retryDelayMs: opts.retryDelayMs,
        log,
        label: `PERSONAL_DETAIL#${batchNum}`,
      });

      totalEnriched += res.enrichedCount ?? 0;
      totalWritten += res.writtenCount ?? 0;
      totalFailed += res.failedCount ?? 0;
      start = res.nextStart;

      log.info(
        `   ↳ [PERSONAL_DETAIL] batch #${batchNum}: enriched=${totalEnriched}, failed=${totalFailed} (colo=${res.colo})`,
      );

      failedBatchesInARow =
        res.failedCount > 0 && res.enrichedCount === 0 ? failedBatchesInARow + 1 : 0;
      if (failedBatchesInARow >= MAX_FAILED_DETAIL_BATCHES_IN_A_ROW) {
        throw new Error(
          `PERSONAL_DETAIL stopped: nobody could be fetched in ${failedBatchesInARow} batches in a row (enriched=${totalEnriched}, failed=${totalFailed})`,
        );
      }

      if (!res.hasMore) break;
      if (opts.batchDelayMs > 0) await sleep(opts.batchDelayMs);
    }

    log.info(
      `✅ [PERSONAL_DETAIL] Finished: enriched=${totalEnriched}, written=${totalWritten}, failed=${totalFailed}`,
    );
    results.push({
      moduleKey: 'PERSONAL_DETAIL',
      status: 'committed',
      enrichedCount: totalEnriched,
      writtenCount: totalWritten,
      failedCount: totalFailed,
    });

    if (refreshStartedAt) {
      results.push(
        await captureRegistrySnapshot({
          opts,
          fetchFn,
          maskPII,
          log,
          payload: { refreshStartedAt },
        }),
      );
    }
  }

  return { ok: true, results };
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
        '  --module <key>                 ALL | NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | PERSONAL | PERSONAL_LIST | PERSONAL_DETAIL (default: ALL)',
        '  --year <YYYY_BE>               4-digit Thai fiscal year 2565..2650 (default: Oct-1 ICT auto-detect)',
        '  --chunk-size <N>               Rows per /api/sync/chunk request (1..500, default: 250)',
        '  --max-retries <N>              Attempts per module/batch (default: 2)',
        '  --retry-delay-ms <ms>          Delay between retries (default: 5000)',
        '  --inter-module-delay-ms <ms>   Delay between modules (default: 2000)',
        '  --page-length <N>              Personal list page size (25..1000, default: 500)',
        '  --list-pages-per-batch <N>     Personal list pages per Worker call (1..5, default: 3)',
        '  --list-limit <N>               Stop Stage 1 after scanning N rows (0 = unlimited; disables fullScan deactivation)',
        '  --detail-batch-size <N>        Personal detail modals per Worker call (1..20, default: 15)',
        '  --detail-limit <N>             Stop Stage 2 after requesting N people, failed ones included (0 = unlimited)',
        '  --start-offset <N>             Resume cursor for the Stage 1 list scan (default: 0)',
        '  --refresh-older-than-days <N>  Rolling Stage 2 refresh for details older than N days, oldest first',
        '  --force-refresh                Force Stage 2 re-fetch even if detail already synced',
        '  --batch-delay-ms <ms>          Delay between Personal Worker batches (default: 1000)',
        '  --force                        Forced Re-Resolve: skip /api/sync/touch and re-ingest unchanged data to match service units again',
        '                                 (requires --module NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY; do not use in scheduled timers)',
        '  --accept-fewer-rows            Use a file that lost more than half of its rows, after checking the source',
        '                                 (requires --module as --force does; do not use in scheduled timers)',
        '  --accept-missing-columns       Use a file that lost a column that figures are computed from, after checking the source',
        '                                 (requires --module NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK; do not use in scheduled timers)',
        '  --dry-run                      Fetch, parse, and check /api/sync/touch without committing (with --force: fetch and parse only)',
        '  --now <ISO>                    Override clock for fiscal year rollover testing',
      ].join('\n'),
    );
    return { ok: true, results: [] };
  }

  if (opts.force) assertExplicitModule('--force', opts.moduleArg);
  if (opts.acceptFewerRows) assertExplicitModule('--accept-fewer-rows', opts.moduleArg);
  if (opts.acceptMissingColumns) {
    assertExplicitModule('--accept-missing-columns', opts.moduleArg, DATASET_ARGS);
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

  if (opts.moduleArg === 'PERSONAL_DETAIL' && opts.startOffset > 0) {
    throw new Error(
      '--start-offset applies only to the list scan. PERSONAL_DETAIL always continues with the people who are still due',
    );
  }

  if (PERSONAL_MODULE_MODES.has(opts.moduleArg)) {
    return runPersonalRegistrySync({ opts, fetchFn, shared, log });
  }

  const modules = resolveModuleKeys(opts.moduleArg);
  if (!modules) {
    throw new Error(
      `Invalid --module "${opts.moduleArg}" (expected ALL, NCDS, CARB, ELDERLY_WAIT, ELDERLY_OK, ELDERLY, PERSONAL, PERSONAL_LIST, or PERSONAL_DETAIL)`,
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

  if (opts.force) {
    log.warn(
      opts.dryRun
        ? '⚠️ Forced Re-Resolve (--force --dry-run): fetching and parsing only, nothing will be staged'
        : '⚠️ Forced Re-Resolve (--force): skipping /api/sync/touch and re-ingesting every row even when the source data is unchanged',
    );
  }

  const results = [];
  let failedCount = 0;
  const refusedFiles = [];

  for (let idx = 0; idx < modules.length; idx++) {
    const moduleKey = modules[idx];
    if (idx > 0 && opts.interModuleDelayMs > 0) {
      await sleep(opts.interModuleDelayMs);
    }

    let moduleSucceeded = false;
    let lastError = null;
    let refusedFile;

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
          force: opts.force,
          acceptFewerRows: opts.acceptFewerRows,
          acceptMissingColumns: opts.acceptMissingColumns,
          shared,
          log,
        });
        results.push(res);
        moduleSucceeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        // Kept when a later attempt fails for another reason
        refusedFile = REFUSED_FILE_CHECKS[err?.code] ?? refusedFile;
        log.error(`❌ [${moduleKey}] attempt ${attempt}/${opts.maxRetries} failed: ${lastError}`);
        if (attempt < opts.maxRetries && opts.retryDelayMs > 0) {
          await sleep(opts.retryDelayMs);
        }
      }
    }

    if (!moduleSucceeded) {
      failedCount += 1;
      if (refusedFile) refusedFiles.push({ moduleKey, ...refusedFile });
      results.push({
        moduleKey,
        status: 'failed',
        error: scrubFatalMessage(maskPII(lastError ?? 'unknown error'), opts.token),
      });
    }
  }

  if (failedCount > 0) {
    log.error(`⚠️ TH Sync Runner finished with ${failedCount}/${modules.length} failed module(s)`);
    for (const { moduleKey, check, option } of refusedFiles) {
      // A file can lack both rows and columns, and then needs both options
      const options = [
        ...(opts.acceptFewerRows ? ['--accept-fewer-rows'] : []),
        ...(opts.acceptMissingColumns ? ['--accept-missing-columns'] : []),
        option,
      ].join(' ');
      log.error(
        `🔎 [${moduleKey}] The file was refused and the data in use stays. Open this report in the 3-doctor system and ${check}, accept the file with: node scripts/th-sync-runner.mjs --module ${moduleKey} --year ${budgetYear} ${options}`,
      );
    }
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
