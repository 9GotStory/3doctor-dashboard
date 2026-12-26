import {
  isDistrictRole,
  normalizeEmail,
  parseUnitCodes,
  type AdminAreasResponse,
  type AdminAuditLogsResponse,
  type AdminCreateUserRequest,
  type AdminOverviewResponse,
  type AdminSubdistrict,
  type AdminUnitAreaSummary,
  type AdminUnitItem,
  type AdminUpdateUserRequest,
  type AdminUserItem,
  type AdminUsersResponse,
  type AdminVillageItem,
  type Role,
} from '@shared/index';
import {
  computeCoveredTambonsForUnits,
  DISTRICT_OFFICE_SERVICE_TYPE,
  SQL_NOT_OFFICE,
} from '../services/unit-resolution';

export const ADMIN_AUDIT_PAGE_SIZE = 50 as const;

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
  hospcode9: string;
  service_type: string;
  active: number;
}

interface VillageSqlRow {
  code: string;
  village_code_8digit: string;
  tambon: string;
  village_no: number;
  name_th: string;
  unit_code: string;
  is_primary_location: number;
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

export async function queryAdminOverview(db: D1Database): Promise<AdminOverviewResponse> {
  const batchResults = await db.batch([
    db.prepare(
      'SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active_cnt FROM users',
    ),
    db.prepare(
      `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active_cnt,
           COALESCE(SUM(CASE WHEN active = 1 AND hospcode9 != '' THEN 1 ELSE 0 END), 0) AS with_hosp9
         FROM units u
         WHERE ${SQL_NOT_OFFICE}`,
    ),
    db.prepare(
      `SELECT
           COUNT(*) AS total,
           COUNT(u.code) AS mapped_cnt
         FROM villages v
         LEFT JOIN units u ON u.code = v.unit_code AND u.active = 1 AND ${SQL_NOT_OFFICE}
         WHERE v.active = 1`,
    ),
    db.prepare(
      "SELECT COUNT(*) AS recent_cnt FROM audit_log WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-7 days')",
    ),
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

/** The units an account may have: active, and never สสอ.สอง, which looks after nobody (#79). */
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
    .prepare(
      `SELECT u.code FROM units u WHERE u.active = 1 AND ${SQL_NOT_OFFICE} AND u.code IN (${placeholders})`,
    )
    .bind(...deduped)
    .all<{ code: string }>();

  const found = new Set(res.results.map((r) => r.code));
  const missing = deduped.filter((c) => !found.has(c));
  if (missing.length > 0) {
    return {
      ok: false,
      message: `ใช้หน่วยบริการรหัส ${missing.join(', ')} กับบัญชีไม่ได้`,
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

/** Subdistricts, service units and villages, as thaiphc has them (ADR-0023). */
export async function queryAdminAreas(db: D1Database): Promise<AdminAreasResponse> {
  const [subdistrictsRes, unitsRes, villagesRes] = await db.batch([
    db.prepare('SELECT code, name_th, name_en, postal_code FROM subdistricts ORDER BY code ASC'),
    db.prepare(
      `SELECT code, name, tambon, hospcode9, service_type, active
       FROM units
       ORDER BY active DESC, tambon ASC, name ASC`,
    ),
    db.prepare(
      `SELECT code, village_code_8digit, tambon, village_no, name_th, unit_code, is_primary_location
       FROM villages
       WHERE active = 1
       ORDER BY subdistrict_code ASC, village_no ASC`,
    ),
  ]);

  const units: AdminUnitItem[] = ((unitsRes?.results ?? []) as UnitSqlRow[]).map((u) => ({
    code: u.code,
    name: u.name,
    tambon: u.tambon,
    hospcode9: u.hospcode9,
    serviceType: u.service_type,
    active: u.active === 1,
  }));
  const villages: AdminVillageItem[] = ((villagesRes?.results ?? []) as VillageSqlRow[]).map(
    (v) => ({
      code: v.code,
      villageCode8digit: v.village_code_8digit,
      tambon: v.tambon,
      villageNo: v.village_no,
      nameTh: v.name_th,
      unitCode: v.unit_code,
      isPrimaryLocation: v.is_primary_location === 1,
    }),
  );

  // สสอ.สอง monitors the work and looks after no village
  const serviceUnits = units.filter((u) => u.serviceType !== DISTRICT_OFFICE_SERVICE_TYPE);
  const unitSummaries: AdminUnitAreaSummary[] = serviceUnits.map((u) => {
    const own = villages.filter((v) => v.unitCode === u.code);
    return {
      unitCode: u.code,
      active: u.active,
      villageCount: own.length,
      tambons: [...new Set(own.map((v) => v.tambon))].sort(),
    };
  });

  return {
    subdistricts: ((subdistrictsRes?.results ?? []) as SubdistrictSqlRow[]).map(mapSubdistrict),
    units,
    villages,
    unitSummaries,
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
