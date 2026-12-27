import {
  computeCidHmacWithKey,
  decryptPersonalPiiWithKey,
  derivePersonalPiiKeys,
  encryptPersonalPiiWithKey,
  holdsNationalId,
  normalizeThaiCid,
  PERSONAL_ID_FIELDS,
  PERSONAL_PAGE_SIZE,
  UNASSIGNED_HOSPCODE_FILTER,
  type ParsedPersonalListRow,
  type ParsedPersonalModalDetail,
  type PersonalDetailResponse,
  type PersonalListItem,
  type PersonalListResponse,
  type PersonalSummaryResponse,
  type PersonalSyncStatusResponse,
} from '@shared/index';
import {
  SQL_HOMEBOUND_OR_BEDRIDDEN,
  buildPersonalWhere,
  DOCTOR_GAPS,
  queryRegistryAgeYear,
  type PersonalFilterContext,
  type PersonalListFilters,
} from './personal-filters';
import { ageInYear } from './personal-people';
import { countPlaces, placesSql, type PlaceRow } from './personal-totals';
import { RegistryUnits, SQL_VILLAGE_NO } from './personal-units';
import { formatThaiDateTimeSecond } from './sync';

export { UNASSIGNED_HOSPCODE_FILTER };

const ID_LOOKUP_BATCH_SIZE = 80 as const;
const LIST_UPSERT_BATCH_ROWS = 5 as const; // 16 params/row -> 80 <= 100 D1 bound param limit
const DETAIL_UPSERT_BATCH_ROWS = 2 as const; // 34 params/row -> 68 <= 100 D1 bound param limit

interface PersonalSyncMetaRow {
  records_total: number;
  active_count: number;
  detail_synced_count: number;
  last_list_sync_at: string;
  last_detail_sync_at: string;
  last_status: string;
  last_colo: string;
}

interface PersonalLiveCountsRow {
  active_count: number;
  inactive_count: number;
  detail_synced_count: number;
  detail_pending_count: number;
  hospcode_count: number;
  unassigned_hospcode_count: number;
}

interface ExistingListStateRow {
  personal_id: string;
  list_hash: string;
  is_active: number;
  last_scan_id: string;
  cid_encrypted: string;
  cid_hmac: string;
  detail_synced_at: string | null;
}

interface ExistingDetailStateRow {
  personal_id: string;
  detail_hash: string;
  detail_synced_at: string | null;
}

interface PersonalListSqlRow {
  personal_id: string;
  cid_masked: string;
  hospcode: string;
  village_no: number;
  prefix: string;
  first_name: string;
  last_name: string;
  sex: string;
  birth_year_be: string;
  tambon: string;
  elderly_group: string;
  doctor1_name: string;
  no_doctor1: number;
  no_doctor2: number;
  no_doctor3: number;
  detail_synced_at: string | null;
  is_active: number;
}

interface PersonalDetailSqlRow {
  personal_id: string;
  cid_masked: string;
  cid_encrypted: string;
  hospcode: string;
  village_no: number;
  prefix: string;
  first_name: string;
  last_name: string;
  sex: string;
  birth_day: string;
  birth_month: string;
  birth_year_be: string;
  telephone: string;
  address: string;
  moo: string;
  soi: string;
  road: string;
  tambon: string;
  amphoe: string;
  changwat: string;
  list_status: string;
  doctor1_name: string;
  doctor1_tel: string;
  doctor1_cid_encrypted: string;
  doctor2_name: string;
  doctor2_tel: string;
  doctor3_name: string;
  doctor3_tel: string;
  elderly_group: string;
  osk_status: string;
  diseases_json: string;
  is_active: number;
  list_synced_at: string;
  detail_synced_at: string | null;
}

/**
 * Encrypts every field that holds a national ID, or that is there to hold one, and returns the
 * others as they are (ADR-0027, decision 11).
 */
async function sealSourceFields(
  fields: Readonly<Record<string, string>>,
  aesKey: CryptoKey,
): Promise<Record<string, string>> {
  const sealed = await Promise.all(
    Object.entries(fields).map(async ([name, value]): Promise<[string, string]> => {
      const isSecret =
        PERSONAL_ID_FIELDS.has(name) || holdsNationalId(value) || normalizeThaiCid(value) !== '';
      return [name, isSecret ? await encryptPersonalPiiWithKey(value, aesKey) : value];
    }),
  );
  return Object.fromEntries(sealed);
}

function parseDiseasesArray(rawJson: string): string[] {
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

export async function queryPersonalSyncStatus(db: D1Database): Promise<PersonalSyncStatusResponse> {
  const [metaResult, countsResult] = await db.batch([
    db.prepare(
      `SELECT records_total, active_count, detail_synced_count, last_list_sync_at, last_detail_sync_at, last_status, last_colo
       FROM personal_sync_meta
       WHERE id = 1`,
    ),
    db.prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_count,
         COALESCE(SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END), 0) AS inactive_count,
         COALESCE(SUM(CASE WHEN is_active = 1 AND detail_synced_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS detail_synced_count,
         COALESCE(SUM(CASE WHEN is_active = 1 AND detail_synced_at IS NULL THEN 1 ELSE 0 END), 0) AS detail_pending_count,
         COUNT(DISTINCT CASE WHEN is_active = 1 AND hospcode != '' THEN hospcode END) AS hospcode_count,
         COALESCE(SUM(CASE WHEN is_active = 1 AND hospcode = '' THEN 1 ELSE 0 END), 0) AS unassigned_hospcode_count
       FROM personal_records`,
    ),
  ]);

  const meta = (metaResult?.results?.[0] ?? undefined) as PersonalSyncMetaRow | undefined;
  const counts = (countsResult?.results?.[0] ?? undefined) as PersonalLiveCountsRow | undefined;

  return {
    recordsTotal: Number(meta?.records_total) || 0,
    activeCount: Number(counts?.active_count) || 0,
    inactiveCount: Number(counts?.inactive_count) || 0,
    detailSyncedCount: Number(counts?.detail_synced_count) || 0,
    detailPendingCount: Number(counts?.detail_pending_count) || 0,
    hospcodeCount: Number(counts?.hospcode_count) || 0,
    lastListSyncAt: meta?.last_list_sync_at ?? '-',
    lastDetailSyncAt: meta?.last_detail_sync_at ?? '-',
    lastStatus: meta?.last_status ?? 'unknown',
    lastColo: meta?.last_colo ?? '',
  };
}

export interface UpsertPersonalListResult {
  written: number;
  skipped: number;
}

/**
 * Upserts Stage 1 `fetch_personal` rows into `personal_records`:
 * - Encrypts transient `rawCid` using AES-256-GCM + `cid_hmac` blind index.
 * - Preserves unmasked `first_name`/`last_name` once Stage 2 has enriched a row.
 * - Marks `detail_synced_at = NULL` automatically when Stage 1 `list_hash` changes,
 *   queuing modified rows for Stage 2 detail re-enrichment (ADR-0008).
 */
export async function upsertPersonalListBatch(
  db: D1Database,
  rows: readonly ParsedPersonalListRow[],
  options: { scanId: string; piiKeyHex: string; nowMs: number; fullScan: boolean },
): Promise<UpsertPersonalListResult> {
  if (rows.length === 0) return { written: 0, skipped: 0 };

  const deduped = new Map<string, ParsedPersonalListRow>();
  for (const row of rows) {
    deduped.set(row.personalId, row);
  }
  const uniqueRows = Array.from(deduped.values());
  const ids = uniqueRows.map((r) => r.personalId);

  // Batch all ID lookups into ONE `db.batch()` call to stay well within D1's 50-query limit
  const lookupStmts: D1PreparedStatement[] = [];
  for (let i = 0; i < ids.length; i += ID_LOOKUP_BATCH_SIZE) {
    const slice = ids.slice(i, i + ID_LOOKUP_BATCH_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    lookupStmts.push(
      db
        .prepare(
          `SELECT personal_id, list_hash, is_active, last_scan_id, cid_encrypted, cid_hmac, detail_synced_at
           FROM personal_records
           WHERE personal_id IN (${placeholders})`,
        )
        .bind(...slice),
    );
  }
  const lookupResults = lookupStmts.length > 0 ? await db.batch(lookupStmts) : [];
  const existingById = new Map<string, ExistingListStateRow>();
  for (const res of lookupResults) {
    for (const item of (res.results ?? []) as ExistingListStateRow[]) {
      existingById.set(item.personal_id, item);
    }
  }

  const nowIso = new Date(options.nowMs).toISOString();
  const toUpsert: Array<{
    row: ParsedPersonalListRow;
    cidEncrypted: string;
    cidHmac: string;
    sourceFieldsJson: string | null;
  }> = [];
  const toStampScanOnly: string[] = [];
  let skipped = 0;

  // Derive AES + HMAC subkeys ONCE per batch (avoids per-row HKDF CPU overhead)
  let derivedKeys: Awaited<ReturnType<typeof derivePersonalPiiKeys>> | null = null;

  for (const row of uniqueRows) {
    const existing = existingById.get(row.personalId);
    const hasEncryptedCid = Boolean(existing?.cid_encrypted && existing?.cid_hmac);
    const unchanged =
      existing !== undefined &&
      existing.list_hash === row.listHash &&
      existing.is_active === 1 &&
      (hasEncryptedCid || !row.rawCid);

    if (unchanged) {
      if (options.fullScan && existing.last_scan_id !== options.scanId) {
        toStampScanOnly.push(row.personalId);
      } else {
        skipped += 1;
      }
      continue;
    }

    const hasSourceFields = Object.keys(row.sourceFields).length > 0;
    if ((row.rawCid || hasSourceFields) && !derivedKeys) {
      derivedKeys = await derivePersonalPiiKeys(options.piiKeyHex);
    }

    const [cidEncrypted, cidHmac] =
      row.rawCid && derivedKeys
        ? await Promise.all([
            encryptPersonalPiiWithKey(row.rawCid, derivedKeys.aesKey),
            computeCidHmacWithKey(row.rawCid, derivedKeys.hmacKey),
          ])
        : ['', ''];

    const sourceFieldsJson =
      hasSourceFields && derivedKeys
        ? JSON.stringify({ list: await sealSourceFields(row.sourceFields, derivedKeys.aesKey) })
        : null;

    toUpsert.push({ row, cidEncrypted, cidHmac, sourceFieldsJson });
  }

  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < toUpsert.length; i += LIST_UPSERT_BATCH_ROWS) {
    const slice = toUpsert.slice(i, i + LIST_UPSERT_BATCH_ROWS);
    const placeholders = slice
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)')
      .join(', ');
    const params: (string | number | null)[] = [];

    for (const item of slice) {
      const r = item.row;
      params.push(
        r.personalId,
        r.cidMasked,
        item.cidEncrypted,
        item.cidHmac,
        r.listStatus,
        r.prefix,
        r.firstName,
        r.lastName,
        r.tambon,
        r.amphoe,
        r.changwat,
        r.listHash,
        options.scanId,
        nowIso,
        nowIso,
        item.sourceFieldsJson,
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO personal_records (
             personal_id, cid_masked, cid_encrypted, cid_hmac, list_status,
             prefix, first_name, last_name, tambon, amphoe, changwat,
             list_hash, is_active, last_scan_id, list_synced_at, updated_at,
             source_fields_json
           ) VALUES ${placeholders}
           ON CONFLICT(personal_id) DO UPDATE SET
             cid_masked = CASE WHEN excluded.cid_masked != '' THEN excluded.cid_masked ELSE personal_records.cid_masked END,
             cid_encrypted = CASE WHEN excluded.cid_encrypted != '' THEN excluded.cid_encrypted ELSE personal_records.cid_encrypted END,
             cid_hmac = CASE WHEN excluded.cid_hmac != '' THEN excluded.cid_hmac ELSE personal_records.cid_hmac END,
             list_status = excluded.list_status,
             prefix = CASE WHEN personal_records.detail_hash = '' THEN excluded.prefix ELSE personal_records.prefix END,
             first_name = CASE WHEN personal_records.detail_hash = '' THEN excluded.first_name ELSE personal_records.first_name END,
             last_name = CASE WHEN personal_records.detail_hash = '' THEN excluded.last_name ELSE personal_records.last_name END,
             tambon = excluded.tambon,
             amphoe = excluded.amphoe,
             changwat = excluded.changwat,
             detail_synced_at = CASE WHEN personal_records.list_hash != excluded.list_hash THEN NULL ELSE personal_records.detail_synced_at END,
             list_hash = excluded.list_hash,
             is_active = 1,
             last_scan_id = excluded.last_scan_id,
             list_synced_at = excluded.list_synced_at,
             updated_at = excluded.updated_at,
             source_fields_json = CASE
               WHEN excluded.source_fields_json IS NULL THEN json_remove(personal_records.source_fields_json, '$.list')
               ELSE json_set(COALESCE(personal_records.source_fields_json, '{}'), '$.list', json(excluded.source_fields_json -> '$.list'))
             END`,
        )
        .bind(...params),
    );
  }

  for (let i = 0; i < toStampScanOnly.length; i += ID_LOOKUP_BATCH_SIZE) {
    const slice = toStampScanOnly.slice(i, i + ID_LOOKUP_BATCH_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    statements.push(
      db
        .prepare(
          `UPDATE personal_records
           SET last_scan_id = ?, list_synced_at = ?
           WHERE personal_id IN (${placeholders})`,
        )
        .bind(options.scanId, nowIso, ...slice),
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return {
    written: toUpsert.length + toStampScanOnly.length,
    skipped,
  };
}

/**
 * Finalizes a 100% completed Stage 1 full scan: soft-deactivates rows not seen in `scanId`
 * and updates `personal_sync_meta`. Never called on partial/interrupted scans.
 */
export async function finalizePersonalListScan(
  db: D1Database,
  options: {
    scanId: string;
    recordsTotal: number;
    colo: string;
    nowMs: number;
    allowDeactivate: boolean;
  },
): Promise<{ deactivatedCount: number; activeCount: number; detailSyncedCount: number }> {
  const nowIso = new Date(options.nowMs).toISOString();
  const formattedTime = formatThaiDateTimeSecond(options.nowMs);

  let deactivatedCount = 0;
  if (options.allowDeactivate && options.recordsTotal > 0) {
    // Safety guard: never deactivate everyone if this scanId saw zero rows in D1
    const seenRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM personal_records WHERE last_scan_id = ?')
      .bind(options.scanId)
      .first<{ cnt: number }>();

    if ((Number(seenRow?.cnt) || 0) > 0) {
      const deactivateRes = await db
        .prepare(
          `UPDATE personal_records
           SET is_active = 0, updated_at = ?
           WHERE is_active = 1 AND last_scan_id != ?`,
        )
        .bind(nowIso, options.scanId)
        .run();
      deactivatedCount = Number(deactivateRes.meta?.changes ?? 0);
    }
  }

  const counts = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_count,
         COALESCE(SUM(CASE WHEN is_active = 1 AND detail_synced_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS detail_synced_count
       FROM personal_records`,
    )
    .first<{ active_count: number; detail_synced_count: number }>();

  const activeCount = Number(counts?.active_count) || 0;
  const detailSyncedCount = Number(counts?.detail_synced_count) || 0;
  const lastStatus = `✅ ซิงก์รายชื่อครบ ${activeCount} ราย (รายละเอียดแล้ว ${detailSyncedCount} ราย)`;

  await db
    .prepare(
      `INSERT INTO personal_sync_meta (
         id, records_total, active_count, detail_synced_count,
         last_list_sync_at, last_status, last_colo, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         records_total = excluded.records_total,
         active_count = excluded.active_count,
         detail_synced_count = excluded.detail_synced_count,
         last_list_sync_at = excluded.last_list_sync_at,
         last_status = excluded.last_status,
         last_colo = excluded.last_colo,
         updated_at = excluded.updated_at`,
    )
    .bind(
      options.recordsTotal,
      activeCount,
      detailSyncedCount,
      formattedTime,
      lastStatus,
      options.colo,
      nowIso,
    )
    .run();

  return { deactivatedCount, activeCount, detailSyncedCount };
}

export interface PersonalDetailTarget {
  personalId: string;
  /** Decrypted for the upstream request only: never log, store or return it. */
  rawCid: string;
}

/**
 * Picks the active people whose details are due: never fetched or changed upstream first, then
 * the oldest. A fetched person leaves this queue, so repeated calls reach everyone at any limit.
 * `skip` passes over people who already failed in this run and therefore stay at the front.
 */
export async function selectPersonalDetailTargets(
  db: D1Database,
  options: { refreshBeforeMs?: number; skip: number; limit: number; piiKeyHex: string },
): Promise<{ targets: PersonalDetailTarget[]; unreadableCount: number; hasMore: boolean }> {
  // Same format as the stored timestamps, which compare as text. '' matches nothing.
  const refreshBefore =
    options.refreshBeforeMs === undefined ? '' : new Date(options.refreshBeforeMs).toISOString();

  // Ordered by idx_personal_active_detail_pending. NULL sorts first in SQLite.
  const { results } = await db
    .prepare(
      `SELECT personal_id, cid_encrypted
       FROM personal_records
       WHERE is_active = 1 AND (detail_synced_at IS NULL OR detail_synced_at < ?)
       ORDER BY detail_synced_at, personal_id
       LIMIT ? OFFSET ?`,
    )
    .bind(refreshBefore, options.limit + 1, options.skip)
    .all<{ personal_id: string; cid_encrypted: string }>();

  const due = results.slice(0, options.limit);
  const { aesKey } = await derivePersonalPiiKeys(options.piiKeyHex);
  const targets: PersonalDetailTarget[] = [];
  let unreadableCount = 0;
  for (const row of due) {
    try {
      const rawCid = await decryptPersonalPiiWithKey(row.cid_encrypted, aesKey);
      targets.push({ personalId: row.personal_id, rawCid });
    } catch {
      unreadableCount += 1;
    }
  }
  return { targets, unreadableCount, hasMore: results.length > options.limit };
}

/**
 * Upserts Stage 2 `modalPersonal` enriched records with AES-256-GCM encrypted CIDs.
 * Skips redundant full-row writes when `detail_hash` is unchanged (only stamping `detail_synced_at`).
 */
export async function upsertPersonalDetailBatch(
  db: D1Database,
  details: readonly ParsedPersonalModalDetail[],
  options: { piiKeyHex: string; colo: string; nowMs: number },
): Promise<{ written: number; unchanged: number }> {
  if (details.length === 0) return { written: 0, unchanged: 0 };

  const ids = details.map((d) => d.personalId);
  const lookupStmts: D1PreparedStatement[] = [];
  for (let i = 0; i < ids.length; i += ID_LOOKUP_BATCH_SIZE) {
    const slice = ids.slice(i, i + ID_LOOKUP_BATCH_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    lookupStmts.push(
      db
        .prepare(
          `SELECT personal_id, detail_hash, detail_synced_at
           FROM personal_records
           WHERE personal_id IN (${placeholders})`,
        )
        .bind(...slice),
    );
  }
  const lookupResults = lookupStmts.length > 0 ? await db.batch(lookupStmts) : [];
  const existingMap = new Map<string, ExistingDetailStateRow>();
  for (const res of lookupResults) {
    for (const row of (res.results ?? []) as ExistingDetailStateRow[]) {
      existingMap.set(row.personal_id, row);
    }
  }

  const nowIso = new Date(options.nowMs).toISOString();
  const formattedTime = formatThaiDateTimeSecond(options.nowMs);
  const derivedKeys = await derivePersonalPiiKeys(options.piiKeyHex);

  const toWrite: Array<{
    detail: ParsedPersonalModalDetail;
    cidEncrypted: string;
    cidHmac: string;
    doctor1CidEncrypted: string;
    sourceFieldsJson: string;
  }> = [];
  const toStampOnly: string[] = [];

  for (const detail of details) {
    const existing = existingMap.get(detail.personalId);
    if (existing && existing.detail_hash === detail.detailHash && existing.detail_synced_at) {
      toStampOnly.push(detail.personalId);
      continue;
    }

    const [cidEncrypted, cidHmac, doctor1CidEncrypted, formFields] = await Promise.all([
      detail.rawCid ? encryptPersonalPiiWithKey(detail.rawCid, derivedKeys.aesKey) : '',
      detail.rawCid ? computeCidHmacWithKey(detail.rawCid, derivedKeys.hmacKey) : '',
      detail.doctor1RawCid
        ? encryptPersonalPiiWithKey(detail.doctor1RawCid, derivedKeys.aesKey)
        : '',
      sealSourceFields(detail.sourceFields, derivedKeys.aesKey),
    ]);

    toWrite.push({
      detail,
      cidEncrypted,
      cidHmac,
      doctor1CidEncrypted,
      sourceFieldsJson: JSON.stringify({ form: formFields }),
    });
  }

  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < toWrite.length; i += DETAIL_UPSERT_BATCH_ROWS) {
    const slice = toWrite.slice(i, i + DETAIL_UPSERT_BATCH_ROWS);
    const placeholders = slice
      .map(
        () =>
          '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
      )
      .join(', ');
    const params: (string | number)[] = [];

    for (const item of slice) {
      const d = item.detail;
      params.push(
        d.personalId,
        d.cidMasked,
        item.cidEncrypted,
        item.cidHmac,
        d.hospcode,
        d.prefix,
        d.firstName,
        d.lastName,
        d.sex,
        d.birthDay,
        d.birthMonth,
        d.birthYearBe,
        d.telephone,
        d.address,
        d.moo,
        d.soi,
        d.road,
        d.tambon,
        d.amphoe,
        d.changwat,
        d.doctor1Name,
        d.doctor1Tel,
        item.doctor1CidEncrypted,
        d.doctor2Name,
        d.doctor2Tel,
        d.doctor3Name,
        d.doctor3Tel,
        d.elderlyGroup,
        d.oskStatus,
        JSON.stringify(d.diseases),
        d.detailHash,
        nowIso,
        nowIso,
        item.sourceFieldsJson,
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO personal_records (
             personal_id, cid_masked, cid_encrypted, cid_hmac,
             hospcode, prefix, first_name, last_name, sex,
             birth_day, birth_month, birth_year_be, telephone,
             address, moo, soi, road, tambon, amphoe, changwat,
             doctor1_name, doctor1_tel, doctor1_cid_encrypted,
             doctor2_name, doctor2_tel, doctor3_name, doctor3_tel,
             elderly_group, osk_status, diseases_json, detail_hash,
             is_active, detail_synced_at, updated_at, source_fields_json
           ) VALUES ${placeholders}
           ON CONFLICT(personal_id) DO UPDATE SET
             cid_masked = CASE WHEN excluded.cid_masked != '' THEN excluded.cid_masked ELSE personal_records.cid_masked END,
             cid_encrypted = CASE WHEN excluded.cid_encrypted != '' THEN excluded.cid_encrypted ELSE personal_records.cid_encrypted END,
             cid_hmac = CASE WHEN excluded.cid_hmac != '' THEN excluded.cid_hmac ELSE personal_records.cid_hmac END,
             hospcode = excluded.hospcode,
             prefix = excluded.prefix,
             first_name = excluded.first_name,
             last_name = excluded.last_name,
             sex = excluded.sex,
             birth_day = excluded.birth_day,
             birth_month = excluded.birth_month,
             birth_year_be = excluded.birth_year_be,
             telephone = excluded.telephone,
             address = excluded.address,
             moo = excluded.moo,
             soi = excluded.soi,
             road = excluded.road,
             tambon = CASE WHEN excluded.tambon != '' THEN excluded.tambon ELSE personal_records.tambon END,
             amphoe = CASE WHEN excluded.amphoe != '' THEN excluded.amphoe ELSE personal_records.amphoe END,
             changwat = CASE WHEN excluded.changwat != '' THEN excluded.changwat ELSE personal_records.changwat END,
             doctor1_name = excluded.doctor1_name,
             doctor1_tel = excluded.doctor1_tel,
             doctor1_cid_encrypted = excluded.doctor1_cid_encrypted,
             doctor2_name = excluded.doctor2_name,
             doctor2_tel = excluded.doctor2_tel,
             doctor3_name = excluded.doctor3_name,
             doctor3_tel = excluded.doctor3_tel,
             elderly_group = excluded.elderly_group,
             osk_status = excluded.osk_status,
             diseases_json = excluded.diseases_json,
             detail_hash = excluded.detail_hash,
             is_active = 1,
             detail_synced_at = excluded.detail_synced_at,
             updated_at = excluded.updated_at,
             source_fields_json = json_set(COALESCE(personal_records.source_fields_json, '{}'), '$.form', json(excluded.source_fields_json -> '$.form'))`,
        )
        .bind(...params),
    );
  }

  for (let i = 0; i < toStampOnly.length; i += ID_LOOKUP_BATCH_SIZE) {
    const slice = toStampOnly.slice(i, i + ID_LOOKUP_BATCH_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    statements.push(
      db
        .prepare(
          `UPDATE personal_records
           SET detail_synced_at = ?, updated_at = ?
           WHERE personal_id IN (${placeholders})`,
        )
        .bind(nowIso, nowIso, ...slice),
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  const counts = await db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_count,
         COALESCE(SUM(CASE WHEN is_active = 1 AND detail_synced_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS detail_synced_count
       FROM personal_records`,
    )
    .first<{ active_count: number; detail_synced_count: number }>();

  const activeCount = Number(counts?.active_count) || 0;
  const detailSyncedCount = Number(counts?.detail_synced_count) || 0;
  const lastStatus = `✅ ดึงรายละเอียดแล้ว ${detailSyncedCount}/${activeCount} ราย`;

  await db
    .prepare(
      `INSERT INTO personal_sync_meta (
         id, active_count, detail_synced_count,
         last_detail_sync_at, last_status, last_colo, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         active_count = excluded.active_count,
         detail_synced_count = excluded.detail_synced_count,
         last_detail_sync_at = excluded.last_detail_sync_at,
         last_status = excluded.last_status,
         last_colo = excluded.last_colo,
         updated_at = excluded.updated_at`,
    )
    .bind(activeCount, detailSyncedCount, formattedTime, lastStatus, options.colo, nowIso)
    .run();

  return {
    written: toWrite.length,
    unchanged: toStampOnly.length,
  };
}

/**
 * Pure-SQL summary & filter-option aggregation for `/api/personal/summary`.
 */
export async function queryPersonalSummary(db: D1Database): Promise<PersonalSummaryResponse> {
  const [syncMeta, units, batchResults] = await Promise.all([
    queryPersonalSyncStatus(db),
    RegistryUnits.load(db),
    db.batch([
      db.prepare(placesSql('WHERE pr.is_active = 1')),
      db.prepare(
        `SELECT tambon AS value, COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND tambon != ''
         GROUP BY tambon
         ORDER BY tambon ASC`,
      ),
      db.prepare(
        `SELECT list_status AS value, COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND list_status != ''
         GROUP BY list_status
         ORDER BY cnt DESC, list_status ASC`,
      ),
      db.prepare(
        `SELECT osk_status AS value, COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND osk_status != ''
         GROUP BY osk_status
         ORDER BY cnt DESC, osk_status ASC`,
      ),
      db.prepare(
        `SELECT
           COALESCE(SUM(NOT (${DOCTOR_GAPS.missing_any})), 0) AS with_three_doctors,
           COALESCE(SUM(${SQL_HOMEBOUND_OR_BEDRIDDEN}), 0) AS dependents,
           COALESCE(SUM(${SQL_HOMEBOUND_OR_BEDRIDDEN} AND (${DOCTOR_GAPS.missing_any})), 0) AS dependents_without_three
         FROM personal_records pr
         WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL`,
      ),
    ]),
  ]);

  const placeRows = (batchResults[0]?.results ?? []) as PlaceRow[];
  const tambonRows = (batchResults[1]?.results ?? []) as Array<{ value: string; cnt: number }>;
  const statusRows = (batchResults[2]?.results ?? []) as Array<{ value: string; cnt: number }>;
  const headlineRow = batchResults[4]?.results[0] as {
    with_three_doctors: number;
    dependents: number;
    dependents_without_three: number;
  };
  const villages = new Set(
    placeRows
      .filter((row) => units.villageOf(row.tambon, row.village_no))
      .map((row) => `${row.tambon}|${row.village_no}`),
  );
  const oskRows = (batchResults[3]?.results ?? []) as Array<{ value: string; cnt: number }>;

  return {
    syncMeta,
    ...countPlaces(units, placeRows),
    tambons: tambonRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    statuses: statusRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    oskStatuses: oskRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    headline: {
      villages: villages.size,
      withThreeDoctors: headlineRow.with_three_doctors,
      dependents: headlineRow.dependents,
      dependentsWithoutThreeDoctors: headlineRow.dependents_without_three,
    },
  };
}

/**
 * Server-paginated (`50`/page) SQL query for `/api/personal`.
 * Returns `cidMasked` ONLY; supports exact 13-digit national ID search via `cid_hmac`.
 */
export async function queryPersonalListPage(
  db: D1Database,
  filters: PersonalListFilters,
  context: Omit<PersonalFilterContext, 'units'>,
): Promise<PersonalListResponse> {
  const [units, ageYear] = await Promise.all([
    RegistryUnits.load(db),
    queryRegistryAgeYear(db, context.nowMs),
  ]);
  const { sql: whereSql, params } = await buildPersonalWhere(db, filters, { ...context, units });

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM personal_records pr ${whereSql}`)
    .bind(...params)
    .first<{ total: number }>();

  const total = Number(countRow?.total) || 0;
  if (total === 0) {
    return {
      records: [],
      ageYear,
      total: 0,
      page: 1,
      pages: 0,
      pageSize: PERSONAL_PAGE_SIZE,
    };
  }

  const pages = Math.ceil(total / PERSONAL_PAGE_SIZE);
  const safeRequested = Number.isFinite(filters.page) ? Math.trunc(filters.page) : 1;
  const effectivePage = Math.max(1, Math.min(safeRequested, pages));
  const offset = (effectivePage - 1) * PERSONAL_PAGE_SIZE;

  const rows = await db
    .prepare(
      `SELECT
         pr.personal_id, pr.cid_masked, pr.hospcode,
         pr.prefix, pr.first_name, pr.last_name, pr.sex, pr.birth_year_be,
         ${SQL_VILLAGE_NO} AS village_no, pr.tambon, pr.elderly_group, pr.doctor1_name,
         ${DOCTOR_GAPS.missing_doctor1} AS no_doctor1,
         ${DOCTOR_GAPS.missing_doctor2} AS no_doctor2,
         ${DOCTOR_GAPS.missing_doctor3} AS no_doctor3,
         pr.detail_synced_at, pr.is_active
       FROM personal_records pr
       ${whereSql}
       ORDER BY pr.hospcode ASC, pr.tambon ASC, pr.personal_id ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, PERSONAL_PAGE_SIZE, offset)
    .all<PersonalListSqlRow>();

  const records: PersonalListItem[] = rows.results.map((r) => {
    const gaps = { 1: r.no_doctor1, 2: r.no_doctor2, 3: r.no_doctor3 };
    return {
      personalId: r.personal_id,
      cidMasked: r.cid_masked,
      hospcode: r.hospcode,
      ...units.describe(r),
      prefix: r.prefix,
      firstName: r.first_name,
      lastName: r.last_name,
      sex: r.sex,
      age: ageInYear(ageYear, Number.parseInt(r.birth_year_be, 10)),
      tambon: r.tambon,
      villageNo: r.village_no,
      villageName: units.villageOf(r.tambon, r.village_no)?.name_th ?? '',
      elderlyGroup: r.elderly_group,
      doctor1Name: r.doctor1_name.trim(),
      missingDoctors: ([1, 2, 3] as const).filter((doctor) => gaps[doctor] === 1),
      detailSynced: Boolean(r.detail_synced_at),
      isActive: r.is_active === 1,
    };
  });

  return {
    records,
    ageYear,
    total,
    page: effectivePage,
    pages,
    pageSize: PERSONAL_PAGE_SIZE,
  };
}

/**
 * Fetches a single full personal record by `personal_id` and decrypts AES-256-GCM national IDs
 * strictly for authorized district roles (`SUPER_ADMIN` / `ADMIN`).
 */
export async function queryPersonalDetailById(
  db: D1Database,
  personalId: string,
  piiKeyHex: string,
  nowMs: number,
): Promise<PersonalDetailResponse | null> {
  const row = await db
    .prepare(
      `SELECT
         pr.personal_id, pr.cid_masked, pr.cid_encrypted, pr.hospcode,
         pr.prefix, pr.first_name, pr.last_name, pr.sex,
         pr.birth_day, pr.birth_month, pr.birth_year_be, pr.telephone,
         pr.address, pr.moo, ${SQL_VILLAGE_NO} AS village_no, pr.soi, pr.road, pr.tambon, pr.amphoe, pr.changwat,
         pr.list_status, pr.doctor1_name, pr.doctor1_tel, pr.doctor1_cid_encrypted,
         pr.doctor2_name, pr.doctor2_tel, pr.doctor3_name, pr.doctor3_tel,
         pr.elderly_group, pr.osk_status, pr.diseases_json,
         pr.is_active, pr.list_synced_at, pr.detail_synced_at
       FROM personal_records pr
       WHERE pr.personal_id = ?`,
    )
    .bind(personalId)
    .first<PersonalDetailSqlRow>();

  if (!row) return null;

  const derivedKeys = await derivePersonalPiiKeys(piiKeyHex);
  const [units, ageYear, cid, doctor1Cid] = await Promise.all([
    RegistryUnits.load(db),
    queryRegistryAgeYear(db, nowMs),
    row.cid_encrypted ? decryptPersonalPiiWithKey(row.cid_encrypted, derivedKeys.aesKey) : '',
    row.doctor1_cid_encrypted
      ? decryptPersonalPiiWithKey(row.doctor1_cid_encrypted, derivedKeys.aesKey)
      : '',
  ]);

  return {
    personalId: row.personal_id,
    cid,
    cidMasked: row.cid_masked,
    hospcode: row.hospcode,
    ...units.describe(row),
    age: ageInYear(ageYear, Number.parseInt(row.birth_year_be, 10)),
    prefix: row.prefix,
    firstName: row.first_name,
    lastName: row.last_name,
    sex: row.sex,
    birthDay: row.birth_day,
    birthMonth: row.birth_month,
    birthYearBe: row.birth_year_be,
    telephone: row.telephone,
    address: row.address,
    moo: row.moo,
    soi: row.soi,
    road: row.road,
    tambon: row.tambon,
    amphoe: row.amphoe,
    changwat: row.changwat,
    listStatus: row.list_status,
    doctor1Name: row.doctor1_name,
    doctor1Tel: row.doctor1_tel,
    doctor1Cid,
    doctor2Name: row.doctor2_name,
    doctor2Tel: row.doctor2_tel,
    doctor3Name: row.doctor3_name,
    doctor3Tel: row.doctor3_tel,
    elderlyGroup: row.elderly_group,
    oskStatus: row.osk_status,
    diseases: parseDiseasesArray(row.diseases_json),
    isActive: row.is_active === 1,
    listSyncedAt: row.list_synced_at,
    detailSyncedAt: row.detail_synced_at,
  };
}
