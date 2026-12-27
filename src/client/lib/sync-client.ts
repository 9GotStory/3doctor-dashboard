/**
 * Browser-side Sync Console orchestrator (ADR-0007).
 *
 * Runs strictly in the `SUPER_ADMIN` browser in Thailand so Cloudflare Anycast routes
 * `POST /api/sync/fetch-raw` through `colo: "BKK"` while offloading SheetJS `.xlsx`
 * decompression/parsing out of the Cloudflare Workers Free (`10ms` CPU) request path.
 *
 * Pipeline per concrete dataset module:
 *   1. `POST /api/sync/fetch-raw` -> streams raw `.xlsx` + `X-CF-Colo` + `X-Upstream-FileName`
 *   2. Lazy-load `@shared/excel-parser` (SheetJS) -> parses rows, cuts full national IDs, computes SHA-256
 *   3. `POST /api/sync/touch` -> 1-row D1 skip when `content_hash` is unchanged
 *   4. `POST /api/sync/stage` -> `POST /api/sync/chunk` (~250 rows) -> `POST /api/sync/commit`
 *      (invokes `POST /api/sync/abort` on mid-sync failure so active data stays 100% intact)
 */

import {
  maskPII,
  MAX_SYNC_CHUNK_ROWS,
  normalizeBudgetYear,
  resolveModuleKeys,
  type DatasetModuleKey,
  type SyncAbortResponse,
  type SyncChunkResponse,
  type SyncCommitResponse,
  type SyncStageResponse,
  type SyncTouchResponse,
} from '@shared/index';
import { joinThaiList } from '@/features/overview/format';
import type { LogEntry, ModuleKey } from '@/types/api';
import { describeSync, SYNC_NAMES } from './sync-names';
import {
  ApiError,
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  dispatchUnauthorized,
  extractApiError,
} from './api';

export const DEFAULT_SYNC_CHUNK_SIZE = 250;
const DEFAULT_MAX_FETCH_RETRIES = 2;
const DEFAULT_FETCH_RETRY_DELAY_MS = 2000;
const RETRYABLE_FETCH_STATUSES = new Set([502, 503, 504]);

export type SyncPhase =
  | 'fetching'
  | 'parsing'
  | 'touching'
  | 'staging'
  | 'uploading'
  | 'committing'
  | 'skipped'
  | 'done'
  | 'error';

export interface SyncProgress {
  moduleKey: DatasetModuleKey;
  moduleIndex: number;
  moduleTotal: number;
  phase: SyncPhase;
  colo?: string;
  chunkIndex?: number;
  chunkTotal?: number;
  uploadedRows?: number;
  totalRows?: number;
}

export interface SyncModuleOutcome {
  moduleKey: DatasetModuleKey;
  status: 'committed' | 'skipped' | 'failed';
  rowCount?: number;
  updatedAt?: string;
  colo?: string;
  error?: string;
}

export interface SyncRunResult {
  success: boolean;
  budgetYear: string;
  results: SyncModuleOutcome[];
  logs: LogEntry[];
  error?: string;
}

export interface RunBrowserSyncOptions {
  moduleKey: ModuleKey;
  budgetYear: string;
  chunkSize?: number;
  maxFetchRetries?: number;
  retryDelayMs?: number;
  onLog?: (entry: LogEntry) => void;
  onProgress?: (progress: SyncProgress) => void;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatIctTime(date: Date): string {
  const bangkok = new Date(date.getTime() + ICT_OFFSET_MS);
  const hh = String(bangkok.getUTCHours()).padStart(2, '0');
  const mm = String(bangkok.getUTCMinutes()).padStart(2, '0');
  const ss = String(bangkok.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

async function readJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function postSyncJson<T>(fetchFn: typeof fetch, path: string, body: unknown): Promise<T> {
  const res = await fetchFn(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
    },
    body: JSON.stringify(body),
  });

  const data = await readJsonSafe(res);

  if (res.status === 401) {
    dispatchUnauthorized();
    const { code, message } = extractApiError(data, `POST ${path} HTTP 401`);
    throw new ApiError(401, message, code ?? 'UNAUTHORIZED');
  }

  if (!res.ok) {
    const { code, message } = extractApiError(data, `POST ${path} HTTP ${res.status}`);
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncSingleModule(params: {
  fetchFn: typeof fetch;
  moduleKey: DatasetModuleKey;
  budgetYear: string;
  moduleIndex: number;
  moduleTotal: number;
  chunkSize: number;
  maxFetchRetries: number;
  retryDelayMs: number;
  emit: (msg: string) => void;
  onProgress?: (progress: SyncProgress) => void;
}): Promise<SyncModuleOutcome> {
  const {
    fetchFn,
    moduleKey,
    budgetYear,
    moduleIndex,
    moduleTotal,
    chunkSize,
    maxFetchRetries,
    retryDelayMs,
    emit,
    onProgress,
  } = params;

  const name = SYNC_NAMES[moduleKey];
  emit(`── ${name} (${moduleIndex}/${moduleTotal})`);
  onProgress?.({ moduleKey, moduleIndex, moduleTotal, phase: 'fetching' });

  // 1. Fetch raw .xlsx bytes through Worker Proxy-Fetch (colo: "BKK") with transient 502/503/504 retry
  let rawRes: Response | null = null;
  let colo = 'unknown';
  let fileName = 'export.xlsx';

  for (let attempt = 1; attempt <= maxFetchRetries; attempt++) {
    try {
      rawRes = await fetchFn('/api/sync/fetch-raw', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
        body: JSON.stringify({ moduleKey, budgetYear }),
      });
    } catch (err) {
      if (attempt < maxFetchRetries) {
        const errMsg = maskPII(err instanceof Error ? err.message : String(err)).slice(0, 200);
        emit(`⚠️ เชื่อมต่อไม่สำเร็จ (${errMsg}) ลองใหม่ครั้งที่ ${attempt + 1}/${maxFetchRetries}`);
        if (retryDelayMs > 0) await sleep(retryDelayMs);
        continue;
      }
      throw err;
    }

    colo = (rawRes.headers.get('X-CF-Colo')?.trim() || 'unknown').slice(0, 16);
    fileName = rawRes.headers.get('X-Upstream-FileName')?.trim() || 'export.xlsx';

    if (rawRes.status === 401) {
      const data = await readJsonSafe(rawRes);
      dispatchUnauthorized();
      const { code, message } = extractApiError(data, 'Session expired');
      throw new ApiError(401, message, code ?? 'UNAUTHORIZED');
    }

    if (rawRes.ok) {
      break;
    }

    const data = await readJsonSafe(rawRes);
    const { message } = extractApiError(data, `fetch-raw HTTP ${rawRes.status}`);
    const safeMsg = maskPII(message).slice(0, 200);

    if (RETRYABLE_FETCH_STATUSES.has(rawRes.status) && attempt < maxFetchRetries) {
      emit(
        `⚠️ ดึงไฟล์ไม่สำเร็จ HTTP ${rawRes.status} (colo=${colo}): ${safeMsg} ลองใหม่ครั้งที่ ${attempt + 1}/${maxFetchRetries}`,
      );
      if (retryDelayMs > 0) await sleep(retryDelayMs);
      continue;
    }

    emit(`❌ ดึงไฟล์ไม่สำเร็จ HTTP ${rawRes.status} (colo=${colo}): ${safeMsg}`);
    onProgress?.({ moduleKey, moduleIndex, moduleTotal, phase: 'error', colo });
    return { moduleKey, status: 'failed', colo, error: safeMsg };
  }

  if (!rawRes) {
    throw new Error(`fetch-raw failed for ${moduleKey}`);
  }

  if (colo !== 'BKK' && colo !== 'local') {
    emit(
      `⚠️ ดึงผ่าน colo=${colo} แทน BKK ครั้งต่อไประบบ 3 หมออาจไม่ตอบ เพราะรับเฉพาะการเชื่อมต่อจากในประเทศไทย`,
    );
  }

  const buffer = await rawRes.arrayBuffer();
  emit(`ดึงไฟล์แล้ว ${buffer.byteLength.toLocaleString('th-TH')} ไบต์ (${fileName}, colo=${colo})`);
  onProgress?.({ moduleKey, moduleIndex, moduleTotal, phase: 'parsing', colo });

  // 2. Lazy-load SheetJS parser outside the main dashboard bundle (cuts full national IDs + SHA-256)
  const { parseExcelBuffer } = await import('@shared/excel-parser');
  const parsed = await parseExcelBuffer(buffer, moduleKey);
  emit(
    `อ่านไฟล์แล้ว ${parsed.rowCount.toLocaleString('th-TH')} แถว (hash=${parsed.contentHash.slice(0, 12)})`,
  );

  if (parsed.cutIdCount > 0) {
    emit(
      `⚠️ ไฟล์มีเลขประจำตัวประชาชนเต็ม 13 หลัก ${parsed.cutIdCount.toLocaleString('th-TH')} ช่อง ระบบเก็บเพียง 8 หลักแรก`,
    );
  }

  // 3. Content-hash skip check (1 D1 row write when data is unchanged)
  onProgress?.({
    moduleKey,
    moduleIndex,
    moduleTotal,
    phase: 'touching',
    colo,
    totalRows: parsed.rowCount,
  });
  const touch = await postSyncJson<SyncTouchResponse>(fetchFn, '/api/sync/touch', {
    moduleKey,
    budgetYear,
    contentHash: parsed.contentHash,
    source: 'console',
    colo,
  });

  if (touch.skipped) {
    emit(`✅ ข้อมูลไม่เปลี่ยนแปลง ${parsed.rowCount.toLocaleString('th-TH')} แถว`);
    onProgress?.({
      moduleKey,
      moduleIndex,
      moduleTotal,
      phase: 'skipped',
      colo,
      totalRows: parsed.rowCount,
    });
    return {
      moduleKey,
      status: 'skipped',
      rowCount: parsed.rowCount,
      updatedAt: touch.updatedAt,
      colo,
    };
  }

  // 4. Stage -> Chunked upload (~250 rows/request) -> Atomic Commit (Abort on failure)
  onProgress?.({
    moduleKey,
    moduleIndex,
    moduleTotal,
    phase: 'staging',
    colo,
    totalRows: parsed.rowCount,
  });
  const staged = await postSyncJson<SyncStageResponse>(fetchFn, '/api/sync/stage', {
    moduleKey,
    budgetYear,
    contentHash: parsed.contentHash,
    expectedRows: parsed.rowCount,
    titleLines: parsed.titleLines,
    headers: parsed.headers,
    cutIdCount: parsed.cutIdCount,
    source: 'console',
    colo,
  });

  const runId = staged.runId;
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
      const chunkRes = await postSyncJson<SyncChunkResponse>(fetchFn, '/api/sync/chunk', {
        runId,
        moduleKey,
        rows: slice,
      });
      emit(
        `   บันทึกชุดที่ ${chunkIdx}/${totalChunks} (${chunkRes.receivedRows.toLocaleString('th-TH')}/${parsed.rowCount.toLocaleString('th-TH')} แถว)`,
      );
      onProgress?.({
        moduleKey,
        moduleIndex,
        moduleTotal,
        phase: 'uploading',
        colo,
        chunkIndex: chunkIdx,
        chunkTotal: totalChunks,
        uploadedRows: chunkRes.receivedRows,
        totalRows: parsed.rowCount,
      });
    }

    onProgress?.({
      moduleKey,
      moduleIndex,
      moduleTotal,
      phase: 'committing',
      colo,
      uploadedRows: parsed.rowCount,
      totalRows: parsed.rowCount,
    });

    const committed = await postSyncJson<SyncCommitResponse>(fetchFn, '/api/sync/commit', {
      runId,
    });

    emit(`✅ บันทึกสำเร็จ ${committed.rowCount.toLocaleString('th-TH')} แถว`);
    onProgress?.({
      moduleKey,
      moduleIndex,
      moduleTotal,
      phase: 'done',
      colo,
      uploadedRows: committed.rowCount,
      totalRows: committed.rowCount,
    });

    return {
      moduleKey,
      status: 'committed',
      rowCount: committed.rowCount,
      updatedAt: committed.updatedAt,
      colo,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      throw err;
    }

    const reason = maskPII(err instanceof Error ? err.message : String(err)).slice(0, 500);
    try {
      await postSyncJson<SyncAbortResponse>(fetchFn, '/api/sync/abort', { runId, reason });
      emit(`⚠️ ยกเลิกการบันทึกแล้ว ข้อมูลเดิมยังอยู่ครบ (run ${runId})`);
    } catch (abortErr) {
      if (abortErr instanceof ApiError && abortErr.status === 401) {
        throw abortErr;
      }
      const abortMsg = maskPII(abortErr instanceof Error ? abortErr.message : String(abortErr));
      emit(`⚠️ ยกเลิกการบันทึกไม่สำเร็จ (run ${runId}): ${abortMsg}`);
    }

    emit(`❌ ไม่สำเร็จ: ${reason}`);
    onProgress?.({ moduleKey, moduleIndex, moduleTotal, phase: 'error', colo });
    return { moduleKey, status: 'failed', colo, error: reason };
  }
}

export async function runBrowserSync(options: RunBrowserSyncOptions): Promise<SyncRunResult> {
  const modules = resolveModuleKeys(options.moduleKey);
  if (!modules) {
    throw new Error(`Invalid moduleKey: ${String(options.moduleKey).slice(0, 50)}`);
  }

  const budgetYear = normalizeBudgetYear(options.budgetYear);
  if (!budgetYear) {
    throw new Error(
      `Invalid budgetYear: "${String(options.budgetYear).slice(0, 50)}" (expected 2565..2650)`,
    );
  }

  const requestedChunk = options.chunkSize ?? DEFAULT_SYNC_CHUNK_SIZE;
  const chunkSize = Number.isFinite(requestedChunk)
    ? Math.max(1, Math.min(MAX_SYNC_CHUNK_ROWS, Math.floor(requestedChunk)))
    : DEFAULT_SYNC_CHUNK_SIZE;
  const requestedRetries = options.maxFetchRetries ?? DEFAULT_MAX_FETCH_RETRIES;
  const maxFetchRetries = Number.isFinite(requestedRetries)
    ? Math.max(1, Math.min(5, Math.floor(requestedRetries)))
    : DEFAULT_MAX_FETCH_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? (options.fetchFn ? 0 : DEFAULT_FETCH_RETRY_DELAY_MS);
  const fetchFn = options.fetchFn ?? fetch;
  const getNow = options.now ?? (() => new Date());

  const logs: LogEntry[] = [];
  const emit = (rawMsg: string) => {
    const entry: LogEntry = {
      time: formatIctTime(getNow()),
      msg: maskPII(rawMsg),
    };
    logs.push(entry);
    options.onLog?.(entry);
  };

  emit(describeSync(options.moduleKey, budgetYear));

  const results: SyncModuleOutcome[] = [];
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i]!;
    try {
      const outcome = await syncSingleModule({
        fetchFn,
        moduleKey: mod,
        budgetYear,
        moduleIndex: i + 1,
        moduleTotal: modules.length,
        chunkSize,
        maxFetchRetries,
        retryDelayMs,
        emit,
        onProgress: options.onProgress,
      });
      results.push(outcome);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        throw err;
      }
      const msg = maskPII(err instanceof Error ? err.message : String(err)).slice(0, 500);
      emit(`❌ ไม่สำเร็จ: ${msg}`);
      options.onProgress?.({
        moduleKey: mod,
        moduleIndex: i + 1,
        moduleTotal: modules.length,
        phase: 'error',
      });
      results.push({ moduleKey: mod, status: 'failed', error: msg });
    }
  }

  const failed = results.filter((r) => r.status === 'failed');
  if (failed.length > 0) {
    const summary = `ไม่สำเร็จ ${failed.length} จาก ${results.length} ชุดข้อมูล ได้แก่ ${joinThaiList(failed.map((f) => SYNC_NAMES[f.moduleKey]))}`;
    emit(`⚠️ ${summary}`);
    return {
      success: false,
      budgetYear,
      results,
      logs,
      error: summary,
    };
  }

  emit(`✅ ซิงก์ครบ ${results.length} ชุดข้อมูล`);
  return {
    success: true,
    budgetYear,
    results,
    logs,
  };
}
