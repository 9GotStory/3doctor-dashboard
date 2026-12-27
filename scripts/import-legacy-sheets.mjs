#!/usr/bin/env node
/**
 * 3Doctor Dashboard v6.0.0 — Local-Only Legacy Google Sheets Importer (ADR-0007)
 *
 * Reads admin-exported `.xlsx` / `.csv` files (`USERS`, `UNITS`, and historical
 * dataset baselines such as `2569` `NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`,
 * `ELDERLY_OK`) on a local workstation and loads them into Cloudflare D1 via:
 *   - `--mode sql` (default): parameterized/escaped SQL batches (`--out`, `--stdout`,
 *     `--execute-local`, or `--execute-remote --confirm-remote` via Wrangler D1)
 *   - `--mode api`: authenticated chunked ingest (`/api/sync/touch` -> `stage` ->
 *     `chunk` -> `commit` with `source: "import"` and `SYNC_RUNNER_TOKEN`)
 *
 * Security & PDPA Invariants:
 *   - NEVER commit exported spreadsheets or generated SQL files containing PII to Git.
 *   - Drops the column `เลขบัตรประชาชน` of a Google Sheets export. A full national ID in any other
 *     cell, and in a file of the 3-doctor system, is cut to its first 8 digits (ADR-0027).
 *   - Temporary SQL files used by `--execute-local` / `--execute-remote` are written with
 *     `0600` permissions in `os.tmpdir()` and deleted immediately in `finally`.
 *
 * Usage examples:
 *   # Import full Google Sheets .xlsx export (USERS + UNITS + 2569 baseline) to local D1
 *   node scripts/import-legacy-sheets.mjs --workbook /tmp/legacy-export.xlsx --year 2569 --execute-local
 *
 *   # Generate SQL file from individual CSV/XLSX exports
 *   node scripts/import-legacy-sheets.mjs --users /tmp/USERS.csv --units /tmp/UNITS.csv \
 *     --ncds /tmp/NCDS_DATA.csv --elderly-wait /tmp/ELDERLY_WAIT.csv --year 2569 --out /tmp/import.sql
 *
 *   # Ingest 2569 datasets into a running Worker via authenticated chunked sync API
 *   WORKER_URL=https://<worker> SYNC_RUNNER_TOKEN=<token> \
 *     node scripts/import-legacy-sheets.mjs --mode api --workbook /tmp/legacy-export.xlsx --year 2569
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as XLSX from 'xlsx';
import { loadSharedModules } from './lib/shared-loader.mjs';

const DEFAULT_LOCAL_DB = '3doctor-dashboard-db-local';
const DEFAULT_CHUNK_SIZE = 250;
const MAX_CHUNK_SIZE = 500;
const SQL_GENERIC_BATCH_ROWS = 16;
const SQL_ELDERLY_OK_BATCH_ROWS = 5;
const REQUEST_TIMEOUT_MS = 60_000;
const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;
const DB_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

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
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const KNOWN_SHEET_HEADER_MARKERS = new Set([
  'ตำบล',
  'คำนำหน้า',
  'ชื่อ-นามสกุล',
  'สรุปผล',
  'ลำดับ',
  'ผู้คัดกรอง',
  'อสม.รับผิดชอบ',
]);

const BASE_SHEET_NAMES = Object.freeze({
  NCDS: 'NCDS_DATA',
  CARB: 'CARB_DATA',
  ELDERLY_WAIT: 'ELDERLY_WAIT',
  ELDERLY_OK: 'ELDERLY_OK',
});

const MODULE_TABLE_MAP = Object.freeze({
  NCDS: 'ncds_records',
  CARB: 'carb_records',
  ELDERLY_WAIT: 'elderly_wait_records',
  ELDERLY_OK: 'elderly_ok_records',
});

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatThaiTimestamp(nowMs) {
  const bangkok = new Date(nowMs + ICT_OFFSET_MS);
  const d = pad2(bangkok.getUTCDate());
  const m = pad2(bangkok.getUTCMonth() + 1);
  const y = String(bangkok.getUTCFullYear() + 543);
  const hh = pad2(bangkok.getUTCHours());
  const mm = pad2(bangkok.getUTCMinutes());
  const ss = pad2(bangkok.getUTCSeconds());
  return {
    updatedAt: `${d}/${m}/${y} ${hh}:${mm}`,
    lastRun: `${d}/${m}/${y} ${hh}:${mm}:${ss}`,
  };
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '0';
    return String(value);
  }
  const str = String(value).replace(/\0/g, '');
  return `'${str.replace(/'/g, "''")}'`;
}

function parseBoolFlag(value, defaultVal = 1) {
  if (value === null || value === undefined || value === '') return defaultVal;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value === 0 ? 0 : 1;
  const s = String(value).trim().toLowerCase();
  if (!s) return defaultVal;
  if (['0', 'false', 'no', 'n', 'inactive', 'off'].includes(s)) return 0;
  if (['1', 'true', 'yes', 'y', 'active', 'on'].includes(s)) return 1;
  return defaultVal;
}

function asTrimmedString(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function normalizeCellValue(cell) {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString();
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? cell : '';
  }
  if (typeof cell === 'boolean' || typeof cell === 'string') {
    return cell;
  }
  return String(cell);
}

function isEmptyRow(row) {
  if (!Array.isArray(row) || row.length === 0) return true;
  return row.every((cell) => cell === null || cell === undefined || String(cell).trim() === '');
}

function readWorkbook(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Input file not found: ${filePath}`);
  }
  if (/\.(?:csv|tsv)$/i.test(filePath)) {
    const rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return XLSX.read(rawText, { type: 'string', cellDates: true });
  }
  const buffer = fs.readFileSync(filePath);
  return XLSX.read(buffer, { type: 'buffer', cellDates: true });
}

function sheetToMatrix(sheet) {
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
    raw: true,
    UTC: true, // As in the shared parser: keeps the day of a date cell in any time zone
  });
}

function findSheetByCandidateNames(workbook, candidates) {
  const lowerMap = new Map(workbook.SheetNames.map((name) => [name.trim().toLowerCase(), name]));
  for (const cand of candidates) {
    const found = lowerMap.get(cand.trim().toLowerCase());
    if (found) return workbook.Sheets[found];
  }
  return null;
}

function parseUsersMatrix(matrix, shared) {
  const { normalizeEmail, ROLES } = shared;
  const validRoles = new Set(Object.values(ROLES));

  const nonEmpty = matrix.filter((row) => !isEmptyRow(row));
  if (nonEmpty.length === 0) return [];

  const headerRow = nonEmpty[0].map((c) => asTrimmedString(c).toLowerCase());
  const idx = (names) => {
    for (const n of names) {
      const i = headerRow.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const emailIdx = idx(['email', 'e-mail', 'user_email']);
  const roleIdx = idx(['role']);
  const tambonIdx = idx(['tambon', 'ตำบล']);
  const activeIdx = idx(['active', 'enabled']);
  const unitCodeIdx = idx(['unit_code', 'unitcode', 'hospcode']);
  const addedAtIdx = idx(['added_at', 'created_at']);
  const notesIdx = idx(['notes', 'note', 'หมายเหตุ']);

  if (emailIdx === -1 || roleIdx === -1) {
    throw new Error('USERS sheet must contain "email" and "role" header columns');
  }

  const users = [];
  for (let r = 1; r < nonEmpty.length; r++) {
    const row = nonEmpty[r];
    const email = normalizeEmail(row[emailIdx]);
    if (!email) continue;

    const role = asTrimmedString(row[roleIdx]).toUpperCase();
    if (!validRoles.has(role)) {
      throw new Error(
        `Invalid role "${role}" in USERS row ${r + 1} (expected SUPER_ADMIN, ADMIN, UNIT_ADMIN, or STAFF)`,
      );
    }

    users.push({
      email,
      tambon: tambonIdx === -1 ? '' : asTrimmedString(row[tambonIdx]),
      role,
      active: activeIdx === -1 ? 1 : parseBoolFlag(row[activeIdx], 1),
      unit_code: unitCodeIdx === -1 ? '' : asTrimmedString(row[unitCodeIdx]),
      added_at:
        addedAtIdx === -1
          ? ''
          : row[addedAtIdx] instanceof Date
            ? row[addedAtIdx].toISOString()
            : asTrimmedString(row[addedAtIdx]),
      notes: notesIdx === -1 ? '' : asTrimmedString(row[notesIdx]),
    });
  }

  return users;
}

function parseUnitsMatrix(matrix) {
  const nonEmpty = matrix.filter((row) => !isEmptyRow(row));
  if (nonEmpty.length === 0) return [];

  const headerRow = nonEmpty[0].map((c) => asTrimmedString(c).toLowerCase());
  const idx = (names) => {
    for (const n of names) {
      const i = headerRow.indexOf(n);
      if (i !== -1) return i;
    }
    return -1;
  };

  const codeIdx = idx(['code', 'unit_code', 'hospcode']);
  const nameIdx = idx(['name', 'unit_name', 'ชื่อหน่วยบริการ']);
  const tambonIdx = idx(['tambon', 'ตำบล']);
  const activeIdx = idx(['active', 'enabled']);

  if (codeIdx === -1 || nameIdx === -1) {
    throw new Error('UNITS sheet must contain "code" and "name" header columns');
  }

  const units = [];
  for (let r = 1; r < nonEmpty.length; r++) {
    const row = nonEmpty[r];
    const code = asTrimmedString(row[codeIdx]);
    const name = asTrimmedString(row[nameIdx]);
    if (!code || !name) continue;

    units.push({
      code,
      name,
      tambon: tambonIdx === -1 ? '' : asTrimmedString(row[tambonIdx]),
      active: activeIdx === -1 ? 1 : parseBoolFlag(row[activeIdx], 1),
    });
  }

  return units;
}

function looksLikeGoogleSheetsExport(matrix) {
  const firstRow = matrix[0];
  if (!Array.isArray(firstRow) || firstRow.length === 0) return false;
  return firstRow.some((cell) => KNOWN_SHEET_HEADER_MARKERS.has(asTrimmedString(cell)));
}

async function parseDatasetMatrix(matrix, moduleKey, format, shared) {
  const { parseWorksheetMatrix, computeContentHash, cutSheet, formatBirthYear } = shared;

  const isSheets =
    format === 'sheets' || (format === 'auto' && looksLikeGoogleSheetsExport(matrix));
  if (!isSheets) {
    return parseWorksheetMatrix(matrix, moduleKey);
  }

  const isUnsafe = (h) => !h || h === 'เลขบัตรประชาชน' || PROTOTYPE_POLLUTION_KEYS.has(h);
  const isDropped = (matrix[0] ?? []).map((h) => isUnsafe(asTrimmedString(h)));
  const { values, cutIdCount } = cutSheet(
    matrix.filter(Array.isArray).map((row) => row.map((cell, i) => (isDropped[i] ? '' : cell))),
  );
  const rawHeaders = (values[0] ?? []).map(asTrimmedString);
  const dataRows = values.slice(1).filter((row) => !isEmptyRow(row));

  const headers = rawHeaders.filter((h) => !isUnsafe(h));

  if (moduleKey === 'ELDERLY_OK') {
    const colIdx = new Map();
    const dimIdx = new Map();
    rawHeaders.forEach((h, i) => {
      if (isUnsafe(h)) return;
      if (!colIdx.has(h)) colIdx.set(h, i);
      const dimMatch = h.match(/^(?:ผลการคัดกรอง_)?ด้านที่\s*([1-9])$/);
      if (dimMatch?.[1]) {
        const dimNum = Number.parseInt(dimMatch[1], 10);
        if (!dimIdx.has(dimNum)) dimIdx.set(dimNum, i);
      }
    });

    const getCell = (row, name) => {
      const i = colIdx.get(name);
      return i === undefined ? '' : row[i];
    };
    const getDim = (row, dimNum) => {
      const i = dimIdx.get(dimNum);
      return i === undefined ? '' : asTrimmedString(row[i]);
    };

    const rows = dataRows.map((row, rowIndex) => ({
      rowIndex,
      tambon: asTrimmedString(getCell(row, 'ตำบล')),
      prefix: asTrimmedString(getCell(row, 'คำนำหน้า')),
      full_name: asTrimmedString(getCell(row, 'ชื่อ-นามสกุล')),
      birth_year_be: formatBirthYear(getCell(row, 'วัน/เดือน/ปี(เกิด)')),
      summary_result: asTrimmedString(getCell(row, 'สรุปผล')),
      screener: asTrimmedString(getCell(row, 'ผู้คัดกรอง')),
      dim1: getDim(row, 1),
      dim2: getDim(row, 2),
      dim3: getDim(row, 3),
      dim4: getDim(row, 4),
      dim5: getDim(row, 5),
      dim6: getDim(row, 6),
      dim7: getDim(row, 7),
      dim8: getDim(row, 8),
      dim9: getDim(row, 9),
    }));

    const contentHash = await computeContentHash({ moduleKey: 'ELDERLY_OK', headers, rows });
    return {
      moduleKey: 'ELDERLY_OK',
      headers,
      cutIdCount,
      rowCount: rows.length,
      rows,
      contentHash,
    };
  }

  const keptColumns = [];
  let tambonIdx = -1;
  rawHeaders.forEach((h, index) => {
    if (isUnsafe(h)) return;
    keptColumns.push({ header: h, index });
    if (h === 'ตำบล' && tambonIdx === -1) tambonIdx = index;
  });

  const rows = dataRows.map((row, rowIndex) => {
    const record = {};
    for (const col of keptColumns) {
      record[col.header] = normalizeCellValue(row[col.index]);
    }
    const tambon = tambonIdx === -1 ? '' : asTrimmedString(row[tambonIdx]);
    return { rowIndex, tambon, record };
  });

  const contentHash = await computeContentHash({ moduleKey, headers, rows });
  return { moduleKey, headers, cutIdCount, rowCount: rows.length, rows, contentHash };
}

function generateImportSql({ users, units, datasets, budgetYear, nowMs }) {
  const lines = [
    '-- 3Doctor Dashboard v6.0.0 — Local Legacy Google Sheets Import SQL',
    '-- WARNING: Contains operational data; NEVER commit this file to Git.',
    '',
  ];

  if (users.length > 0) {
    lines.push('-- USERS');
    for (const u of users) {
      const addedAtExpr = u.added_at
        ? sqlLiteral(u.added_at)
        : "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";
      lines.push(
        `INSERT INTO users (email, tambon, role, active, unit_code, added_at, notes) VALUES (${sqlLiteral(u.email)}, ${sqlLiteral(u.tambon)}, ${sqlLiteral(u.role)}, ${u.active}, ${sqlLiteral(u.unit_code)}, ${addedAtExpr}, ${sqlLiteral(u.notes)}) ON CONFLICT(email) DO UPDATE SET tambon = excluded.tambon, role = excluded.role, active = excluded.active, unit_code = excluded.unit_code, notes = excluded.notes, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now');`,
      );
    }
    lines.push('');
  }

  if (units.length > 0) {
    lines.push('-- UNITS');
    for (const unit of units) {
      lines.push(
        `INSERT INTO units (code, name, tambon, active) VALUES (${sqlLiteral(unit.code)}, ${sqlLiteral(unit.name)}, ${sqlLiteral(unit.tambon)}, ${unit.active}) ON CONFLICT(code) DO UPDATE SET name = excluded.name, tambon = excluded.tambon, active = excluded.active, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now');`,
      );
    }
    lines.push('');
  }

  const { updatedAt, lastRun } = formatThaiTimestamp(nowMs);
  const finishedAtIso = new Date(nowMs).toISOString();

  for (const ds of datasets) {
    const runId = `import-${budgetYear}-${ds.moduleKey.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}`;
    const tableName = MODULE_TABLE_MAP[ds.moduleKey];
    const lastStatus = `✅ นำเข้าจาก Sheets — ${ds.rowCount} แถว`;

    lines.push(`-- Dataset ${ds.moduleKey} (budgetYear=${budgetYear}, rows=${ds.rowCount})`);
    lines.push(
      `INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows, actor_email, source, colo, started_at, finished_at, title_lines_json, headers_json, cut_id_count) VALUES (${sqlLiteral(runId)}, ${sqlLiteral(budgetYear)}, ${sqlLiteral(ds.moduleKey)}, 'committed', ${sqlLiteral(ds.contentHash)}, ${ds.rowCount}, ${ds.rowCount}, 'legacy-import@offline.invalid', 'import', 'local', ${sqlLiteral(finishedAtIso)}, ${sqlLiteral(finishedAtIso)}, ${sqlLiteral(ds.titleLines && JSON.stringify(ds.titleLines))}, ${sqlLiteral(JSON.stringify(ds.headers))}, ${ds.cutIdCount ?? 0});`,
    );

    if (ds.moduleKey === 'ELDERLY_OK') {
      for (let i = 0; i < ds.rows.length; i += SQL_ELDERLY_OK_BATCH_ROWS) {
        const slice = ds.rows.slice(i, i + SQL_ELDERLY_OK_BATCH_ROWS);
        const values = slice
          .map(
            (r) =>
              `(${sqlLiteral(budgetYear)}, ${sqlLiteral(runId)}, ${r.rowIndex}, ${sqlLiteral(r.tambon)}, ${sqlLiteral(r.prefix)}, ${sqlLiteral(r.full_name)}, ${sqlLiteral(r.birth_year_be)}, ${sqlLiteral(r.summary_result)}, ${sqlLiteral(r.screener)}, ${sqlLiteral(r.dim1)}, ${sqlLiteral(r.dim2)}, ${sqlLiteral(r.dim3)}, ${sqlLiteral(r.dim4)}, ${sqlLiteral(r.dim5)}, ${sqlLiteral(r.dim6)}, ${sqlLiteral(r.dim7)}, ${sqlLiteral(r.dim8)}, ${sqlLiteral(r.dim9)}, ${sqlLiteral(r.record && JSON.stringify(r.record))})`,
          )
          .join(', ');
        lines.push(
          `INSERT OR REPLACE INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9, record_json) VALUES ${values};`,
        );
      }
    } else {
      for (let i = 0; i < ds.rows.length; i += SQL_GENERIC_BATCH_ROWS) {
        const slice = ds.rows.slice(i, i + SQL_GENERIC_BATCH_ROWS);
        const values = slice
          .map(
            (r) =>
              `(${sqlLiteral(budgetYear)}, ${sqlLiteral(runId)}, ${r.rowIndex}, ${sqlLiteral(r.tambon)}, ${sqlLiteral(JSON.stringify(r.record))})`,
          )
          .join(', ');
        lines.push(
          `INSERT OR REPLACE INTO ${tableName} (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ${values};`,
        );
      }
    }

    lines.push(
      `INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_run, last_status) VALUES (${sqlLiteral(budgetYear)}, ${sqlLiteral(ds.moduleKey)}, ${sqlLiteral(runId)}, ${sqlLiteral(ds.contentHash)}, ${ds.rowCount}, ${sqlLiteral(updatedAt)}, ${sqlLiteral(lastRun)}, ${sqlLiteral(lastStatus)}) ON CONFLICT(budget_year, module_key) DO UPDATE SET active_run_id = excluded.active_run_id, content_hash = excluded.content_hash, row_count = excluded.row_count, updated_at = excluded.updated_at, last_run = excluded.last_run, last_status = excluded.last_status;`,
    );
    lines.push(
      `DELETE FROM ${tableName} WHERE budget_year = ${sqlLiteral(budgetYear)} AND sync_run_id IN (SELECT run_id FROM sync_runs WHERE budget_year = ${sqlLiteral(budgetYear)} AND module_key = ${sqlLiteral(ds.moduleKey)} AND run_id != ${sqlLiteral(runId)} AND status != 'staged');`,
    );
    lines.push(
      `DELETE FROM sync_runs WHERE budget_year = ${sqlLiteral(budgetYear)} AND module_key = ${sqlLiteral(ds.moduleKey)} AND run_id != ${sqlLiteral(runId)} AND status != 'staged';`,
    );
    lines.push('');
  }

  return lines.join('\n');
}

async function postApiJson(fetchFn, url, token, payload, maskPII) {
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
    const raw = await res.text().catch(() => '');
    throw new Error(
      `HTTP ${res.status} from ${new URL(url).pathname}: ${scrubFatalMessage(maskPII(raw), token).slice(0, 200)}`,
    );
  }
  return res.json();
}

async function ingestDatasetsViaApi({
  datasets,
  budgetYear,
  workerUrl,
  token,
  chunkSize,
  shared,
  fetchFn = fetch,
}) {
  const { maskPII } = shared;
  const results = [];

  for (const ds of datasets) {
    const touch = await postApiJson(
      fetchFn,
      `${workerUrl}/api/sync/touch`,
      token,
      {
        moduleKey: ds.moduleKey,
        budgetYear,
        contentHash: ds.contentHash,
        source: 'import',
        colo: 'local',
      },
      maskPII,
    );

    if (touch?.skipped === true) {
      results.push({ moduleKey: ds.moduleKey, status: 'skipped', rowCount: ds.rowCount });
      continue;
    }

    const staged = await postApiJson(
      fetchFn,
      `${workerUrl}/api/sync/stage`,
      token,
      {
        moduleKey: ds.moduleKey,
        budgetYear,
        contentHash: ds.contentHash,
        expectedRows: ds.rowCount,
        titleLines: ds.titleLines,
        headers: ds.headers,
        cutIdCount: ds.cutIdCount,
        source: 'import',
        colo: 'local',
      },
      maskPII,
    );

    const runId = staged.runId;
    try {
      for (let offset = 0; offset < ds.rows.length; offset += chunkSize) {
        const slice = ds.rows.slice(offset, offset + chunkSize);
        await postApiJson(
          fetchFn,
          `${workerUrl}/api/sync/chunk`,
          token,
          { runId, moduleKey: ds.moduleKey, rows: slice },
          maskPII,
        );
      }

      const committed = await postApiJson(
        fetchFn,
        `${workerUrl}/api/sync/commit`,
        token,
        { runId },
        maskPII,
      );
      results.push({ moduleKey: ds.moduleKey, status: 'committed', rowCount: committed.rowCount });
    } catch (err) {
      const reason = maskPII(err instanceof Error ? err.message : String(err)).slice(0, 500);
      await postApiJson(
        fetchFn,
        `${workerUrl}/api/sync/abort`,
        token,
        { runId, reason },
        maskPII,
      ).catch(() => {});
      throw err;
    }
  }

  return results;
}

export function parseImportArgs(argv, env = process.env) {
  const opts = {
    mode: 'sql',
    format: 'auto',
    yearArg: '2569',
    workbookPath: '',
    usersPath: '',
    unitsPath: '',
    datasetPaths: {},
    outPath: '',
    stdout: false,
    executeLocal: false,
    executeRemote: false,
    confirmRemote: false,
    dbName: DEFAULT_LOCAL_DB,
    dbExplicit: false,
    wranglerEnv: '',
    workerUrl: (env.WORKER_URL ?? '').trim(),
    token: (env.SYNC_RUNNER_TOKEN ?? '').trim(),
    chunkSize: DEFAULT_CHUNK_SIZE,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };

    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--mode':
        opts.mode = next().trim().toLowerCase();
        break;
      case '--format':
        opts.format = next().trim().toLowerCase();
        break;
      case '--year':
      case '--budget-year':
        opts.yearArg = next().trim();
        break;
      case '--workbook':
        opts.workbookPath = next().trim();
        break;
      case '--users':
        opts.usersPath = next().trim();
        break;
      case '--units':
        opts.unitsPath = next().trim();
        break;
      case '--ncds':
        opts.datasetPaths.NCDS = next().trim();
        break;
      case '--carb':
        opts.datasetPaths.CARB = next().trim();
        break;
      case '--elderly-wait':
        opts.datasetPaths.ELDERLY_WAIT = next().trim();
        break;
      case '--elderly-ok':
        opts.datasetPaths.ELDERLY_OK = next().trim();
        break;
      case '--out':
        opts.outPath = next().trim();
        break;
      case '--stdout':
        opts.stdout = true;
        break;
      case '--execute-local':
        opts.executeLocal = true;
        break;
      case '--execute-remote':
        opts.executeRemote = true;
        break;
      case '--confirm-remote':
        opts.confirmRemote = true;
        break;
      case '--db':
        opts.dbName = next().trim();
        opts.dbExplicit = true;
        break;
      case '--env':
        opts.wranglerEnv = next().trim().toLowerCase();
        break;
      case '--url':
        opts.workerUrl = next().trim();
        break;
      case '--chunk-size': {
        const raw = next().trim();
        if (!/^\d+$/.test(raw)) throw new Error('--chunk-size must be a positive integer');
        const n = Number.parseInt(raw, 10);
        if (n < 1 || n > MAX_CHUNK_SIZE) {
          throw new Error(`--chunk-size must be between 1 and ${MAX_CHUNK_SIZE}`);
        }
        opts.chunkSize = n;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  opts.workerUrl = opts.workerUrl.replace(/\/+$/, '');
  return opts;
}

export async function runLegacyImport(argv, { env = process.env, fetchFn = fetch } = {}) {
  const shared = await loadSharedModules();
  const { normalizeBudgetYear, LEGACY_BUDGET_YEAR, MODULE_KEYS, maskPII } = shared;

  const opts = parseImportArgs(argv, env);
  if (opts.help) {
    console.log(
      [
        'Usage: node scripts/import-legacy-sheets.mjs [options]',
        '',
        'Inputs (at least one required):',
        '  --workbook <file.xlsx>   Multi-sheet Google Sheets export (USERS, UNITS, NCDS_DATA, ...)',
        '  --users <file.xlsx|csv>  USERS sheet export',
        '  --units <file.xlsx|csv>  UNITS sheet export',
        '  --ncds <file.xlsx|csv>   NCDS_DATA export',
        '  --carb <file.xlsx|csv>   CARB_DATA export',
        '  --elderly-wait <file>    ELDERLY_WAIT export (a full เลขบัตรประชาชน is never stored)',
        '  --elderly-ok <file>      ELDERLY_OK export',
        '',
        'Options:',
        '  --year <YYYY_BE>         Fiscal year (default: 2569)',
        '  --format auto|sheets|moph  Header row detection mode (default: auto)',
        '  --mode sql|api           SQL/Wrangler batch mode or Worker sync API mode (default: sql)',
        '  --out <file.sql>         Write generated SQL to a local file (outside Git!)',
        '  --stdout                 Print generated SQL to stdout',
        '  --execute-local          Apply SQL to local D1 via wrangler (temp file auto-deleted)',
        '  --execute-remote --confirm-remote  Apply SQL to remote D1 via wrangler (requires --db and optional --env)',
        '  --db <name>              Wrangler D1 database name (default: 3doctor-dashboard-db-local)',
        '  --env <staging|production>  Wrangler environment for remote D1 execution',
        '  --url <origin>           Worker origin for --mode api (or WORKER_URL env)',
        '  --chunk-size <N>         Rows per /api/sync/chunk in --mode api (default: 250)',
      ].join('\n'),
    );
    return { ok: true };
  }

  if (opts.mode !== 'sql' && opts.mode !== 'api') {
    throw new Error(`Invalid --mode "${opts.mode}" (expected "sql" or "api")`);
  }
  if (!['auto', 'sheets', 'moph'].includes(opts.format)) {
    throw new Error(`Invalid --format "${opts.format}" (expected "auto", "sheets", or "moph")`);
  }

  const budgetYear = normalizeBudgetYear(opts.yearArg);
  if (!budgetYear) {
    throw new Error(
      `Invalid --year "${opts.yearArg}" (expected 4-digit Thai fiscal year in 2565..2650)`,
    );
  }

  if (opts.mode === 'api' && (opts.usersPath || opts.unitsPath)) {
    throw new Error(
      'USERS and UNITS must be imported via --mode sql (Wrangler D1); --mode api ingests dataset modules only',
    );
  }

  let users = [];
  let units = [];
  const datasets = [];

  if (opts.workbookPath) {
    const wb = readWorkbook(opts.workbookPath);
    if (opts.mode === 'sql') {
      if (!opts.usersPath) {
        const usersSheet = findSheetByCandidateNames(wb, ['USERS']);
        if (usersSheet) users = parseUsersMatrix(sheetToMatrix(usersSheet), shared);
      }
      if (!opts.unitsPath) {
        const unitsSheet = findSheetByCandidateNames(wb, ['UNITS']);
        if (unitsSheet) units = parseUnitsMatrix(sheetToMatrix(unitsSheet));
      }
    } else if (
      findSheetByCandidateNames(wb, ['USERS']) ||
      findSheetByCandidateNames(wb, ['UNITS'])
    ) {
      console.error(
        'ℹ️ Skipping USERS/UNITS sheets in --mode api (import USERS/UNITS separately via --mode sql)',
      );
    }
    for (const moduleKey of MODULE_KEYS) {
      if (opts.datasetPaths[moduleKey]) continue;
      const baseName = BASE_SHEET_NAMES[moduleKey];
      const candidates =
        budgetYear === LEGACY_BUDGET_YEAR
          ? [baseName, `${baseName}_${budgetYear}`]
          : [`${baseName}_${budgetYear}`, baseName];
      const sheet = findSheetByCandidateNames(wb, candidates);
      if (sheet) {
        datasets.push(
          await parseDatasetMatrix(sheetToMatrix(sheet), moduleKey, opts.format, shared),
        );
      }
    }
  }

  if (opts.usersPath) {
    const wb = readWorkbook(opts.usersPath);
    const sheet = findSheetByCandidateNames(wb, ['USERS']) ?? wb.Sheets[wb.SheetNames[0]];
    if (sheet) users = parseUsersMatrix(sheetToMatrix(sheet), shared);
  }

  if (opts.unitsPath) {
    const wb = readWorkbook(opts.unitsPath);
    const sheet = findSheetByCandidateNames(wb, ['UNITS']) ?? wb.Sheets[wb.SheetNames[0]];
    if (sheet) units = parseUnitsMatrix(sheetToMatrix(sheet));
  }

  for (const moduleKey of MODULE_KEYS) {
    const filePath = opts.datasetPaths[moduleKey];
    if (!filePath) continue;
    const wb = readWorkbook(filePath);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) throw new Error(`No worksheet found in ${filePath}`);
    datasets.push(await parseDatasetMatrix(sheetToMatrix(sheet), moduleKey, opts.format, shared));
  }

  if (users.length === 0 && units.length === 0 && datasets.length === 0) {
    throw new Error('No importable USERS, UNITS, or dataset rows found in the provided input(s)');
  }

  if (opts.mode === 'api') {
    if (users.length > 0 || units.length > 0) {
      throw new Error(
        'USERS and UNITS must be imported via --mode sql (Wrangler D1); --mode api ingests dataset modules only',
      );
    }
    if (!opts.workerUrl) {
      throw new Error('Missing --url or WORKER_URL for --mode api');
    }
    if (!opts.token) {
      throw new Error('Missing SYNC_RUNNER_TOKEN environment variable for --mode api');
    }

    const apiResults = await ingestDatasetsViaApi({
      datasets,
      budgetYear,
      workerUrl: opts.workerUrl,
      token: opts.token,
      chunkSize: opts.chunkSize,
      shared,
      fetchFn,
    });
    console.log(
      maskPII(
        `✅ API import complete (year=${budgetYear}): ${apiResults.map((r) => `${r.moduleKey}=${r.status}(${r.rowCount})`).join(', ')}`,
      ),
    );
    return { ok: true, mode: 'api', results: apiResults };
  }

  // SQL / Wrangler D1 mode
  if (opts.executeLocal && opts.executeRemote) {
    throw new Error('Cannot specify both --execute-local and --execute-remote');
  }
  if (opts.executeRemote && !opts.confirmRemote) {
    throw new Error('Refusing remote D1 execution without explicit --confirm-remote flag');
  }
  if (opts.executeRemote && (!opts.dbExplicit || opts.dbName === DEFAULT_LOCAL_DB)) {
    throw new Error(
      'Remote D1 execution requires an explicit non-local --db <database_name> (and --env <staging|production> when env-scoped)',
    );
  }
  if (opts.wranglerEnv && opts.wranglerEnv !== 'staging' && opts.wranglerEnv !== 'production') {
    throw new Error(`Invalid --env "${opts.wranglerEnv}" (expected "staging" or "production")`);
  }
  if ((opts.executeLocal || opts.executeRemote) && !DB_NAME_RE.test(opts.dbName)) {
    throw new Error(`Invalid --db database name: "${opts.dbName}"`);
  }
  if (!opts.outPath && !opts.stdout && !opts.executeLocal && !opts.executeRemote) {
    throw new Error(
      'Specify an output target for --mode sql: --out <file.sql>, --stdout, --execute-local, or --execute-remote --confirm-remote',
    );
  }

  const sql = generateImportSql({
    users,
    units,
    datasets,
    budgetYear,
    nowMs: Date.now(),
  });

  if (opts.outPath) {
    const resolvedOut = path.resolve(opts.outPath);
    fs.writeFileSync(resolvedOut, sql, { encoding: 'utf8', mode: 0o600 });
    console.error(
      `✅ Wrote legacy import SQL (${users.length} users, ${units.length} units, ${datasets.length} dataset(s)) to ${resolvedOut} — DO NOT commit PII to Git`,
    );
  }

  if (opts.stdout) {
    process.stdout.write(sql);
  }

  if (opts.executeLocal || opts.executeRemote) {
    const targetFlag = opts.executeRemote ? '--remote' : '--local';
    const tmpFile = path.join(
      os.tmpdir(),
      `3doctor-legacy-import-${process.pid}-${crypto.randomUUID().slice(0, 8)}.sql`,
    );
    fs.writeFileSync(tmpFile, sql, { encoding: 'utf8', mode: 0o600 });
    try {
      const wranglerArgs = [
        'exec',
        'wrangler',
        'd1',
        'execute',
        opts.dbName,
        targetFlag,
        ...(opts.wranglerEnv ? ['--env', opts.wranglerEnv] : []),
        `--file=${tmpFile}`,
      ];
      const execRes = spawnSync('pnpm', wranglerArgs, { stdio: 'inherit' });
      if (execRes.status !== 0) {
        throw new Error(
          `wrangler d1 execute (${targetFlag}) failed with exit code ${execRes.status}`,
        );
      }
      console.error(
        `✅ Applied legacy import to D1 (${opts.dbName}, ${targetFlag}): ${users.length} users, ${units.length} units, ${datasets.length} dataset(s)`,
      );
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }

  return {
    ok: true,
    mode: 'sql',
    counts: { users: users.length, units: units.length, datasets: datasets.length },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runLegacyImport(process.argv.slice(2))
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      const token = (process.env.SYNC_RUNNER_TOKEN ?? '').trim();
      console.error(`❌ Legacy import error: ${scrubFatalMessage(msg, token)}`);
      process.exit(1);
    });
}
