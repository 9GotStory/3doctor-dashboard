import {
  hasForbiddenPiiKey,
  maskPII,
  MODULE_KEYS,
  stripForbiddenPiiFields,
  type DatasetModuleKey,
  type SyncAbortResponse,
  type SyncChunkRequest,
  type SyncChunkResponse,
  type SyncCommitResponse,
  type SyncElderlyOkChunkRow,
  type SyncGenericChunkRow,
  type SyncSource,
  type SyncStageResponse,
  type SyncStatusResponse,
  type SyncTouchResponse,
} from '@shared/index';
import { buildUnitResolverForChunk } from '../services/unit-resolution';
import { queryBudgetYears } from './dashboard';

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * D1 enforces a strict 100-bound-parameter limit per prepared SQL statement:
 * - Generic tables (`ncds_records`, `carb_records`, `elderly_wait_records`):
 *   6 params/row + 1 status-guard param -> 16 rows/statement = 97 bound params (<= 100).
 * - `elderly_ok_records`:
 *   20 params/row + 1 status-guard param -> 4 rows/statement = 81 bound params (<= 100).
 */
export const GENERIC_INSERT_BATCH_ROWS = 16 as const;
export const ELDERLY_OK_INSERT_BATCH_ROWS = 4 as const;

const MODULE_TABLE_MAP: Readonly<Record<DatasetModuleKey, string>> = Object.freeze({
  NCDS: 'ncds_records',
  CARB: 'carb_records',
  ELDERLY_WAIT: 'elderly_wait_records',
  ELDERLY_OK: 'elderly_ok_records',
});

interface SyncMetaRow {
  budget_year: string;
  module_key: DatasetModuleKey;
  active_run_id: string | null;
  content_hash: string;
  row_count: number;
  updated_at: string;
  last_run: string;
  last_status: string;
}

interface SyncRunRow {
  run_id: string;
  budget_year: string;
  module_key: DatasetModuleKey;
  status: 'staged' | 'committed' | 'aborted';
  content_hash: string;
  expected_rows: number;
  received_rows: number;
  actor_email: string;
  source: SyncSource;
  colo: string;
}

export type SyncRepoErrorCode =
  | 'SYNC_RUN_NOT_FOUND'
  | 'SYNC_RUN_NOT_STAGED'
  | 'SYNC_RUN_ALREADY_COMMITTED'
  | 'MODULE_KEY_MISMATCH'
  | 'FORBIDDEN_PII_FIELD'
  | 'ROW_COUNT_MISMATCH'
  | 'ROWS_DROPPED';

export type SyncRepoResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: 400 | 404 | 409;
      code: SyncRepoErrorCode;
      message: string;
      rowsInUse?: number;
    };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getThaiIctParts(nowMs: number) {
  const bangkok = new Date(nowMs + ICT_OFFSET_MS);
  return {
    day: pad2(bangkok.getUTCDate()),
    month: pad2(bangkok.getUTCMonth() + 1),
    yearBe: String(bangkok.getUTCFullYear() + 543),
    hours: pad2(bangkok.getUTCHours()),
    minutes: pad2(bangkok.getUTCMinutes()),
    seconds: pad2(bangkok.getUTCSeconds()),
  };
}

/** Formats `DD/MM/YYYY_BE HH:mm` in ICT (`Asia/Bangkok`), matching legacy META & seed.sql. */
export function formatThaiDateTimeMinute(nowMs: number): string {
  const p = getThaiIctParts(nowMs);
  return `${p.day}/${p.month}/${p.yearBe} ${p.hours}:${p.minutes}`;
}

/** Formats `DD/MM/YYYY_BE HH:mm:ss` in ICT (`Asia/Bangkok`), matching legacy META & seed.sql. */
export function formatThaiDateTimeSecond(nowMs: number): string {
  const p = getThaiIctParts(nowMs);
  return `${p.day}/${p.month}/${p.yearBe} ${p.hours}:${p.minutes}:${p.seconds}`;
}

function getTableName(moduleKey: DatasetModuleKey): string {
  return MODULE_TABLE_MAP[moduleKey];
}

export async function querySyncStatus(
  db: D1Database,
  budgetYear: string,
  nowMs: number,
): Promise<SyncStatusResponse> {
  const [yearsInfo, metaRows] = await Promise.all([
    queryBudgetYears(db, nowMs),
    db
      .prepare(
        `SELECT budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_run, last_status
         FROM sync_meta
         WHERE budget_year = ?`,
      )
      .bind(budgetYear)
      .all<SyncMetaRow>(),
  ]);

  const byModule = new Map<DatasetModuleKey, SyncMetaRow>();
  for (const row of metaRows.results) {
    byModule.set(row.module_key, row);
  }

  const response: SyncStatusResponse = {
    budgetYear,
    currentBudgetYear: yearsInfo.currentBudgetYear,
    availableYears: yearsInfo.availableYears,
    syncedYears: yearsInfo.syncedYears,
  };

  for (const moduleKey of MODULE_KEYS) {
    const row = byModule.get(moduleKey);
    response[moduleKey] = row
      ? {
          updatedAt: row.updated_at,
          lastStatus: row.last_status,
          lastRun: row.last_run,
          rowCount: Number(row.row_count) || 0,
          contentHash: row.content_hash,
        }
      : {
          updatedAt: '-',
          lastStatus: 'unknown',
          lastRun: '-',
          rowCount: 0,
          contentHash: '',
        };
  }

  return response;
}

export interface TouchSyncMetaInput {
  budgetYear: string;
  moduleKey: DatasetModuleKey;
  contentHash: string;
  nowMs: number;
}

/**
 * Checks whether the active `sync_meta` already matches `contentHash`.
 * When unchanged, updates ONLY `sync_meta.last_run` & `sync_meta.last_status`
 * (strictly 1 D1 row write, 0 dataset row writes) to conserve D1 Free Tier quota.
 */
export async function touchSyncMeta(
  db: D1Database,
  input: TouchSyncMetaInput,
): Promise<SyncTouchResponse> {
  const meta = await db
    .prepare(
      `SELECT budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_run, last_status
       FROM sync_meta
       WHERE budget_year = ? AND module_key = ?`,
    )
    .bind(input.budgetYear, input.moduleKey)
    .first<SyncMetaRow>();

  if (!meta?.active_run_id || meta.content_hash !== input.contentHash) {
    return {
      matched: false,
      skipped: false,
      budgetYear: input.budgetYear,
      moduleKey: input.moduleKey,
      activeContentHash: meta?.content_hash ?? '',
      updatedAt: meta?.updated_at,
      lastRun: meta?.last_run,
      lastStatus: meta?.last_status,
    };
  }

  const lastRun = formatThaiDateTimeSecond(input.nowMs);
  const rowCount = Number(meta.row_count) || 0;
  const lastStatus = `✅ ข้อมูลไม่เปลี่ยนแปลง — ${rowCount} แถว`;

  await db
    .prepare(
      'UPDATE sync_meta SET last_run = ?, last_status = ? WHERE budget_year = ? AND module_key = ? AND content_hash = ?',
    )
    .bind(lastRun, lastStatus, input.budgetYear, input.moduleKey, input.contentHash)
    .run();

  return {
    matched: true,
    skipped: true,
    budgetYear: input.budgetYear,
    moduleKey: input.moduleKey,
    activeContentHash: meta.content_hash,
    updatedAt: meta.updated_at,
    lastRun,
    lastStatus,
  };
}

export interface StageSyncRunInput {
  budgetYear: string;
  moduleKey: DatasetModuleKey;
  contentHash: string;
  expectedRows: number;
  actorEmail: string;
  source: SyncSource;
  colo: string;
  nowMs: number;
  /** Skips the check for lost rows. */
  acceptFewerRows?: boolean;
  titleLines?: readonly string[];
  headers?: readonly string[];
}

/** With fewer rows than this in use, losing half of them can be ordinary work. */
const MIN_GUARDED_ROWS = 100;
const MIN_KEPT_SHARE = 0.5;

/**
 * The source sometimes sends a file with a small part of its usual rows (ADR-0024). Returns the
 * number of rows in use when the new file looks like one, after noting the refusal in `sync_meta`.
 */
async function refuseShrunkenFile(
  db: D1Database,
  { budgetYear, moduleKey, expectedRows, nowMs }: StageSyncRunInput,
): Promise<number | null> {
  const inUse = await db
    .prepare(
      `SELECT row_count FROM sync_meta
       WHERE budget_year = ? AND module_key = ? AND active_run_id IS NOT NULL`,
    )
    .bind(budgetYear, moduleKey)
    .first<{ row_count: number }>();
  const rowsInUse = Number(inUse?.row_count) || 0;
  if (rowsInUse < MIN_GUARDED_ROWS || expectedRows >= rowsInUse * MIN_KEPT_SHARE) return null;

  await db
    .prepare(
      `UPDATE sync_meta
       SET last_run = ?, last_status = ? || ' (ใช้ข้อมูลเก่า ณ ' || updated_at || ')'
       WHERE budget_year = ? AND module_key = ?`,
    )
    .bind(
      formatThaiDateTimeSecond(nowMs),
      `⚠️ ไม่บันทึกไฟล์ใหม่ เพราะมีเพียง ${formatRows(expectedRows)} แถว จากเดิม ${formatRows(rowsInUse)} แถว`,
      budgetYear,
      moduleKey,
    )
    .run();
  return rowsInUse;
}

const formatRows = (count: number) => count.toLocaleString('en-US');

export async function stageSyncRun(
  db: D1Database,
  input: StageSyncRunInput,
): Promise<SyncRepoResult<SyncStageResponse>> {
  const rowsInUse = input.acceptFewerRows ? null : await refuseShrunkenFile(db, input);
  if (rowsInUse !== null) {
    return {
      ok: false,
      status: 409,
      code: 'ROWS_DROPPED',
      message: `ไฟล์จากต้นทางมีเพียง ${formatRows(input.expectedRows)} แถว จากที่ใช้อยู่ ${formatRows(rowsInUse)} แถว จึงไม่บันทึก และใช้ข้อมูลเดิมต่อ`,
      rowsInUse,
    };
  }

  const runId = crypto.randomUUID();
  const startedAt = new Date(input.nowMs).toISOString();

  await db
    .prepare(
      `INSERT INTO sync_runs (
         run_id, budget_year, module_key, status, content_hash,
         expected_rows, received_rows, actor_email, source, colo, started_at,
         title_lines_json, headers_json
       ) VALUES (?, ?, ?, 'staged', ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      runId,
      input.budgetYear,
      input.moduleKey,
      input.contentHash,
      input.expectedRows,
      input.actorEmail,
      input.source,
      input.colo,
      startedAt,
      input.titleLines ? JSON.stringify(input.titleLines) : null,
      input.headers ? JSON.stringify(input.headers) : null,
    )
    .run();

  return {
    ok: true,
    data: {
      runId,
      budgetYear: input.budgetYear,
      moduleKey: input.moduleKey,
      status: 'staged',
    },
  };
}

function buildGenericInsertStatements(
  db: D1Database,
  tableName: string,
  budgetYear: string,
  runId: string,
  rows: readonly SyncGenericChunkRow[],
  resolveUnitCode: (row: SyncGenericChunkRow) => string,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < rows.length; i += GENERIC_INSERT_BATCH_ROWS) {
    const slice = rows.slice(i, i + GENERIC_INSERT_BATCH_ROWS);
    const placeholders = slice.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const params: (string | number)[] = [];

    for (const row of slice) {
      const sanitizedRecord = stripForbiddenPiiFields(row.record);
      params.push(
        budgetYear,
        runId,
        row.rowIndex,
        row.tambon.trim(),
        resolveUnitCode(row),
        JSON.stringify(sanitizedRecord),
      );
    }
    params.push(runId);

    statements.push(
      db
        .prepare(
          `WITH batch(budget_year, sync_run_id, row_index, tambon, unit_code, record_json) AS (VALUES ${placeholders})
           INSERT OR REPLACE INTO ${tableName} (budget_year, sync_run_id, row_index, tambon, unit_code, record_json)
           SELECT budget_year, sync_run_id, row_index, tambon, unit_code, record_json
           FROM batch
           WHERE EXISTS (SELECT 1 FROM sync_runs WHERE run_id = ? AND status = 'staged')`,
        )
        .bind(...params),
    );
  }

  return statements;
}

function buildElderlyOkInsertStatements(
  db: D1Database,
  budgetYear: string,
  runId: string,
  rows: readonly SyncElderlyOkChunkRow[],
  resolveUnitCode: (row: SyncElderlyOkChunkRow) => string,
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < rows.length; i += ELDERLY_OK_INSERT_BATCH_ROWS) {
    const slice = rows.slice(i, i + ELDERLY_OK_INSERT_BATCH_ROWS);
    const placeholders = slice
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .join(', ');
    const params: (string | number | null)[] = [];

    for (const row of slice) {
      params.push(
        budgetYear,
        runId,
        row.rowIndex,
        row.tambon.trim(),
        resolveUnitCode(row),
        row.prefix,
        row.full_name,
        row.birth_year_be,
        row.summary_result,
        row.screener,
        row.dim1,
        row.dim2,
        row.dim3,
        row.dim4,
        row.dim5,
        row.dim6,
        row.dim7,
        row.dim8,
        row.dim9,
        row.record ? JSON.stringify(stripForbiddenPiiFields(row.record)) : null,
      );
    }
    params.push(runId);

    statements.push(
      db
        .prepare(
          `WITH batch(
             budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name,
             birth_year_be, summary_result, screener,
             dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9, record_json
           ) AS (VALUES ${placeholders})
           INSERT OR REPLACE INTO elderly_ok_records (
             budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name,
             birth_year_be, summary_result, screener,
             dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9, record_json
           )
           SELECT
             budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name,
             birth_year_be, summary_result, screener,
             dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9, record_json
           FROM batch
           WHERE EXISTS (SELECT 1 FROM sync_runs WHERE run_id = ? AND status = 'staged')`,
        )
        .bind(...params),
    );
  }

  return statements;
}

/**
 * Ingests a chunk of staged rows using a single `db.batch()` call whose statements
 * stay strictly below D1's 100-bound-parameter limit and guard every write against
 * concurrent commit/abort via `status = 'staged'`. Idempotent on chunk retries.
 */
export async function ingestSyncChunk(
  db: D1Database,
  chunk: SyncChunkRequest,
): Promise<SyncRepoResult<SyncChunkResponse>> {
  const run = await db
    .prepare(
      `SELECT run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows, actor_email, source, colo
       FROM sync_runs
       WHERE run_id = ?`,
    )
    .bind(chunk.runId)
    .first<SyncRunRow>();

  if (!run) {
    return {
      ok: false,
      status: 404,
      code: 'SYNC_RUN_NOT_FOUND',
      message: 'Sync run not found',
    };
  }

  if (run.status !== 'staged') {
    return {
      ok: false,
      status: 409,
      code: 'SYNC_RUN_NOT_STAGED',
      message: `Sync run is not in staged state (status=${run.status})`,
    };
  }

  if (run.module_key !== chunk.moduleKey) {
    return {
      ok: false,
      status: 400,
      code: 'MODULE_KEY_MISMATCH',
      message: `Chunk moduleKey "${chunk.moduleKey}" does not match run moduleKey "${run.module_key}"`,
    };
  }

  // Defense-in-depth PDPA check in addition to Zod validation
  for (const row of chunk.rows) {
    if (row.record && hasForbiddenPiiKey(row.record)) {
      return {
        ok: false,
        status: 400,
        code: 'FORBIDDEN_PII_FIELD',
        message: 'Record must not contain forbidden PDPA field เลขบัตรประชาชน',
      };
    }
  }

  const previousReceived = Number(run.received_rows) || 0;
  if (chunk.rows.length === 0) {
    return {
      ok: true,
      data: {
        runId: run.run_id,
        inserted: 0,
        receivedRows: previousReceived,
      },
    };
  }

  const tableName = getTableName(run.module_key);
  const unitResolver = await buildUnitResolverForChunk(
    db,
    run.budget_year,
    run.module_key,
    chunk.moduleKey === 'ELDERLY_OK' ? chunk.rows : [],
  );
  const insertStatements =
    chunk.moduleKey === 'ELDERLY_OK'
      ? buildElderlyOkInsertStatements(
          db,
          run.budget_year,
          run.run_id,
          chunk.rows,
          unitResolver.resolveElderlyOk,
        )
      : buildGenericInsertStatements(
          db,
          tableName,
          run.budget_year,
          run.run_id,
          chunk.rows,
          unitResolver.resolveGeneric,
        );

  const countUpdateStmt = db
    .prepare(
      `UPDATE sync_runs
       SET received_rows = (SELECT COUNT(*) FROM ${tableName} WHERE sync_run_id = ?)
       WHERE run_id = ? AND status = 'staged'`,
    )
    .bind(run.run_id, run.run_id);

  const stateSelectStmt = db
    .prepare('SELECT status, received_rows FROM sync_runs WHERE run_id = ?')
    .bind(run.run_id);

  const batchResults = await db.batch([...insertStatements, countUpdateStmt, stateSelectStmt]);
  const selectResult = batchResults[batchResults.length - 1];
  const latestRow = (selectResult?.results?.[0] ?? undefined) as
    { status?: string; received_rows?: number } | undefined;

  if (!latestRow || latestRow.status !== 'staged') {
    return {
      ok: false,
      status: 409,
      code: 'SYNC_RUN_NOT_STAGED',
      message: `Sync run is not in staged state (status=${latestRow?.status ?? 'missing'})`,
    };
  }

  const receivedRows = Number(latestRow.received_rows) || previousReceived;

  return {
    ok: true,
    data: {
      runId: run.run_id,
      inserted: Math.max(0, receivedRows - previousReceived),
      receivedRows,
    },
  };
}

export interface CommitSyncRunResultData {
  response: SyncCommitResponse;
  source: SyncSource;
  colo: string;
}

/**
 * Verifies `received_rows === expected_rows` against the actual staged dataset table,
 * atomically flips `sync_meta.active_run_id` to `runId`, and prunes superseded
 * non-staged runs and their dataset rows in one race-safe `db.batch()`.
 */
export async function commitSyncRun(
  db: D1Database,
  runId: string,
  nowMs: number,
): Promise<SyncRepoResult<CommitSyncRunResultData>> {
  const run = await db
    .prepare(
      `SELECT run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows, actor_email, source, colo
       FROM sync_runs
       WHERE run_id = ?`,
    )
    .bind(runId)
    .first<SyncRunRow>();

  if (!run) {
    return {
      ok: false,
      status: 404,
      code: 'SYNC_RUN_NOT_FOUND',
      message: 'Sync run not found',
    };
  }

  if (run.status !== 'staged') {
    return {
      ok: false,
      status: 409,
      code: 'SYNC_RUN_NOT_STAGED',
      message: `Sync run is not in staged state (status=${run.status})`,
    };
  }

  const tableName = getTableName(run.module_key);
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM ${tableName} WHERE sync_run_id = ?`)
    .bind(run.run_id)
    .first<{ cnt: number }>();

  const actualCount = Number(countRow?.cnt) || 0;
  const expectedRows = Number(run.expected_rows) || 0;
  const recordedReceived = Number(run.received_rows) || 0;

  if (actualCount !== expectedRows || recordedReceived !== expectedRows) {
    return {
      ok: false,
      status: 409,
      code: 'ROW_COUNT_MISMATCH',
      message: `Staged row count (${actualCount}) does not match expected_rows (${expectedRows})`,
    };
  }

  const updatedAt = formatThaiDateTimeMinute(nowMs);
  const lastRun = formatThaiDateTimeSecond(nowMs);
  const lastStatus = `✅ สำเร็จ — ${actualCount} แถว`;
  const finishedAt = new Date(nowMs).toISOString();

  // Every statement in this atomic batch is guarded against concurrent abort/commit:
  // 1. Upsert sync_meta ONLY while run is still 'staged' and actual row count matches expected_rows.
  // 2. Transition sync_runs -> 'committed' ONLY when sync_meta.active_run_id now points to run_id.
  // 3-4. Prune old superseded dataset rows & sync_runs ONLY when sync_meta.active_run_id === run_id.
  const batchResults = await db.batch([
    db
      .prepare(
        `INSERT INTO sync_meta (
           budget_year, module_key, active_run_id, content_hash,
           row_count, updated_at, last_run, last_status
         )
         SELECT
           budget_year, module_key, run_id, content_hash,
           ?, ?, ?, ?
         FROM sync_runs
         WHERE run_id = ?
           AND status = 'staged'
           AND (SELECT COUNT(*) FROM ${tableName} WHERE sync_run_id = ?) = expected_rows
         ON CONFLICT(budget_year, module_key) DO UPDATE SET
           active_run_id = excluded.active_run_id,
           content_hash = excluded.content_hash,
           row_count = excluded.row_count,
           updated_at = excluded.updated_at,
           last_run = excluded.last_run,
           last_status = excluded.last_status`,
      )
      .bind(actualCount, updatedAt, lastRun, lastStatus, run.run_id, run.run_id),
    db
      .prepare(
        `UPDATE sync_runs
         SET status = 'committed', received_rows = ?, finished_at = ?
         WHERE run_id = ?
           AND status = 'staged'
           AND EXISTS (
             SELECT 1 FROM sync_meta
             WHERE budget_year = ? AND module_key = ? AND active_run_id = ?
           )`,
      )
      .bind(actualCount, finishedAt, run.run_id, run.budget_year, run.module_key, run.run_id),
    db
      .prepare(
        `DELETE FROM ${tableName}
         WHERE budget_year = ?
           AND EXISTS (
             SELECT 1 FROM sync_meta
             WHERE budget_year = ? AND module_key = ? AND active_run_id = ?
           )
           AND sync_run_id IN (
             SELECT run_id FROM sync_runs
             WHERE budget_year = ? AND module_key = ? AND run_id != ? AND status != 'staged'
           )`,
      )
      .bind(
        run.budget_year,
        run.budget_year,
        run.module_key,
        run.run_id,
        run.budget_year,
        run.module_key,
        run.run_id,
      ),
    db
      .prepare(
        `DELETE FROM sync_runs
         WHERE budget_year = ? AND module_key = ? AND run_id != ? AND status != 'staged'
           AND EXISTS (
             SELECT 1 FROM sync_meta
             WHERE budget_year = ? AND module_key = ? AND active_run_id = ?
           )`,
      )
      .bind(
        run.budget_year,
        run.module_key,
        run.run_id,
        run.budget_year,
        run.module_key,
        run.run_id,
      ),
  ]);

  const committedChanges = Number(batchResults[1]?.meta?.changes ?? 0);
  if (committedChanges === 0) {
    return {
      ok: false,
      status: 409,
      code: 'SYNC_RUN_NOT_STAGED',
      message:
        'Sync run could not be committed because it is no longer staged or row count changed',
    };
  }

  return {
    ok: true,
    data: {
      response: {
        runId: run.run_id,
        budgetYear: run.budget_year,
        moduleKey: run.module_key,
        rowCount: actualCount,
        contentHash: run.content_hash,
        updatedAt,
        lastRun,
        lastStatus,
      },
      source: run.source,
      colo: run.colo,
    },
  };
}

/**
 * Aborts a staged sync run: deletes its staged rows (guarded by `status = 'staged'`),
 * marks the run `'aborted'`, and atomically records fallback status in `sync_meta`
 * while preserving any existing active live data untouched.
 */
export async function abortSyncRun(
  db: D1Database,
  runId: string,
  reason: string | undefined,
  nowMs: number,
): Promise<SyncRepoResult<SyncAbortResponse>> {
  const run = await db
    .prepare(
      `SELECT run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows, actor_email, source, colo
       FROM sync_runs
       WHERE run_id = ?`,
    )
    .bind(runId)
    .first<SyncRunRow>();

  if (!run) {
    return {
      ok: false,
      status: 404,
      code: 'SYNC_RUN_NOT_FOUND',
      message: 'Sync run not found',
    };
  }

  if (run.status === 'committed') {
    return {
      ok: false,
      status: 409,
      code: 'SYNC_RUN_ALREADY_COMMITTED',
      message: 'Cannot abort an already committed sync run',
    };
  }

  if (run.status === 'aborted') {
    return {
      ok: true,
      data: {
        runId: run.run_id,
        status: 'aborted',
      },
    };
  }

  const tableName = getTableName(run.module_key);
  const safeReason = maskPII(reason ?? '').slice(0, 500);
  const finishedAt = new Date(nowMs).toISOString();
  const lastRun = formatThaiDateTimeSecond(nowMs);

  const batchResults = await db.batch([
    db
      .prepare(
        `DELETE FROM ${tableName}
         WHERE sync_run_id = ?
           AND EXISTS (SELECT 1 FROM sync_runs WHERE run_id = ? AND status = 'staged')`,
      )
      .bind(run.run_id, run.run_id),
    db
      .prepare(
        `UPDATE sync_runs
         SET status = 'aborted', received_rows = 0, error_message = ?, finished_at = ?
         WHERE run_id = ? AND status = 'staged'`,
      )
      .bind(safeReason, finishedAt, run.run_id),
    db
      .prepare(
        `INSERT INTO sync_meta (
           budget_year, module_key, active_run_id, content_hash,
           row_count, updated_at, last_run, last_status
         )
         SELECT ?, ?, NULL, '', 0, '-', ?, '❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรอง'
         WHERE EXISTS (SELECT 1 FROM sync_runs WHERE run_id = ? AND status = 'aborted')
         ON CONFLICT(budget_year, module_key) DO UPDATE SET
           last_run = excluded.last_run,
           last_status = CASE
             WHEN sync_meta.active_run_id IS NOT NULL
               THEN '⚠️ ดึงไม่สำเร็จ (ใช้ข้อมูลเก่า ณ ' || sync_meta.updated_at || ')'
             ELSE '❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรอง'
           END`,
      )
      .bind(run.budget_year, run.module_key, lastRun, run.run_id),
  ]);

  const abortedChanges = Number(batchResults[1]?.meta?.changes ?? 0);
  if (abortedChanges === 0) {
    const current = await db
      .prepare('SELECT status FROM sync_runs WHERE run_id = ?')
      .bind(run.run_id)
      .first<{ status: string }>();
    if (current?.status === 'committed') {
      return {
        ok: false,
        status: 409,
        code: 'SYNC_RUN_ALREADY_COMMITTED',
        message: 'Cannot abort an already committed sync run',
      };
    }
  }

  return {
    ok: true,
    data: {
      runId: run.run_id,
      status: 'aborted',
    },
  };
}
