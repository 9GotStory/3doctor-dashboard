import {
  isDistrictRole,
  normalizeEmail,
  parseUnitCodes,
  type AdminAreasResponse,
  type AdminAuditLogsResponse,
  type AdminCreateUnitRequest,
  type AdminCreateUserRequest,
  type AdminOverviewResponse,
  type AdminSubdistrict,
  type AdminUnitAreaSummary,
  type AdminUnitItem,
  type AdminUnitsResponse,
  type AdminUnmappedHospcode,
  type AdminUpdateUnitRequest,
  type AdminUpdateUserRequest,
  type AdminUpdateVillageRequest,
  type AdminUserItem,
  type AdminUsersResponse,
  type AdminVillageItem,
  type Role,
} from '@shared/index';
import {
  computeCoveredTambonsForUnits,
  refreshActiveElderlyWaitUnitCodesForTambons,
  refreshActiveUnitDatasetsForUnitChange,
} from '../services/unit-resolution';

export const ADMIN_AUDIT_PAGE_SIZE = 50 as const;
const IN_CLAUSE_CHUNK_SIZE = 40 as const;

export type AdminRepoResult<T> =
  { ok: true; data: T } | { ok: false; status: 400 | 404 | 409; code: string; message: string };

interface SubdistrictSqlRow {
  code: string;
  name_th: string;
  name_en: string;
  postal_code: string;
}

interface UserSqlRow {
  email: string;
  role: Role;
  unit_code: string;
  tambon: string;
  active: number;
  notes: string;
  added_at: string;
  updated_at: string;
}

interface UnitSqlRow {
  code: string;
  name: string;
  tambon: string;
  subdistrict_code: string;
  hospcode9: string;
  legacy_5digit_code: string;
  service_type: string;
  notes: string;
  active: number;
  updated_at: string;
}

interface VillageSqlRow {
  code: string;
  village_code_8digit: string;
  subdistrict_code: string;
  tambon: string;
  village_no: number;
  name_th: string;
  unit_code: string;
  is_primary_location: number;
  households: number;
  notes: string;
  active: number;
  updated_at: string;
}

interface AuditLogSqlRow {
  id: number;
  timestamp_ict: string;
  email: string;
  scope: string;
  action: string;
  details: string;
  created_at: string;
}

function mapSubdistrict(row: SubdistrictSqlRow): AdminSubdistrict {
  return {
    code: row.code,
    nameTh: row.name_th,
    nameEn: row.name_en ?? '',
    postalCode: row.postal_code ?? '',
  };
}

function escapeSqlLike(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function isSqliteUniqueError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /UNIQUE constraint failed/i.test(msg);
}

async function queryUnmappedHospcodes(db: D1Database): Promise<AdminUnmappedHospcode[]> {
  try {
    const res = await db
      .prepare(
        `SELECT pr.hospcode AS hospcode, COUNT(*) AS citizen_count
         FROM personal_records pr
         LEFT JOIN units u ON u.hospcode9 = pr.hospcode AND u.active = 1
         WHERE pr.is_active = 1 AND pr.hospcode != '' AND u.code IS NULL
         GROUP BY pr.hospcode
         ORDER BY citizen_count DESC, pr.hospcode ASC
         LIMIT 50`,
      )
      .all<{ hospcode: string; citizen_count: number }>();

    return res.results.map((r) => ({
      hospcode: r.hospcode,
      citizenCount: Number(r.citizen_count) || 0,
    }));
  } catch {
    return [];
  }
}

export async function queryAdminOverview(db: D1Database): Promise<AdminOverviewResponse> {
  const [batchResults, unmappedHospcodes] = await Promise.all([
    db.batch([
      db.prepare(
        'SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active_cnt FROM users',
      ),
      db.prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active_cnt,
           COALESCE(SUM(CASE WHEN active = 1 AND hospcode9 != '' THEN 1 ELSE 0 END), 0) AS with_hosp9
         FROM units`,
      ),
      db.prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN active = 1 AND unit_code != '' THEN 1 ELSE 0 END), 0) AS mapped_cnt
         FROM villages`,
      ),
      db.prepare(
        "SELECT COUNT(*) AS recent_cnt FROM audit_log WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-7 days')",
      ),
    ]),
    queryUnmappedHospcodes(db),
  ]);

  const userStats = (batchResults[0]?.results?.[0] ?? undefined) as
    { total?: number; active_cnt?: number } | undefined;
  const unitStats = (batchResults[1]?.results?.[0] ?? undefined) as
    { total?: number; active_cnt?: number; with_hosp9?: number } | undefined;
  const villageStats = (batchResults[2]?.results?.[0] ?? undefined) as
    { total?: number; mapped_cnt?: number } | undefined;
  const auditStats = (batchResults[3]?.results?.[0] ?? undefined) as
    { recent_cnt?: number } | undefined;

  return {
    activeUsers: Number(userStats?.active_cnt) || 0,
    totalUsers: Number(userStats?.total) || 0,
    activeUnits: Number(unitStats?.active_cnt) || 0,
    totalUnits: Number(unitStats?.total) || 0,
    unitsWithHospcode9: Number(unitStats?.with_hosp9) || 0,
    mappedVillages: Number(villageStats?.mapped_cnt) || 0,
    totalVillages: Number(villageStats?.total) || 0,
    recentAuditCount: Number(auditStats?.recent_cnt) || 0,
    unmappedHospcodes,
  };
}

async function querySingleAdminUser(db: D1Database, email: string): Promise<AdminUserItem | null> {
  const row = await db
    .prepare(
      'SELECT email, role, unit_code, tambon, active, notes, added_at, updated_at FROM users WHERE email = ?',
    )
    .bind(email)
    .first<UserSqlRow>();
  if (!row) return null;

  const codes = parseUnitCodes(row.unit_code);
  const unitNameByCode = new Map<string, string>();
  if (codes.length > 0) {
    const placeholders = codes.map(() => '?').join(', ');
    const unitsRes = await db
      .prepare(`SELECT code, name FROM units WHERE code IN (${placeholders})`)
      .bind(...codes)
      .all<{ code: string; name: string }>();
    for (const u of unitsRes.results) {
      unitNameByCode.set(u.code, u.name);
    }
  }

  return {
    email: row.email,
    role: row.role,
    unitCode: row.unit_code ?? '',
    unitNames: codes.map((code) => unitNameByCode.get(code) ?? code),
    tambon: row.tambon ?? '',
    active: row.active === 1,
    notes: row.notes ?? '',
    addedAt: row.added_at ?? '',
    updatedAt: row.updated_at ?? '',
  };
}

export async function queryAdminUsers(db: D1Database): Promise<AdminUsersResponse> {
  const [usersRes, unitsRes] = await db.batch([
    db.prepare(
      `SELECT email, role, unit_code, tambon, active, notes, added_at, updated_at
       FROM users
       ORDER BY active DESC,
         CASE role
           WHEN 'SUPER_ADMIN' THEN 1
           WHEN 'ADMIN' THEN 2
           WHEN 'UNIT_ADMIN' THEN 3
           ELSE 4
         END,
         email ASC`,
    ),
    db.prepare('SELECT code, name FROM units'),
  ]);

  const unitNameByCode = new Map<string, string>();
  for (const u of (unitsRes?.results ?? []) as Array<{ code: string; name: string }>) {
    unitNameByCode.set(u.code, u.name);
  }

  const users: AdminUserItem[] = ((usersRes?.results ?? []) as UserSqlRow[]).map((row) => {
    const codes = parseUnitCodes(row.unit_code);
    return {
      email: row.email,
      role: row.role,
      unitCode: row.unit_code ?? '',
      unitNames: codes.map((code) => unitNameByCode.get(code) ?? code),
      tambon: row.tambon ?? '',
      active: row.active === 1,
      notes: row.notes ?? '',
      addedAt: row.added_at ?? '',
      updatedAt: row.updated_at ?? '',
    };
  });

  return { users };
}

async function validateActiveUnitCodes(
  db: D1Database,
  unitCodes: readonly string[],
): Promise<{ ok: true; codes: string[] } | { ok: false; message: string }> {
  const deduped = Array.from(new Set(unitCodes.map((c) => c.trim()).filter(Boolean)));
  if (deduped.length === 0) {
    return { ok: true, codes: [] };
  }
  const placeholders = deduped.map(() => '?').join(', ');
  const res = await db
    .prepare(`SELECT code FROM units WHERE active = 1 AND code IN (${placeholders})`)
    .bind(...deduped)
    .all<{ code: string }>();

  const found = new Set(res.results.map((r) => r.code));
  const missing = deduped.filter((c) => !found.has(c));
  if (missing.length > 0) {
    return {
      ok: false,
      message: `ไม่พบหน่วยบริการที่เปิดใช้งาน: ${missing.join(', ')}`,
    };
  }
  return { ok: true, codes: deduped };
}

export async function createAdminUser(
  db: D1Database,
  input: AdminCreateUserRequest,
): Promise<AdminRepoResult<AdminUserItem>> {
  const normalizedEmail = normalizeEmail(input.email);
  if (!normalizedEmail) {
    return { ok: false, status: 400, code: 'INVALID_EMAIL', message: 'รูปแบบอีเมลไม่ถูกต้อง' };
  }

  let unitCodeStr = '';
  let tambonStr = '';
  if (!isDistrictRole({ role: input.role })) {
    const validated = await validateActiveUnitCodes(db, input.unitCodes);
    if (!validated.ok) {
      return { ok: false, status: 400, code: 'INVALID_UNIT_CODES', message: validated.message };
    }
    if (validated.codes.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'UNIT_REQUIRED',
        message: 'บทบาท หัวหน้า / เจ้าหน้าที่ ต้องระบุหน่วยบริการที่รับผิดชอบอย่างน้อย 1 แห่ง',
      };
    }
    unitCodeStr = validated.codes.join(',');
    const coveredTambons = await computeCoveredTambonsForUnits(db, validated.codes);
    tambonStr = coveredTambons.join(',');
  }

  try {
    await db
      .prepare(
        `INSERT INTO users (email, tambon, role, active, unit_code, notes, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`,
      )
      .bind(
        normalizedEmail,
        tambonStr,
        input.role,
        input.active ? 1 : 0,
        unitCodeStr,
        input.notes.trim(),
      )
      .run();
  } catch (err) {
    if (isSqliteUniqueError(err)) {
      return {
        ok: false,
        status: 409,
        code: 'USER_ALREADY_EXISTS',
        message: `มีบัญชี ${normalizedEmail} ในระบบแล้ว`,
      };
    }
    throw err;
  }

  const created = await querySingleAdminUser(db, normalizedEmail);
  if (!created) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', message: 'ไม่พบบัญชีที่เพิ่งสร้าง' };
  }
  return { ok: true, data: created };
}

export async function updateAdminUser(
  db: D1Database,
  rawTargetEmail: string,
  input: AdminUpdateUserRequest,
  actorEmail: string,
): Promise<AdminRepoResult<AdminUserItem>> {
  const targetEmail = normalizeEmail(rawTargetEmail);
  if (!targetEmail) {
    return { ok: false, status: 400, code: 'INVALID_EMAIL', message: 'รูปแบบอีเมลไม่ถูกต้อง' };
  }

  const existing = await db
    .prepare(
      'SELECT email, role, unit_code, tambon, active, notes, added_at, updated_at FROM users WHERE email = ?',
    )
    .bind(targetEmail)
    .first<UserSqlRow>();

  if (!existing) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', message: 'ไม่พบบัญชีผู้ใช้งานนี้' };
  }

  const nextRole = input.role ?? existing.role;
  const nextActive = input.active !== undefined ? (input.active ? 1 : 0) : existing.active;
  const nextNotes = input.notes !== undefined ? input.notes.trim() : existing.notes;

  // Guardrail 1: Cannot change own role or deactivate self
  if (targetEmail === normalizeEmail(actorEmail)) {
    if (nextRole !== existing.role) {
      return {
        ok: false,
        status: 400,
        code: 'SELF_ROLE_CHANGE_FORBIDDEN',
        message: 'ไม่สามารถเปลี่ยนสิทธิ์ของบัญชีที่กำลังใช้งานอยู่ได้',
      };
    }
    if (nextActive === 0) {
      return {
        ok: false,
        status: 400,
        code: 'SELF_DEACTIVATE_FORBIDDEN',
        message: 'ไม่สามารถปิดการใช้งานบัญชีที่กำลังใช้งานอยู่ได้',
      };
    }
  }

  let nextUnitCode: string;
  let nextTambon: string;

  if (isDistrictRole({ role: nextRole })) {
    nextUnitCode = '';
    nextTambon = '';
  } else if (nextActive === 0 && input.unitCodes === undefined) {
    // Allow deactivating a user even if their previously assigned unit was already deactivated or unset
    nextUnitCode = existing.unit_code ?? '';
    nextTambon = existing.tambon ?? '';
  } else {
    const rawUnitCodes =
      input.unitCodes !== undefined ? input.unitCodes : parseUnitCodes(existing.unit_code);
    const validated = await validateActiveUnitCodes(db, rawUnitCodes);
    if (!validated.ok) {
      return { ok: false, status: 400, code: 'INVALID_UNIT_CODES', message: validated.message };
    }
    if (nextActive === 1 && validated.codes.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'UNIT_REQUIRED',
        message: 'บทบาท หัวหน้า / เจ้าหน้าที่ ต้องระบุหน่วยบริการที่รับผิดชอบอย่างน้อย 1 แห่ง',
      };
    }
    nextUnitCode = validated.codes.join(',');
    const coveredTambons = await computeCoveredTambonsForUnits(db, validated.codes);
    nextTambon = coveredTambons.join(',');
  }

  // Guardrail 2 (Atomic SQL): Cannot demote or deactivate the last active SUPER_ADMIN
  const updateStmt = db
    .prepare(
      `UPDATE users
       SET role = ?, unit_code = ?, tambon = ?, active = ?, notes = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE email = ?
         AND (
           NOT (role = 'SUPER_ADMIN' AND active = 1)
           OR (? = 'SUPER_ADMIN' AND ? = 1)
           OR (SELECT COUNT(*) FROM users WHERE role = 'SUPER_ADMIN' AND active = 1 AND email != ?) >= 1
         )`,
    )
    .bind(
      nextRole,
      nextUnitCode,
      nextTambon,
      nextActive,
      nextNotes,
      targetEmail,
      nextRole,
      nextActive,
      targetEmail,
    );

  const stmts: D1PreparedStatement[] = [updateStmt];

  // Immediate session revocation when deactivated (guarded by active = 0 on the row)
  if (nextActive === 0) {
    stmts.push(
      db
        .prepare(
          'DELETE FROM sessions WHERE user_email = ? AND EXISTS (SELECT 1 FROM users WHERE email = ? AND active = 0)',
        )
        .bind(targetEmail, targetEmail),
    );
  }

  const batchResults = await db.batch(stmts);
  const changes = Number(batchResults[0]?.meta?.changes ?? 0);
  if (changes === 0) {
    return {
      ok: false,
      status: 400,
      code: 'LAST_SUPER_ADMIN_FORBIDDEN',
      message: 'ไม่สามารถลดสิทธิ์หรือปิดการใช้งาน Super Admin คนสุดท้ายในระบบได้',
    };
  }

  const updated = await querySingleAdminUser(db, targetEmail);
  if (!updated) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', message: 'ไม่พบบัญชีผู้ใช้งานนี้' };
  }
  return { ok: true, data: updated };
}

async function queryAdminUnitsCore(db: D1Database): Promise<{
  units: AdminUnitItem[];
  subdistricts: AdminSubdistrict[];
}> {
  const [unitsRes, subdistrictsRes, villageCountsRes] = await db.batch([
    db.prepare(
      `SELECT code, name, tambon, subdistrict_code, hospcode9, legacy_5digit_code, service_type, notes, active, updated_at
       FROM units
       ORDER BY active DESC, tambon ASC, name ASC`,
    ),
    db.prepare('SELECT code, name_th, name_en, postal_code FROM subdistricts ORDER BY code ASC'),
    db.prepare(
      "SELECT unit_code, COUNT(*) AS cnt FROM villages WHERE active = 1 AND unit_code != '' GROUP BY unit_code",
    ),
  ]);

  const countByUnit = new Map<string, number>();
  for (const row of (villageCountsRes?.results ?? []) as Array<{
    unit_code: string;
    cnt: number;
  }>) {
    countByUnit.set(row.unit_code, Number(row.cnt) || 0);
  }

  const units: AdminUnitItem[] = ((unitsRes?.results ?? []) as UnitSqlRow[]).map((u) => ({
    code: u.code,
    name: u.name,
    tambon: u.tambon,
    subdistrictCode: u.subdistrict_code ?? '',
    hospcode9: u.hospcode9 ?? '',
    legacy5digitCode: u.legacy_5digit_code ?? '',
    serviceType: u.service_type ?? '',
    notes: u.notes ?? '',
    active: u.active === 1,
    villageCount: countByUnit.get(u.code) ?? 0,
    updatedAt: u.updated_at ?? '',
  }));

  return {
    units,
    subdistricts: ((subdistrictsRes?.results ?? []) as SubdistrictSqlRow[]).map(mapSubdistrict),
  };
}

async function querySingleAdminUnit(db: D1Database, code: string): Promise<AdminUnitItem | null> {
  const [unitRes, countRes] = await db.batch([
    db
      .prepare(
        `SELECT code, name, tambon, subdistrict_code, hospcode9, legacy_5digit_code, service_type, notes, active, updated_at
         FROM units WHERE code = ?`,
      )
      .bind(code),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM villages WHERE active = 1 AND unit_code = ?')
      .bind(code),
  ]);

  const u = (unitRes?.results?.[0] ?? undefined) as UnitSqlRow | undefined;
  if (!u) return null;
  const cnt = Number((countRes?.results?.[0] as { cnt?: number } | undefined)?.cnt) || 0;

  return {
    code: u.code,
    name: u.name,
    tambon: u.tambon,
    subdistrictCode: u.subdistrict_code ?? '',
    hospcode9: u.hospcode9 ?? '',
    legacy5digitCode: u.legacy_5digit_code ?? '',
    serviceType: u.service_type ?? '',
    notes: u.notes ?? '',
    active: u.active === 1,
    villageCount: cnt,
    updatedAt: u.updated_at ?? '',
  };
}

export async function queryAdminUnits(db: D1Database): Promise<AdminUnitsResponse> {
  const [{ units, subdistricts }, unmappedHospcodes] = await Promise.all([
    queryAdminUnitsCore(db),
    queryUnmappedHospcodes(db),
  ]);

  return { units, subdistricts, unmappedHospcodes };
}

/**
 * Syncs `users.tambon` for all `UNIT_ADMIN`/`STAFF` accounts referencing any of `affectedUnitCodes`
 * using 1 batched read + in-memory computation + 1 batched write (zero N+1 D1 queries).
 */
async function syncAffectedUsersTambons(db: D1Database, affectedUnitCodes: readonly string[]) {
  const affectedSet = new Set(affectedUnitCodes.filter(Boolean));
  if (affectedSet.size === 0) return;

  const [usersRes, unitsRes, villagesRes] = await db.batch([
    db.prepare(
      "SELECT email, unit_code, tambon FROM users WHERE role IN ('UNIT_ADMIN', 'STAFF') AND unit_code != ''",
    ),
    db.prepare("SELECT code, tambon FROM units WHERE active = 1 AND tambon != ''"),
    db.prepare(
      `SELECT v.unit_code, v.tambon
       FROM villages v
       INNER JOIN units u ON u.code = v.unit_code AND u.active = 1
       WHERE v.active = 1 AND v.unit_code != '' AND v.tambon != ''`,
    ),
  ]);

  const tambonsByUnit = new Map<string, Set<string>>();
  for (const u of (unitsRes?.results ?? []) as Array<{ code: string; tambon: string }>) {
    const set = tambonsByUnit.get(u.code) ?? new Set<string>();
    if (u.tambon?.trim()) set.add(u.tambon.trim());
    tambonsByUnit.set(u.code, set);
  }
  for (const v of (villagesRes?.results ?? []) as Array<{ unit_code: string; tambon: string }>) {
    const set = tambonsByUnit.get(v.unit_code) ?? new Set<string>();
    if (v.tambon?.trim()) set.add(v.tambon.trim());
    tambonsByUnit.set(v.unit_code, set);
  }

  const updateStmts: D1PreparedStatement[] = [];
  for (const u of (usersRes?.results ?? []) as Array<{
    email: string;
    unit_code: string;
    tambon: string;
  }>) {
    const codes = parseUnitCodes(u.unit_code);
    if (!codes.some((c) => affectedSet.has(c))) continue;

    const covered = new Set<string>();
    for (const c of codes) {
      const unitTambons = tambonsByUnit.get(c);
      if (unitTambons) {
        for (const t of unitTambons) covered.add(t);
      }
    }
    const nextTambon = Array.from(covered).sort().join(',');
    if (nextTambon !== (u.tambon ?? '')) {
      updateStmts.push(
        db
          .prepare(
            "UPDATE users SET tambon = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE email = ?",
          )
          .bind(nextTambon, u.email),
      );
    }
  }

  if (updateStmts.length > 0) {
    await db.batch(updateStmts);
  }
}

export async function createAdminUnit(
  db: D1Database,
  input: AdminCreateUnitRequest,
): Promise<AdminRepoResult<AdminUnitItem>> {
  const code = input.code.trim();
  const hospcode9 = (input.hospcode9 ?? '').trim().toUpperCase();

  const [existingUnit, subdistrict] = await db.batch([
    db.prepare('SELECT code FROM units WHERE code = ?').bind(code),
    db
      .prepare('SELECT code, name_th FROM subdistricts WHERE code = ?')
      .bind(input.subdistrictCode.trim()),
  ]);

  if ((existingUnit?.results?.length ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      code: 'UNIT_ALREADY_EXISTS',
      message: `มีรหัสหน่วยบริการ ${code} ในระบบแล้ว`,
    };
  }

  const sd = (subdistrict?.results?.[0] ?? undefined) as
    { code: string; name_th: string } | undefined;
  if (!sd) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_SUBDISTRICT',
      message: 'ไม่พบตำบลที่เลือกในระบบ',
    };
  }

  if (hospcode9 && input.active) {
    const dup = await db
      .prepare('SELECT code, name FROM units WHERE active = 1 AND hospcode9 = ?')
      .bind(hospcode9)
      .first<{ code: string; name: string }>();
    if (dup) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_HOSPCODE9',
        message: `รหัส 9 หลัก ${hospcode9} ถูกใช้งานโดย ${dup.name} (${dup.code}) อยู่แล้ว`,
      };
    }
  }

  try {
    await db
      .prepare(
        `INSERT INTO units (
           code, name, tambon, subdistrict_code, hospcode9, legacy_5digit_code, service_type, notes, active, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))`,
      )
      .bind(
        code,
        input.name.trim(),
        sd.name_th,
        sd.code,
        hospcode9,
        (input.legacy5digitCode ?? '').trim(),
        (input.serviceType ?? '').trim(),
        (input.notes ?? '').trim(),
        input.active ? 1 : 0,
      )
      .run();
  } catch (err) {
    if (isSqliteUniqueError(err)) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_UNIT_OR_HOSPCODE9',
        message: 'รหัสหน่วยบริการหรือรหัส 9 หลักซ้ำกับรายการที่เปิดใช้งานอยู่แล้ว',
      };
    }
    throw err;
  }

  await refreshActiveUnitDatasetsForUnitChange(db, code, input.name.trim(), input.active);

  const created = await querySingleAdminUnit(db, code);
  if (!created) {
    return { ok: false, status: 404, code: 'UNIT_NOT_FOUND', message: 'ไม่พบหน่วยบริการที่สร้าง' };
  }
  return { ok: true, data: created };
}

export async function updateAdminUnit(
  db: D1Database,
  rawCode: string,
  input: AdminUpdateUnitRequest,
): Promise<AdminRepoResult<AdminUnitItem>> {
  const code = rawCode.trim();
  const existing = await db
    .prepare(
      'SELECT code, name, tambon, subdistrict_code, hospcode9, legacy_5digit_code, service_type, notes, active, updated_at FROM units WHERE code = ?',
    )
    .bind(code)
    .first<UnitSqlRow>();

  if (!existing) {
    return { ok: false, status: 404, code: 'UNIT_NOT_FOUND', message: 'ไม่พบหน่วยบริการนี้' };
  }

  let nextTambon = existing.tambon;
  let nextSubdistrictCode = existing.subdistrict_code ?? '';
  if (input.subdistrictCode !== undefined) {
    const sd = await db
      .prepare('SELECT code, name_th FROM subdistricts WHERE code = ?')
      .bind(input.subdistrictCode.trim())
      .first<{ code: string; name_th: string }>();
    if (!sd) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SUBDISTRICT',
        message: 'ไม่พบตำบลที่เลือกในระบบ',
      };
    }
    nextSubdistrictCode = sd.code;
    nextTambon = sd.name_th;
  }

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  const nextHospcode9 =
    input.hospcode9 !== undefined ? input.hospcode9.trim().toUpperCase() : existing.hospcode9;
  const nextLegacy5 =
    input.legacy5digitCode !== undefined
      ? input.legacy5digitCode.trim()
      : existing.legacy_5digit_code;
  const nextServiceType =
    input.serviceType !== undefined ? input.serviceType.trim() : existing.service_type;
  const nextNotes = input.notes !== undefined ? input.notes.trim() : existing.notes;
  const nextActive = input.active !== undefined ? (input.active ? 1 : 0) : existing.active;

  if (nextHospcode9 && nextActive === 1) {
    const dup = await db
      .prepare('SELECT code, name FROM units WHERE active = 1 AND hospcode9 = ? AND code != ?')
      .bind(nextHospcode9, code)
      .first<{ code: string; name: string }>();
    if (dup) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_HOSPCODE9',
        message: `รหัส 9 หลัก ${nextHospcode9} ถูกใช้งานโดย ${dup.name} (${dup.code}) อยู่แล้ว`,
      };
    }
  }

  try {
    await db
      .prepare(
        `UPDATE units
         SET name = ?, tambon = ?, subdistrict_code = ?, hospcode9 = ?,
             legacy_5digit_code = ?, service_type = ?, notes = ?, active = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE code = ?`,
      )
      .bind(
        nextName,
        nextTambon,
        nextSubdistrictCode,
        nextHospcode9,
        nextLegacy5,
        nextServiceType,
        nextNotes,
        nextActive,
        code,
      )
      .run();
  } catch (err) {
    if (isSqliteUniqueError(err)) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_HOSPCODE9',
        message: `รหัส 9 หลัก ${nextHospcode9} ถูกใช้งานโดยหน่วยอื่นอยู่แล้ว`,
      };
    }
    throw err;
  }

  if (nextName !== existing.name || nextActive !== existing.active) {
    await refreshActiveUnitDatasetsForUnitChange(db, code, nextName, nextActive === 1);
  }
  if (nextTambon !== existing.tambon || nextActive !== existing.active) {
    await syncAffectedUsersTambons(db, [code]);
    if (nextActive !== existing.active) {
      const coveredTambons = await db
        .prepare('SELECT DISTINCT tambon FROM villages WHERE unit_code = ?')
        .bind(code)
        .all<{ tambon: string }>();
      await refreshActiveElderlyWaitUnitCodesForTambons(
        db,
        coveredTambons.results.map((r) => r.tambon),
      );
    }
  }

  const updated = await querySingleAdminUnit(db, code);
  if (!updated) {
    return { ok: false, status: 404, code: 'UNIT_NOT_FOUND', message: 'ไม่พบหน่วยบริการนี้' };
  }
  return { ok: true, data: updated };
}

export async function queryAdminAreas(db: D1Database): Promise<AdminAreasResponse> {
  const [{ units, subdistricts }, villagesRes] = await Promise.all([
    queryAdminUnitsCore(db),
    db
      .prepare(
        `SELECT code, village_code_8digit, subdistrict_code, tambon, village_no, name_th,
                unit_code, is_primary_location, households, notes, active, updated_at
         FROM villages
         ORDER BY subdistrict_code ASC, village_no ASC`,
      )
      .all<VillageSqlRow>(),
  ]);

  const unitByCode = new Map<string, AdminUnitItem>();
  for (const u of units) {
    unitByCode.set(u.code, u);
  }

  const villages: AdminVillageItem[] = villagesRes.results.map((v) => {
    const unit = v.unit_code ? unitByCode.get(v.unit_code) : undefined;
    return {
      code: v.code,
      villageCode8digit: v.village_code_8digit ?? '',
      subdistrictCode: v.subdistrict_code,
      tambon: v.tambon,
      villageNo: Number(v.village_no),
      nameTh: v.name_th,
      unitCode: v.unit_code ?? '',
      unitName: unit?.name ?? '',
      hospcode9: unit?.hospcode9 ?? '',
      isPrimaryLocation: v.is_primary_location === 1,
      households: Number(v.households) || 0,
      notes: v.notes ?? '',
      active: v.active === 1,
      updatedAt: v.updated_at ?? '',
    };
  });

  const villagesByUnit = new Map<string, Map<string, number[]>>();
  for (const v of villages) {
    if (!v.active || !v.unitCode) continue;
    let byTambon = villagesByUnit.get(v.unitCode);
    if (!byTambon) {
      byTambon = new Map<string, number[]>();
      villagesByUnit.set(v.unitCode, byTambon);
    }
    const list = byTambon.get(v.tambon) ?? [];
    list.push(v.villageNo);
    byTambon.set(v.tambon, list);
  }

  const unitSummaries: AdminUnitAreaSummary[] = units.map((u) => {
    const byTambon = villagesByUnit.get(u.code);
    const villageSummary = byTambon
      ? Array.from(byTambon.entries())
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([tambon, nos]) => ({
            tambon,
            villageNos: [...nos].sort((a, b) => a - b),
          }))
      : [];
    const villageCount = villageSummary.reduce((sum, item) => sum + item.villageNos.length, 0);
    return {
      unitCode: u.code,
      unitName: u.name,
      hospcode9: u.hospcode9,
      serviceType: u.serviceType,
      active: u.active,
      villageCount,
      tambons: villageSummary.map((s) => s.tambon),
      villageSummary,
    };
  });

  return { subdistricts, units, villages, unitSummaries };
}

export async function updateAdminVillage(
  db: D1Database,
  rawCode: string,
  input: AdminUpdateVillageRequest,
): Promise<AdminRepoResult<AdminVillageItem>> {
  const code = rawCode.trim();
  const existing = await db
    .prepare(
      `SELECT code, village_code_8digit, subdistrict_code, tambon, village_no, name_th,
              unit_code, is_primary_location, households, notes, active, updated_at
       FROM villages
       WHERE code = ?`,
    )
    .bind(code)
    .first<VillageSqlRow>();

  if (!existing) {
    return { ok: false, status: 404, code: 'VILLAGE_NOT_FOUND', message: 'ไม่พบข้อมูลหมู่บ้านนี้' };
  }

  let nextUnitCode = existing.unit_code ?? '';
  if (input.unitCode !== undefined) {
    const trimmedUnit = input.unitCode.trim();
    if (trimmedUnit) {
      const unitRow = await db
        .prepare('SELECT code FROM units WHERE code = ? AND active = 1')
        .bind(trimmedUnit)
        .first<{ code: string }>();
      if (!unitRow) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_UNIT_CODE',
          message: `ไม่พบหน่วยบริการที่เปิดใช้งานรหัส ${trimmedUnit}`,
        };
      }
    }
    nextUnitCode = trimmedUnit;
  }

  const nextPrimary =
    input.isPrimaryLocation !== undefined
      ? input.isPrimaryLocation
        ? 1
        : 0
      : existing.is_primary_location;
  const nextHouseholds =
    input.households !== undefined
      ? Math.max(0, Math.trunc(input.households))
      : existing.households;
  const nextNotes = input.notes !== undefined ? input.notes.trim() : existing.notes;
  const nextActive = input.active !== undefined ? (input.active ? 1 : 0) : existing.active;

  await db
    .prepare(
      `UPDATE villages
       SET unit_code = ?, is_primary_location = ?, households = ?, notes = ?, active = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE code = ?`,
    )
    .bind(nextUnitCode, nextPrimary, nextHouseholds, nextNotes, nextActive, code)
    .run();

  if (nextUnitCode !== existing.unit_code || nextActive !== existing.active) {
    await refreshActiveElderlyWaitUnitCodesForTambons(db, [existing.tambon]);
    await syncAffectedUsersTambons(db, [existing.unit_code, nextUnitCode]);
  }

  const [vRes, uRes] = await db.batch([
    db
      .prepare(
        `SELECT code, village_code_8digit, subdistrict_code, tambon, village_no, name_th,
                unit_code, is_primary_location, households, notes, active, updated_at
         FROM villages WHERE code = ?`,
      )
      .bind(code),
    nextUnitCode
      ? db.prepare('SELECT name, hospcode9 FROM units WHERE code = ?').bind(nextUnitCode)
      : db.prepare('SELECT NULL AS name, NULL AS hospcode9 WHERE 0'),
  ]);

  const v = (vRes?.results?.[0] ?? undefined) as VillageSqlRow | undefined;
  if (!v) {
    return { ok: false, status: 404, code: 'VILLAGE_NOT_FOUND', message: 'ไม่พบข้อมูลหมู่บ้านนี้' };
  }
  const u = (uRes?.results?.[0] ?? undefined) as { name?: string; hospcode9?: string } | undefined;

  return {
    ok: true,
    data: {
      code: v.code,
      villageCode8digit: v.village_code_8digit ?? '',
      subdistrictCode: v.subdistrict_code,
      tambon: v.tambon,
      villageNo: Number(v.village_no),
      nameTh: v.name_th,
      unitCode: v.unit_code ?? '',
      unitName: u?.name ?? '',
      hospcode9: u?.hospcode9 ?? '',
      isPrimaryLocation: v.is_primary_location === 1,
      households: Number(v.households) || 0,
      notes: v.notes ?? '',
      active: v.active === 1,
      updatedAt: v.updated_at ?? '',
    },
  };
}

export async function bulkAssignAdminVillages(
  db: D1Database,
  villageCodes: readonly string[],
  rawUnitCode: string,
): Promise<AdminRepoResult<{ updatedCount: number; unitCode: string }>> {
  const uniqueCodes = Array.from(new Set(villageCodes.map((c) => c.trim()).filter(Boolean)));
  if (uniqueCodes.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'VILLAGES_REQUIRED',
      message: 'กรุณาเลือกอย่างน้อย 1 หมู่บ้าน',
    };
  }

  const unitCode = rawUnitCode.trim();
  if (unitCode) {
    const unitRow = await db
      .prepare('SELECT code FROM units WHERE code = ? AND active = 1')
      .bind(unitCode)
      .first<{ code: string }>();
    if (!unitRow) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_UNIT_CODE',
        message: `ไม่พบหน่วยบริการที่เปิดใช้งานรหัส ${unitCode}`,
      };
    }
  }

  // Chunk IN-clauses to stay safely below D1's 100-bound-parameter ceiling
  const selectStmts: D1PreparedStatement[] = [];
  for (let i = 0; i < uniqueCodes.length; i += IN_CLAUSE_CHUNK_SIZE) {
    const slice = uniqueCodes.slice(i, i + IN_CLAUSE_CHUNK_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    selectStmts.push(
      db
        .prepare(
          `SELECT code, tambon, village_no, unit_code, active FROM villages WHERE code IN (${placeholders})`,
        )
        .bind(...slice),
    );
  }
  const selectResults = await db.batch(selectStmts);
  const existingRows: Array<{
    code: string;
    tambon: string;
    village_no: number;
    unit_code: string;
    active: number;
  }> = [];
  for (const res of selectResults) {
    for (const row of (res?.results ?? []) as typeof existingRows) {
      existingRows.push(row);
    }
  }

  if (existingRows.length === 0) {
    return {
      ok: false,
      status: 404,
      code: 'VILLAGE_NOT_FOUND',
      message: 'ไม่พบหมู่บ้านที่เลือก',
    };
  }

  const foundCodes = existingRows.map((v) => v.code);
  const updateStmts: D1PreparedStatement[] = [];
  for (let i = 0; i < foundCodes.length; i += IN_CLAUSE_CHUNK_SIZE) {
    const slice = foundCodes.slice(i, i + IN_CLAUSE_CHUNK_SIZE);
    const placeholders = slice.map(() => '?').join(', ');
    updateStmts.push(
      db
        .prepare(
          `UPDATE villages
           SET unit_code = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
           WHERE code IN (${placeholders}) AND unit_code != ?`,
        )
        .bind(unitCode, ...slice, unitCode),
    );
  }
  await db.batch(updateStmts);

  await refreshActiveElderlyWaitUnitCodesForTambons(
    db,
    existingRows.map((v) => v.tambon),
  );

  await syncAffectedUsersTambons(db, [...existingRows.map((v) => v.unit_code), unitCode]);

  return {
    ok: true,
    data: { updatedCount: existingRows.length, unitCode },
  };
}

export interface QueryAdminAuditLogsOptions {
  page: number;
  action?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Leave out sync rows (`RUN_FETCH`). Ignored when `action` is set. */
  hideSync?: boolean;
}

export async function queryAdminAuditLogs(
  db: D1Database,
  options: QueryAdminAuditLogsOptions,
): Promise<AdminAuditLogsResponse> {
  const whereClauses: string[] = [];
  const params: (string | number)[] = [];

  if (options.action?.trim()) {
    whereClauses.push('action = ?');
    params.push(options.action.trim());
  }
  if (options.search?.trim()) {
    const pattern = `%${escapeSqlLike(options.search.trim())}%`;
    whereClauses.push("(email LIKE ? ESCAPE '\\' OR details LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }
  if (options.dateFrom?.trim()) {
    whereClauses.push('substr(timestamp_ict, 1, 10) >= ?');
    params.push(options.dateFrom.trim());
  }
  if (options.dateTo?.trim()) {
    whereClauses.push('substr(timestamp_ict, 1, 10) <= ?');
    params.push(options.dateTo.trim());
  }

  const hideSync = Boolean(options.hideSync) && !options.action?.trim();
  const hiddenWhereSql = `WHERE ${[...whereClauses, "action = 'RUN_FETCH'"].join(' AND ')}`;
  if (hideSync) whereClauses.push("action != 'RUN_FETCH'");
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRes, actionsRes, hiddenRes] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS total FROM audit_log ${whereSql}`).bind(...params),
    db.prepare("SELECT DISTINCT action FROM audit_log WHERE action != '' ORDER BY action ASC"),
    ...(hideSync
      ? [db.prepare(`SELECT COUNT(*) AS hidden FROM audit_log ${hiddenWhereSql}`).bind(...params)]
      : []),
  ]);

  const total = Number((countRes?.results?.[0] as { total?: number } | undefined)?.total) || 0;
  const actions = ((actionsRes?.results ?? []) as Array<{ action: string }>).map((r) => r.action);
  const hiddenSyncCount =
    Number((hiddenRes?.results?.[0] as { hidden?: number } | undefined)?.hidden) || 0;

  if (total === 0) {
    return { records: [], total: 0, page: 1, pages: 0, actions, hiddenSyncCount };
  }

  const pages = Math.ceil(total / ADMIN_AUDIT_PAGE_SIZE);
  const safePage = Math.max(1, Math.min(Math.trunc(options.page) || 1, pages));
  const offset = (safePage - 1) * ADMIN_AUDIT_PAGE_SIZE;

  const rowsRes = await db
    .prepare(
      `SELECT id, timestamp_ict, email, scope, action, details, created_at
       FROM audit_log
       ${whereSql}
       ORDER BY id DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, ADMIN_AUDIT_PAGE_SIZE, offset)
    .all<AuditLogSqlRow>();

  return {
    records: rowsRes.results.map((r) => ({
      id: Number(r.id),
      timestampIct: r.timestamp_ict,
      email: r.email,
      scope: r.scope,
      action: r.action,
      details: r.details,
      createdAt: r.created_at,
    })),
    total,
    page: safePage,
    pages,
    actions,
    hiddenSyncCount,
  };
}
