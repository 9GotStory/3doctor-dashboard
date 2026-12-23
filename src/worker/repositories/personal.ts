import {
  computeCidHmac,
  computeCidHmacWithKey,
  decryptPersonalPiiWithKey,
  derivePersonalPiiKeys,
  encryptPersonalPiiWithKey,
  isValidPersonalPiiKey,
  normalizeThaiCid,
  PERSONAL_DISEASE_FIELDS,
  PERSONAL_PAGE_SIZE,
  UNASSIGNED_HOSPCODE_FILTER,
  type ParsedPersonalListRow,
  type ParsedPersonalModalDetail,
  type PersonalAnalyticsDiseaseRow,
  type PersonalAnalyticsGroupRow,
  type PersonalAnalyticsResponse,
  type PersonalDetailResponse,
  type PersonalDoctorGapFilter,
  type PersonalListItem,
  type PersonalListResponse,
  type PersonalSummaryResponse,
  type PersonalSyncStatusResponse,
} from '@shared/index';
import { formatThaiDateTimeSecond } from './sync';

export { UNASSIGNED_HOSPCODE_FILTER };

const ID_LOOKUP_BATCH_SIZE = 80 as const;
const LIST_UPSERT_BATCH_ROWS = 5 as const; // 15 params/row -> 75 <= 100 D1 bound param limit
const DETAIL_UPSERT_BATCH_ROWS = 2 as const; // 33 params/row -> 66 <= 100 D1 bound param limit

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
  unit_name: string | null;
  prefix: string;
  first_name: string;
  last_name: string;
  sex: string;
  birth_year_be: string;
  moo: string;
  tambon: string;
  list_status: string;
  elderly_group: string;
  osk_status: string;
  diseases_json: string;
  detail_synced_at: string | null;
  is_active: number;
}

interface PersonalDetailSqlRow {
  personal_id: string;
  cid_masked: string;
  cid_encrypted: string;
  hospcode: string;
  unit_name: string | null;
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

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

    if (row.rawCid && !derivedKeys) {
      derivedKeys = await derivePersonalPiiKeys(options.piiKeyHex);
    }

    const [cidEncrypted, cidHmac] =
      row.rawCid && derivedKeys
        ? await Promise.all([
            encryptPersonalPiiWithKey(row.rawCid, derivedKeys.aesKey),
            computeCidHmacWithKey(row.rawCid, derivedKeys.hmacKey),
          ])
        : ['', ''];

    toUpsert.push({ row, cidEncrypted, cidHmac });
  }

  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < toUpsert.length; i += LIST_UPSERT_BATCH_ROWS) {
    const slice = toUpsert.slice(i, i + LIST_UPSERT_BATCH_ROWS);
    const placeholders = slice
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)')
      .join(', ');
    const params: (string | number)[] = [];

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
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO personal_records (
             personal_id, cid_masked, cid_encrypted, cid_hmac, list_status,
             prefix, first_name, last_name, tambon, amphoe, changwat,
             list_hash, is_active, last_scan_id, list_synced_at, updated_at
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
             updated_at = excluded.updated_at`,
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

/**
 * Filters a candidate list of `personal_id`s down to those requiring Stage 2 `modalPersonal` fetch.
 */
export async function filterPersonalIdsNeedingDetail(
  db: D1Database,
  personalIds: readonly string[],
  options: { forceRefresh: boolean; refreshBeforeIso?: string },
): Promise<Set<string>> {
  if (personalIds.length === 0) return new Set();
  if (options.forceRefresh) return new Set(personalIds);

  const lookupStmts: D1PreparedStatement[] = [];
  for (let i = 0; i < personalIds.length; i += ID_LOOKUP_BATCH_SIZE) {
    const slice = personalIds.slice(i, i + ID_LOOKUP_BATCH_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    lookupStmts.push(
      db
        .prepare(
          `SELECT personal_id, detail_synced_at
           FROM personal_records
           WHERE personal_id IN (${placeholders})`,
        )
        .bind(...slice),
    );
  }

  const lookupResults = lookupStmts.length > 0 ? await db.batch(lookupStmts) : [];
  const syncedMap = new Map<string, string | null>();
  for (const res of lookupResults) {
    for (const row of (res.results ?? []) as Array<{
      personal_id: string;
      detail_synced_at: string | null;
    }>) {
      syncedMap.set(row.personal_id, row.detail_synced_at);
    }
  }

  const needed = new Set<string>();
  for (const id of personalIds) {
    const syncedAt = syncedMap.get(id);
    if (!syncedAt) {
      needed.add(id);
    } else if (options.refreshBeforeIso && syncedAt < options.refreshBeforeIso) {
      needed.add(id);
    }
  }
  return needed;
}

/**
 * Upserts Stage 2 `modalPersonal` enriched records with AES-256-GCM encrypted CIDs.
 * Skips redundant full-row writes when `detail_hash` is unchanged (only stamping `detail_synced_at`).
 */
export async function upsertPersonalDetailBatch(
  db: D1Database,
  items: ReadonlyArray<{ detail: ParsedPersonalModalDetail; listStatus?: string }>,
  options: { piiKeyHex: string; colo: string; recordsTotal?: number; nowMs: number },
): Promise<{ written: number; unchanged: number }> {
  if (items.length === 0) return { written: 0, unchanged: 0 };

  const ids = items.map((i) => i.detail.personalId);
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
    listStatus: string;
    cidEncrypted: string;
    cidHmac: string;
    doctor1CidEncrypted: string;
  }> = [];
  const toStampOnly: string[] = [];

  for (const entry of items) {
    const existing = existingMap.get(entry.detail.personalId);
    if (existing && existing.detail_hash === entry.detail.detailHash && existing.detail_synced_at) {
      toStampOnly.push(entry.detail.personalId);
      continue;
    }

    const [cidEncrypted, cidHmac, doctor1CidEncrypted] = await Promise.all([
      entry.detail.rawCid ? encryptPersonalPiiWithKey(entry.detail.rawCid, derivedKeys.aesKey) : '',
      entry.detail.rawCid ? computeCidHmacWithKey(entry.detail.rawCid, derivedKeys.hmacKey) : '',
      entry.detail.doctor1RawCid
        ? encryptPersonalPiiWithKey(entry.detail.doctor1RawCid, derivedKeys.aesKey)
        : '',
    ]);

    toWrite.push({
      detail: entry.detail,
      listStatus: entry.listStatus ?? '',
      cidEncrypted,
      cidHmac,
      doctor1CidEncrypted,
    });
  }

  const statements: D1PreparedStatement[] = [];

  for (let i = 0; i < toWrite.length; i += DETAIL_UPSERT_BATCH_ROWS) {
    const slice = toWrite.slice(i, i + DETAIL_UPSERT_BATCH_ROWS);
    const placeholders = slice
      .map(
        () =>
          '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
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
        item.listStatus,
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
      );
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO personal_records (
             personal_id, cid_masked, cid_encrypted, cid_hmac, list_status,
             hospcode, prefix, first_name, last_name, sex,
             birth_day, birth_month, birth_year_be, telephone,
             address, moo, soi, road, tambon, amphoe, changwat,
             doctor1_name, doctor1_tel, doctor1_cid_encrypted,
             doctor2_name, doctor2_tel, doctor3_name, doctor3_tel,
             elderly_group, osk_status, diseases_json, detail_hash,
             is_active, detail_synced_at, updated_at
           ) VALUES ${placeholders}
           ON CONFLICT(personal_id) DO UPDATE SET
             cid_masked = CASE WHEN excluded.cid_masked != '' THEN excluded.cid_masked ELSE personal_records.cid_masked END,
             cid_encrypted = CASE WHEN excluded.cid_encrypted != '' THEN excluded.cid_encrypted ELSE personal_records.cid_encrypted END,
             cid_hmac = CASE WHEN excluded.cid_hmac != '' THEN excluded.cid_hmac ELSE personal_records.cid_hmac END,
             list_status = CASE WHEN excluded.list_status != '' THEN excluded.list_status ELSE personal_records.list_status END,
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
             updated_at = excluded.updated_at`,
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
         id, records_total, active_count, detail_synced_count,
         last_detail_sync_at, last_status, last_colo, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         records_total = CASE WHEN excluded.records_total > 0 THEN excluded.records_total ELSE personal_sync_meta.records_total END,
         active_count = excluded.active_count,
         detail_synced_count = excluded.detail_synced_count,
         last_detail_sync_at = excluded.last_detail_sync_at,
         last_status = excluded.last_status,
         last_colo = excluded.last_colo,
         updated_at = excluded.updated_at`,
    )
    .bind(
      options.recordsTotal ?? 0,
      activeCount,
      detailSyncedCount,
      formattedTime,
      lastStatus,
      options.colo,
      nowIso,
    )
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
  const [syncMeta, batchResults] = await Promise.all([
    queryPersonalSyncStatus(db),
    db.batch([
      db.prepare(
        `SELECT
           pr.hospcode AS hospcode,
           COALESCE(u.name, '') AS unit_name,
           COUNT(*) AS cnt
         FROM personal_records pr
         LEFT JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = pr.hospcode AND u.active = 1
         WHERE pr.is_active = 1 AND pr.hospcode != ''
         GROUP BY pr.hospcode, u.name
         ORDER BY cnt DESC, pr.hospcode ASC`,
      ),
      db.prepare(
        `SELECT COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND hospcode = ''`,
      ),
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
        `SELECT elderly_group AS value, COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND elderly_group != ''
         GROUP BY elderly_group
         ORDER BY cnt DESC, elderly_group ASC`,
      ),
      db.prepare(
        `SELECT osk_status AS value, COUNT(*) AS cnt
         FROM personal_records
         WHERE is_active = 1 AND osk_status != ''
         GROUP BY osk_status
         ORDER BY cnt DESC, osk_status ASC`,
      ),
    ]),
  ]);

  const hospRows = (batchResults[0]?.results ?? []) as Array<{
    hospcode: string;
    unit_name: string;
    cnt: number;
  }>;
  const unassignedRow = (batchResults[1]?.results?.[0] ?? undefined) as { cnt: number } | undefined;
  const tambonRows = (batchResults[2]?.results ?? []) as Array<{ value: string; cnt: number }>;
  const statusRows = (batchResults[3]?.results ?? []) as Array<{ value: string; cnt: number }>;
  const elderlyRows = (batchResults[4]?.results ?? []) as Array<{ value: string; cnt: number }>;
  const oskRows = (batchResults[5]?.results ?? []) as Array<{ value: string; cnt: number }>;

  return {
    syncMeta,
    hospcodes: hospRows.map((r) => ({
      hospcode: r.hospcode,
      unitName: r.unit_name || '',
      count: Number(r.cnt) || 0,
    })),
    unassignedHospcodeCount: Number(unassignedRow?.cnt) || 0,
    tambons: tambonRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    statuses: statusRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    elderlyGroups: elderlyRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
    oskStatuses: oskRows.map((r) => ({ value: r.value, count: Number(r.cnt) || 0 })),
  };
}

export interface PersonalListFilters {
  page: number;
  hospcode?: string;
  tambon?: string;
  status?: string;
  elderlyGroup?: string;
  oskStatus?: string;
  disease?: string;
  doctorGap?: PersonalDoctorGapFilter;
  detailState?: 'all' | 'synced' | 'pending';
  activeState?: 'active' | 'inactive' | 'all';
  search?: string;
}

/**
 * Server-paginated (`50`/page) SQL query for `/api/personal`.
 * Returns `cidMasked` ONLY; supports exact 13-digit national ID search via `cid_hmac`.
 */
export async function queryPersonalListPage(
  db: D1Database,
  filters: PersonalListFilters,
  piiKeyHex?: string,
): Promise<PersonalListResponse> {
  const whereClauses: string[] = [];
  const params: (string | number)[] = [];

  const activeState = filters.activeState ?? 'active';
  if (activeState === 'active') {
    whereClauses.push('pr.is_active = 1');
  } else if (activeState === 'inactive') {
    whereClauses.push('pr.is_active = 0');
  }

  if (filters.hospcode === UNASSIGNED_HOSPCODE_FILTER) {
    whereClauses.push("pr.hospcode = ''");
  } else if (filters.hospcode) {
    whereClauses.push('pr.hospcode = ?');
    params.push(filters.hospcode.trim().toUpperCase());
  }

  if (filters.tambon) {
    whereClauses.push('pr.tambon = ?');
    params.push(filters.tambon.trim());
  }

  if (filters.status) {
    whereClauses.push('pr.list_status = ?');
    params.push(filters.status.trim());
  }

  if (filters.elderlyGroup) {
    whereClauses.push('pr.elderly_group = ?');
    params.push(filters.elderlyGroup.trim());
  }

  if (filters.oskStatus) {
    whereClauses.push('pr.osk_status = ?');
    params.push(filters.oskStatus.trim());
  }

  if (filters.disease) {
    whereClauses.push('instr(pr.diseases_json, ?) > 0');
    params.push(JSON.stringify(filters.disease.trim()));
  }

  if (filters.doctorGap) {
    whereClauses.push('pr.detail_synced_at IS NOT NULL');
    if (filters.doctorGap === 'missing_doctor1') {
      whereClauses.push("trim(pr.doctor1_name) = ''");
    } else if (filters.doctorGap === 'missing_doctor2') {
      whereClauses.push("trim(pr.doctor2_name) = ''");
    } else if (filters.doctorGap === 'missing_doctor3') {
      whereClauses.push("trim(pr.doctor3_name) = ''");
    } else if (filters.doctorGap === 'missing_any') {
      whereClauses.push(
        "(trim(pr.doctor1_name) = '' OR trim(pr.doctor2_name) = '' OR trim(pr.doctor3_name) = '')",
      );
    }
  }

  if (filters.detailState === 'synced') {
    whereClauses.push('pr.detail_synced_at IS NOT NULL');
  } else if (filters.detailState === 'pending') {
    whereClauses.push('pr.detail_synced_at IS NULL');
  }

  const rawSearch = filters.search?.trim() ?? '';
  if (rawSearch) {
    const normalizedCid = normalizeThaiCid(rawSearch);
    if (normalizedCid && isValidPersonalPiiKey(piiKeyHex)) {
      const hmac = await computeCidHmac(normalizedCid, piiKeyHex);
      whereClauses.push('pr.cid_hmac = ?');
      params.push(hmac);
    } else {
      const pattern = `%${escapeLikePattern(rawSearch)}%`;
      whereClauses.push(
        `(pr.first_name LIKE ? ESCAPE '\\' OR pr.last_name LIKE ? ESCAPE '\\' OR (pr.first_name || ' ' || pr.last_name) LIKE ? ESCAPE '\\' OR pr.hospcode LIKE ? ESCAPE '\\' OR pr.moo LIKE ? ESCAPE '\\' OR pr.tambon LIKE ? ESCAPE '\\' OR pr.doctor1_name LIKE ? ESCAPE '\\' OR pr.doctor2_name LIKE ? ESCAPE '\\' OR pr.doctor3_name LIKE ? ESCAPE '\\' OR pr.personal_id = ?)`,
      );
      params.push(
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        pattern,
        rawSearch,
      );
    }
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM personal_records pr ${whereSql}`)
    .bind(...params)
    .first<{ total: number }>();

  const total = Number(countRow?.total) || 0;
  if (total === 0) {
    return {
      records: [],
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
         pr.personal_id, pr.cid_masked, pr.hospcode, u.name AS unit_name,
         pr.prefix, pr.first_name, pr.last_name, pr.sex, pr.birth_year_be,
         pr.moo, pr.tambon, pr.list_status, pr.elderly_group, pr.osk_status,
         pr.diseases_json, pr.detail_synced_at, pr.is_active
       FROM personal_records pr
       LEFT JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = pr.hospcode AND u.active = 1
       ${whereSql}
       ORDER BY pr.hospcode ASC, pr.tambon ASC, pr.personal_id ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, PERSONAL_PAGE_SIZE, offset)
    .all<PersonalListSqlRow>();

  const records: PersonalListItem[] = rows.results.map((r) => {
    const diseases = parseDiseasesArray(r.diseases_json).filter((d) => d !== 'ไม่ทราบ / ไม่ระบุ');
    return {
      personalId: r.personal_id,
      cidMasked: r.cid_masked,
      hospcode: r.hospcode,
      unitName: r.unit_name ?? '',
      prefix: r.prefix,
      firstName: r.first_name,
      lastName: r.last_name,
      sex: r.sex,
      birthYearBe: r.birth_year_be,
      moo: r.moo,
      tambon: r.tambon,
      listStatus: r.list_status,
      elderlyGroup: r.elderly_group,
      oskStatus: r.osk_status,
      diseaseCount: diseases.length,
      detailSynced: Boolean(r.detail_synced_at),
      isActive: r.is_active === 1,
    };
  });

  return {
    records,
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
): Promise<PersonalDetailResponse | null> {
  const row = await db
    .prepare(
      `SELECT
         pr.personal_id, pr.cid_masked, pr.cid_encrypted, pr.hospcode, u.name AS unit_name,
         pr.prefix, pr.first_name, pr.last_name, pr.sex,
         pr.birth_day, pr.birth_month, pr.birth_year_be, pr.telephone,
         pr.address, pr.moo, pr.soi, pr.road, pr.tambon, pr.amphoe, pr.changwat,
         pr.list_status, pr.doctor1_name, pr.doctor1_tel, pr.doctor1_cid_encrypted,
         pr.doctor2_name, pr.doctor2_tel, pr.doctor3_name, pr.doctor3_tel,
         pr.elderly_group, pr.osk_status, pr.diseases_json,
         pr.is_active, pr.list_synced_at, pr.detail_synced_at
       FROM personal_records pr
       LEFT JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = pr.hospcode AND u.active = 1
       WHERE pr.personal_id = ?`,
    )
    .bind(personalId)
    .first<PersonalDetailSqlRow>();

  if (!row) return null;

  const derivedKeys = await derivePersonalPiiKeys(piiKeyHex);
  const [cid, doctor1Cid] = await Promise.all([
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
    unitName: row.unit_name ?? '',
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

const CLINICAL_DISEASE_FIELDS = PERSONAL_DISEASE_FIELDS.filter((d) => d.name !== 'dise_no');

function percent1(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

interface PersonalAnalyticsTotalsSqlRow {
  active_total: number;
  detail_synced_total: number;
  detail_pending_total: number;
  elderly_social: number;
  elderly_home: number;
  elderly_bedridden: number;
  elderly_unspecified: number;
  osk_member: number;
  osk_non_member: number;
  with_chronic_disease: number;
  missing_doctor1: number;
  missing_doctor2: number;
  missing_doctor3: number;
  missing_any_doctor: number;
  [key: string]: number;
}

interface PersonalAnalyticsGroupSqlRow {
  group_key: string;
  group_label: string;
  total: number;
  elderly_social: number;
  elderly_home: number;
  elderly_bedridden: number;
  osk_member: number;
  with_chronic_disease: number;
  missing_doctor1: number;
  missing_doctor2: number;
  missing_doctor3: number;
  missing_any_doctor: number;
}

/**
 * Pure-SQL vulnerable-group & 3-doctor gap aggregation for `GET /api/personal/analytics`
 * (ADR-0013, Phase 4C). Strictly aggregates over detail-synced active rows
 * (`is_active = 1 AND detail_synced_at IS NOT NULL`) and returns ZERO PII.
 */
export async function queryPersonalAnalytics(db: D1Database): Promise<PersonalAnalyticsResponse> {
  const chronicDiseaseCondition = CLINICAL_DISEASE_FIELDS.map(
    () => 'instr(pr.diseases_json, ?) > 0',
  ).join(' OR ');
  const chronicDiseaseParams = CLINICAL_DISEASE_FIELDS.map((d) => JSON.stringify(d.label));

  const perDiseaseSelects = PERSONAL_DISEASE_FIELDS.map(
    (d) =>
      `COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND instr(pr.diseases_json, ?) > 0 THEN 1 ELSE 0 END), 0) AS ${d.name}_cnt`,
  ).join(',\n         ');
  const perDiseaseParams = PERSONAL_DISEASE_FIELDS.map((d) => JSON.stringify(d.label));

  const [totalsRes, byUnitRes, byTambonRes] = await db.batch([
    db
      .prepare(
        `SELECT
           COUNT(*) AS active_total,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS detail_synced_total,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NULL THEN 1 ELSE 0 END), 0) AS detail_pending_total,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.elderly_group = 'กลุ่มติดสังคม' THEN 1 ELSE 0 END), 0) AS elderly_social,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.elderly_group = 'กลุ่มติดบ้าน' THEN 1 ELSE 0 END), 0) AS elderly_home,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.elderly_group = 'กลุ่มติดเตียง' THEN 1 ELSE 0 END), 0) AS elderly_bedridden,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.elderly_group NOT IN ('กลุ่มติดสังคม', 'กลุ่มติดบ้าน', 'กลุ่มติดเตียง') THEN 1 ELSE 0 END), 0) AS elderly_unspecified,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.osk_status = 'เป็นสมาชิก' THEN 1 ELSE 0 END), 0) AS osk_member,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND pr.osk_status != 'เป็นสมาชิก' THEN 1 ELSE 0 END), 0) AS osk_non_member,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND (${chronicDiseaseCondition}) THEN 1 ELSE 0 END), 0) AS with_chronic_disease,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND trim(pr.doctor1_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor1,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND trim(pr.doctor2_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor2,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND trim(pr.doctor3_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor3,
           COALESCE(SUM(CASE WHEN pr.detail_synced_at IS NOT NULL AND (trim(pr.doctor1_name) = '' OR trim(pr.doctor2_name) = '' OR trim(pr.doctor3_name) = '') THEN 1 ELSE 0 END), 0) AS missing_any_doctor,
           ${perDiseaseSelects}
         FROM personal_records pr
         WHERE pr.is_active = 1`,
      )
      .bind(...chronicDiseaseParams, ...perDiseaseParams),
    db
      .prepare(
        `SELECT
           trim(pr.hospcode) AS group_key,
           COALESCE(u.name, '') AS group_label,
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดสังคม' THEN 1 ELSE 0 END), 0) AS elderly_social,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดบ้าน' THEN 1 ELSE 0 END), 0) AS elderly_home,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดเตียง' THEN 1 ELSE 0 END), 0) AS elderly_bedridden,
           COALESCE(SUM(CASE WHEN pr.osk_status = 'เป็นสมาชิก' THEN 1 ELSE 0 END), 0) AS osk_member,
           COALESCE(SUM(CASE WHEN (${chronicDiseaseCondition}) THEN 1 ELSE 0 END), 0) AS with_chronic_disease,
           COALESCE(SUM(CASE WHEN trim(pr.doctor1_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor1,
           COALESCE(SUM(CASE WHEN trim(pr.doctor2_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor2,
           COALESCE(SUM(CASE WHEN trim(pr.doctor3_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor3,
           COALESCE(SUM(CASE WHEN trim(pr.doctor1_name) = '' OR trim(pr.doctor2_name) = '' OR trim(pr.doctor3_name) = '' THEN 1 ELSE 0 END), 0) AS missing_any_doctor
         FROM personal_records pr
         LEFT JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = trim(pr.hospcode) AND u.active = 1
         WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL
         GROUP BY trim(pr.hospcode), u.name
         ORDER BY CASE WHEN trim(pr.hospcode) = '' THEN 1 ELSE 0 END, total DESC, trim(pr.hospcode) ASC`,
      )
      .bind(...chronicDiseaseParams),
    db
      .prepare(
        `SELECT
           trim(pr.tambon) AS group_key,
           trim(pr.tambon) AS group_label,
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดสังคม' THEN 1 ELSE 0 END), 0) AS elderly_social,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดบ้าน' THEN 1 ELSE 0 END), 0) AS elderly_home,
           COALESCE(SUM(CASE WHEN pr.elderly_group = 'กลุ่มติดเตียง' THEN 1 ELSE 0 END), 0) AS elderly_bedridden,
           COALESCE(SUM(CASE WHEN pr.osk_status = 'เป็นสมาชิก' THEN 1 ELSE 0 END), 0) AS osk_member,
           COALESCE(SUM(CASE WHEN (${chronicDiseaseCondition}) THEN 1 ELSE 0 END), 0) AS with_chronic_disease,
           COALESCE(SUM(CASE WHEN trim(pr.doctor1_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor1,
           COALESCE(SUM(CASE WHEN trim(pr.doctor2_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor2,
           COALESCE(SUM(CASE WHEN trim(pr.doctor3_name) = '' THEN 1 ELSE 0 END), 0) AS missing_doctor3,
           COALESCE(SUM(CASE WHEN trim(pr.doctor1_name) = '' OR trim(pr.doctor2_name) = '' OR trim(pr.doctor3_name) = '' THEN 1 ELSE 0 END), 0) AS missing_any_doctor
         FROM personal_records pr
         WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL
         GROUP BY trim(pr.tambon)
         ORDER BY CASE WHEN trim(pr.tambon) = '' THEN 1 ELSE 0 END, total DESC, trim(pr.tambon) ASC`,
      )
      .bind(...chronicDiseaseParams),
  ]);

  const totalsRow = (totalsRes?.results?.[0] ?? undefined) as
    PersonalAnalyticsTotalsSqlRow | undefined;
  const activeTotal = Number(totalsRow?.active_total) || 0;
  const detailSyncedTotal = Number(totalsRow?.detail_synced_total) || 0;
  const detailPendingTotal = Number(totalsRow?.detail_pending_total) || 0;

  const diseases: PersonalAnalyticsDiseaseRow[] = PERSONAL_DISEASE_FIELDS.map((field) => {
    const count = Number(totalsRow?.[`${field.name}_cnt`]) || 0;
    return {
      code: field.name,
      label: field.label,
      count,
      percent: percent1(count, detailSyncedTotal),
    };
  });

  const byUnit: PersonalAnalyticsGroupRow[] = (
    (byUnitRes?.results ?? []) as PersonalAnalyticsGroupSqlRow[]
  ).map((r) => {
    const rawCode = (r.group_key ?? '').trim();
    const isUnassigned = rawCode === '';
    return {
      key: isUnassigned ? UNASSIGNED_HOSPCODE_FILTER : rawCode,
      label: isUnassigned ? 'ยังไม่ระบุสังกัดหน่วยบริการ' : r.group_label?.trim() || rawCode,
      hospcode: rawCode,
      total: Number(r.total) || 0,
      elderlySocial: Number(r.elderly_social) || 0,
      elderlyHome: Number(r.elderly_home) || 0,
      elderlyBedridden: Number(r.elderly_bedridden) || 0,
      oskMember: Number(r.osk_member) || 0,
      withChronicDisease: Number(r.with_chronic_disease) || 0,
      missingDoctor1: Number(r.missing_doctor1) || 0,
      missingDoctor2: Number(r.missing_doctor2) || 0,
      missingDoctor3: Number(r.missing_doctor3) || 0,
      missingAnyDoctor: Number(r.missing_any_doctor) || 0,
      ...(isUnassigned ? { isUnassigned: true } : {}),
    };
  });

  const byTambon: PersonalAnalyticsGroupRow[] = (
    (byTambonRes?.results ?? []) as PersonalAnalyticsGroupSqlRow[]
  ).map((r) => {
    const rawTambon = (r.group_key ?? '').trim();
    const isUnassigned = rawTambon === '';
    return {
      key: rawTambon,
      label: isUnassigned ? 'ไม่ระบุตำบล' : rawTambon,
      total: Number(r.total) || 0,
      elderlySocial: Number(r.elderly_social) || 0,
      elderlyHome: Number(r.elderly_home) || 0,
      elderlyBedridden: Number(r.elderly_bedridden) || 0,
      oskMember: Number(r.osk_member) || 0,
      withChronicDisease: Number(r.with_chronic_disease) || 0,
      missingDoctor1: Number(r.missing_doctor1) || 0,
      missingDoctor2: Number(r.missing_doctor2) || 0,
      missingDoctor3: Number(r.missing_doctor3) || 0,
      missingAnyDoctor: Number(r.missing_any_doctor) || 0,
      ...(isUnassigned ? { isUnassigned: true } : {}),
    };
  });

  return {
    totals: {
      activeTotal,
      detailSyncedTotal,
      detailPendingTotal,
      detailCoveragePercent: percent1(detailSyncedTotal, activeTotal),
      elderlySocial: Number(totalsRow?.elderly_social) || 0,
      elderlyHome: Number(totalsRow?.elderly_home) || 0,
      elderlyBedridden: Number(totalsRow?.elderly_bedridden) || 0,
      elderlyUnspecified: Number(totalsRow?.elderly_unspecified) || 0,
      oskMember: Number(totalsRow?.osk_member) || 0,
      oskNonMember: Number(totalsRow?.osk_non_member) || 0,
      withChronicDisease: Number(totalsRow?.with_chronic_disease) || 0,
      missingDoctor1: Number(totalsRow?.missing_doctor1) || 0,
      missingDoctor2: Number(totalsRow?.missing_doctor2) || 0,
      missingDoctor3: Number(totalsRow?.missing_doctor3) || 0,
      missingAnyDoctor: Number(totalsRow?.missing_any_doctor) || 0,
    },
    diseases,
    byUnit,
    byTambon,
  };
}
