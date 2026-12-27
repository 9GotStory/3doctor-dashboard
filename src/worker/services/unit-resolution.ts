import {
  BIRTH_DATE_COLUMN,
  computeUserUnitScope,
  indexPeople,
  isDistrictRole,
  NO_TAMBON_SENTINEL,
  NO_UNIT_SENTINEL,
  personInTambon,
  readBirthDay,
  readBirthYear,
  readIdDigits,
  SHOWN_ID_COLUMN,
  toBirthDay,
  type DatasetModuleKey,
  type PersonIdentity,
  type Role,
  type SyncElderlyOkChunkRow,
  type SyncGenericChunkRow,
} from '@shared/index';

export interface ResolvedUserAccessScope {
  /** Allowed subdistricts (`[]` = unrestricted district-wide, `[NO_TAMBON_SENTINEL]` = fail-closed). */
  tambonScope: string[];
  /**
   * Allowed service unit codes:
   * - `null`: unrestricted district-wide (`SUPER_ADMIN`/`ADMIN`)
   * - `string[]`: strict service-unit filter (`[NO_UNIT_SENTINEL]` = fail-closed)
   */
  unitScope: string[] | null;
  /** Thai service unit names for UI badges (empty for district roles). */
  unitNames: string[];
}

/** `units.service_type` of สสอ.สอง, which monitors the work and is never a service-unit row (ADR-0016). */
export const DISTRICT_OFFICE_SERVICE_TYPE = 'สำนักงานสาธารณสุขอำเภอ';
const DISTRICT_HOSPITAL_SERVICE_TYPE = 'โรงพยาบาลชุมชน';
/** For joins on `units u` that decide which unit a person belongs to. */
export const SQL_NOT_OFFICE = `u.service_type != '${DISTRICT_OFFICE_SERVICE_TYPE}'`;

export interface NamedUnitRow {
  code: string;
  name: string;
  service_type: string;
  active: number;
}

/** Inactive units are included so an inactive district office is still recognised by its name. */
export const NAMED_UNITS_SQL = 'SELECT code, name, service_type, active FROM units';

/**
 * Finds the unit that takes over อสม. whose source record names the district office (#79).
 * `hospital` is `null` unless exactly one active district hospital exists (fail-closed).
 */
export function resolveDistrictOffice(units: readonly NamedUnitRow[]): {
  officeNames: Set<string>;
  hospital: NamedUnitRow | null;
} {
  const hospitals = units.filter(
    (u) => u.service_type === DISTRICT_HOSPITAL_SERVICE_TYPE && Number(u.active) === 1,
  );
  return {
    officeNames: new Set(
      units
        .filter((u) => u.service_type === DISTRICT_OFFICE_SERVICE_TYPE)
        .map((u) => u.name.trim()),
    ),
    hospital: hospitals.length === 1 ? (hospitals[0] ?? null) : null,
  };
}

/** Maps the unit name written in a source record to the `unit_code` that counts it. */
function buildCodeByUnitName(units: readonly NamedUnitRow[]): Map<string, string> {
  const { officeNames, hospital } = resolveDistrictOffice(units);
  const codeByName = new Map<string, string>();
  for (const u of units) {
    const name = u.name.trim();
    if (name && Number(u.active) === 1) codeByName.set(name, u.code);
  }
  for (const name of officeNames) codeByName.set(name, hospital?.code ?? '');
  return codeByName;
}

/**
 * Normalizes a raw Excel/JSON `หมู่ที่` value (e.g. `'04`, `04`, `4`, ` 12 `) into an integer `1..99`,
 * or returns `null` when missing/invalid.
 */
export function normalizeVillageNo(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/^'+/, '')
    .trim()
    .replace(/^0+(?=\d)/, '');
  if (!/^\d{1,2}$/.test(cleaned)) return null;
  const n = Number.parseInt(cleaned, 10);
  return n >= 1 && n <= 99 ? n : null;
}

/**
 * Resolves the effective access scope for an authenticated user (ADR-0009):
 * - `SUPER_ADMIN` / `ADMIN` -> unrestricted district-wide (`tambonScope: []`, `unitScope: null`).
 * - `UNIT_ADMIN` / `STAFF` -> strictly fail-closed via `computeUserUnitScope(user)`.
 *   Active assigned units resolve both their village-covered tambons and home tambons,
 *   while inactive units and the district office are strictly excluded. Unset `unit_code` fails
 *   closed (`0` rows).
 */
export async function resolveUserAccessScope(
  db: D1Database,
  user: { role: Role; tambon: string; unitCode?: string | null },
): Promise<ResolvedUserAccessScope> {
  if (isDistrictRole(user)) {
    return { tambonScope: [], unitScope: null, unitNames: [] };
  }

  const assignedCodes = computeUserUnitScope(user);
  if (assignedCodes.length === 0 || assignedCodes.includes(NO_UNIT_SENTINEL)) {
    return {
      tambonScope: [NO_TAMBON_SENTINEL],
      unitScope: [NO_UNIT_SENTINEL],
      unitNames: [],
    };
  }

  const placeholders = assignedCodes.map(() => '?').join(', ');
  const [unitsRes, villagesRes] = await db.batch([
    db
      .prepare(
        `SELECT u.code, u.name, u.tambon
         FROM units u
         WHERE u.active = 1 AND ${SQL_NOT_OFFICE} AND u.code IN (${placeholders})
         ORDER BY u.name ASC`,
      )
      .bind(...assignedCodes),
    db
      .prepare(
        `SELECT DISTINCT v.tambon
         FROM villages v
         INNER JOIN units u ON u.code = v.unit_code AND u.active = 1
         WHERE v.active = 1 AND v.unit_code IN (${placeholders}) AND v.tambon != ''
         ORDER BY v.tambon ASC`,
      )
      .bind(...assignedCodes),
  ]);

  const activeUnits = (unitsRes?.results ?? []) as Array<{
    code: string;
    name: string;
    tambon: string;
  }>;

  if (activeUnits.length === 0) {
    return {
      tambonScope: [NO_TAMBON_SENTINEL],
      unitScope: [NO_UNIT_SENTINEL],
      unitNames: [],
    };
  }

  // Union active village tambons + active unit home tambons so multi-unit users with
  // a newly added 0-village unit still see that unit's NCDS/CARB records.
  // Row-level isolation is strictly enforced by `unit_code IN (activeUnitCodes)`.
  const tambonSet = new Set<string>();
  for (const r of (villagesRes?.results ?? []) as Array<{ tambon: string }>) {
    const t = r.tambon.trim();
    if (t) tambonSet.add(t);
  }
  for (const u of activeUnits) {
    const t = u.tambon.trim();
    if (t) tambonSet.add(t);
  }

  const tambonScope = tambonSet.size > 0 ? Array.from(tambonSet).sort() : [NO_TAMBON_SENTINEL];
  return {
    tambonScope,
    unitScope: activeUnits.map((u) => u.code),
    unitNames: activeUnits.map((u) => u.name),
  };
}

/** Whether one service unit may be shown to a reader. The district office is not one (ADR-0016). */
export async function isServiceUnitInScope(
  db: D1Database,
  unitCode: string,
  { unitScope }: ResolvedUserAccessScope,
): Promise<boolean> {
  if (unitCode === NO_UNIT_SENTINEL) return false;
  if (unitScope !== null) return unitScope.includes(unitCode);
  const unit = await db
    .prepare(`SELECT 1 FROM units u WHERE u.code = ? AND ${SQL_NOT_OFFICE}`)
    .bind(unitCode)
    .first();
  return unit !== null;
}

/**
 * Resolves active Thai service unit names for `/api/auth/me` and `/api/auth/exchange`.
 */
export async function lookupActiveUnitNames(
  db: D1Database,
  rawUnitCodes: string | null | undefined,
): Promise<string[]> {
  const codes = computeUserUnitScope({ role: 'STAFF', unitCode: rawUnitCodes });
  if (codes.length === 0 || codes.includes(NO_UNIT_SENTINEL)) return [];
  const placeholders = codes.map(() => '?').join(', ');
  const rows = await db
    .prepare(
      `SELECT name FROM units WHERE active = 1 AND code IN (${placeholders}) ORDER BY name ASC`,
    )
    .bind(...codes)
    .all<{ name: string }>();
  return rows.results.map((r) => r.name);
}

/**
 * Computes the canonical sorted tambons covered by a set of active unit codes
 * (for keeping `users.tambon` synced whenever `users.unit_code` is edited in `/admin`).
 */
export async function computeCoveredTambonsForUnits(
  db: D1Database,
  unitCodes: readonly string[],
): Promise<string[]> {
  if (unitCodes.length === 0) return [];
  const placeholders = unitCodes.map(() => '?').join(', ');
  const [villageRows, unitRows] = await db.batch([
    db
      .prepare(
        `SELECT DISTINCT v.tambon
         FROM villages v
         INNER JOIN units u ON u.code = v.unit_code AND u.active = 1
         WHERE v.active = 1 AND v.unit_code IN (${placeholders}) AND v.tambon != ''
         ORDER BY v.tambon ASC`,
      )
      .bind(...unitCodes),
    db
      .prepare(
        `SELECT DISTINCT tambon
         FROM units
         WHERE active = 1 AND code IN (${placeholders}) AND tambon != ''
         ORDER BY tambon ASC`,
      )
      .bind(...unitCodes),
  ]);

  const set = new Set<string>();
  for (const r of (villageRows?.results ?? []) as Array<{ tambon: string }>) {
    if (r.tambon?.trim()) set.add(r.tambon.trim());
  }
  for (const r of (unitRows?.results ?? []) as Array<{ tambon: string }>) {
    if (r.tambon?.trim()) set.add(r.tambon.trim());
  }
  return Array.from(set).sort();
}

export interface ChunkUnitResolvers {
  resolveGeneric: (row: SyncGenericChunkRow) => string;
  resolveElderlyOk: (row: SyncElderlyOkChunkRow) => string;
}

function normalizePersonKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

const THAI_PERSON_PREFIX_RE = /^(?:นางสาว|เด็กชาย|เด็กหญิง|นาย|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.)\s*/;

function stripThaiPersonPrefix(normalizedName: string): string {
  const stripped = normalizedName.replace(THAI_PERSON_PREFIX_RE, '').trim();
  return stripped && stripped !== normalizedName ? stripped : '';
}

interface VillageUnitRow {
  tambon: string;
  village_no: number;
  unit_code: string;
}

/** The active villages that an active service unit looks after. */
const VILLAGE_UNITS_SQL = `SELECT v.tambon, v.village_no, v.unit_code
  FROM villages v
  INNER JOIN units u ON u.code = v.unit_code AND u.active = 1 AND ${SQL_NOT_OFFICE}
  WHERE v.active = 1 AND v.unit_code != '' AND trim(v.tambon) != ''`;

/**
 * Finds the unit of the village that a row of either elderly list names by its tambon and
 * `หมู่ที่`. Blank when the row names no village, or one without a service unit.
 */
function indexVillageUnits(
  villages: readonly VillageUnitRow[],
): (tambon: string, villageNo: unknown) => string {
  const codeByVillage = new Map(
    villages.map((v) => [`${v.tambon.trim()}|${Number(v.village_no)}`, v.unit_code]),
  );
  return (tambon, villageNo) =>
    codeByVillage.get(`${tambon.trim()}|${normalizeVillageNo(villageNo)}`) ?? '';
}

/** What a registry row `pr` is matched by. */
export const SQL_REGISTRY_PERSON = `pr.tambon, pr.first_name || pr.last_name AS name,
  pr.cid_masked, pr.birth_day, pr.birth_month, pr.birth_year_be`;

export interface RegistryPersonRow {
  tambon: string;
  name: string;
  cid_masked: string;
  birth_day: string;
  birth_month: string;
  birth_year_be: string;
}

export const readRegistryPerson = (row: RegistryPersonRow): PersonIdentity => ({
  tambon: row.tambon,
  name: row.name,
  idDigits: readIdDigits(row.cid_masked),
  birthYear: readBirthYear(row.birth_year_be),
  birthDay: toBirthDay(row.birth_day, row.birth_month),
});

/** `personInTambon` of a registry row `pr`. The characters are tab and no-break space. */
const SQL_PERSON_IN_TAMBON = `trim(pr.tambon) || '|' || replace(replace(replace(
  pr.first_name || pr.last_name, ' ', ''), char(9), ''), char(160), '')`;

/**
 * Finds the unit that looks after the village of a screened person in the registry. Where more than
 * one entry fits, their units must be the same: it is then the unit of either person (ADR-0023).
 */
async function loadUnitsByPerson(
  db: D1Database,
  rows: readonly SyncElderlyOkChunkRow[],
  latestBirthYear: number,
  unitOfVillage: ReturnType<typeof indexVillageUnits>,
): Promise<(row: SyncElderlyOkChunkRow) => string> {
  if (rows.length === 0) return () => '';
  // The names only narrow what is read. `indexPeople` decides who is the same person
  const { results } = await db
    .prepare(
      `SELECT ${SQL_REGISTRY_PERSON}, CAST(pr.moo AS INTEGER) AS village_no
       FROM personal_records pr
       WHERE pr.is_active = 1
         AND ${SQL_PERSON_IN_TAMBON} IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(rows.map((row) => personInTambon(row.tambon, row.full_name))))
    .all<RegistryPersonRow & { village_no: number }>();
  const findInRegistry = indexPeople(
    results.map((row) => ({
      ...readRegistryPerson(row),
      unitCode: unitOfVillage(row.tambon, row.village_no),
    })),
  );
  return (row) => {
    const entries = findInRegistry({
      tambon: row.tambon,
      name: row.full_name,
      idDigits: readIdDigits(row.record?.[SHOWN_ID_COLUMN]),
      birthYear: readBirthYear(row.birth_year_be, latestBirthYear),
      birthDay: readBirthDay(row.record?.[BIRTH_DATE_COLUMN]),
    });
    const [unitCode = '', ...others] = new Set(entries.map((entry) => entry.unitCode));
    return others.length === 0 ? unitCode : '';
  };
}

/**
 * Builds an O(1) in-memory `unit_code` resolver for a single sync chunk so `unit_code`
 * is written inline during `INSERT OR REPLACE` (strictly 1 D1 row write per dataset row).
 * Uses SQLite `json_extract` to avoid parsing full JSON blobs inside Workers Free (`10ms` CPU).
 * `screenedRows` are the rows of an `ELDERLY_OK` chunk, whose people are looked up beforehand.
 */
export async function buildUnitResolverForChunk(
  db: D1Database,
  budgetYear: string,
  moduleKey: DatasetModuleKey,
  screenedRows: readonly SyncElderlyOkChunkRow[],
): Promise<ChunkUnitResolvers> {
  if (moduleKey === 'NCDS' || moduleKey === 'CARB') {
    const units = await db.prepare(NAMED_UNITS_SQL).all<NamedUnitRow>();
    const codeByName = buildCodeByUnitName(units.results);

    return {
      resolveGeneric: (row) => {
        const rawUnit = row.record['สังกัดหน่วยบริการ'];
        if (typeof rawUnit !== 'string') return '';
        return codeByName.get(rawUnit.trim()) ?? '';
      },
      resolveElderlyOk: () => '',
    };
  }

  if (moduleKey === 'ELDERLY_WAIT') {
    const villages = await db.prepare(VILLAGE_UNITS_SQL).all<VillageUnitRow>();
    const unitOfVillage = indexVillageUnits(villages.results);

    return {
      resolveGeneric: (row) => unitOfVillage(row.tambon, row.record?.['หมู่ที่']),
      resolveElderlyOk: () => '',
    };
  }

  // ELDERLY_OK: resolve via (tambon, screener) -> NCDS active อสม. unit_code,
  // then district-unique screener -> NCDS unit_code,
  // then personal_records (doctor1_name + hospcode -> units.hospcode9) fail-closed fallback (ADR-0013),
  // then the village in the file (ADR-0027),
  // then the village of the screened person in personal_records (ADR-0023, ADR-0029),
  // then sole-unit tambon fallback, else '' (fail-closed).
  const [ncdsMeta, unitsRes, villagesRes, personalDoctorsRes] = await db.batch([
    db
      .prepare(
        `SELECT budget_year, active_run_id
         FROM sync_meta
         WHERE module_key = 'NCDS' AND active_run_id IS NOT NULL
         ORDER BY CASE WHEN budget_year = ? THEN 0 ELSE 1 END, CAST(budget_year AS INTEGER) DESC
         LIMIT 1`,
      )
      .bind(budgetYear),
    db.prepare(NAMED_UNITS_SQL),
    db.prepare(VILLAGE_UNITS_SQL),
    db.prepare(
      `SELECT DISTINCT pr.tambon, pr.doctor1_name, u.code AS unit_code
       FROM personal_records pr
       INNER JOIN units u ON u.hospcode9 != '' AND u.hospcode9 = pr.hospcode AND u.active = 1 AND ${SQL_NOT_OFFICE}
       WHERE pr.is_active = 1
         AND pr.hospcode != ''
         AND pr.detail_synced_at IS NOT NULL
         AND trim(pr.doctor1_name) != ''`,
    ),
  ]);

  const namedUnits = (unitsRes?.results ?? []) as NamedUnitRow[];
  const codeByUnitName = buildCodeByUnitName(namedUnits);
  const officeCodes = new Set(
    namedUnits.filter((u) => u.service_type === DISTRICT_OFFICE_SERVICE_TYPE).map((u) => u.code),
  );

  const villages = (villagesRes?.results ?? []) as VillageUnitRow[];
  const unitOfVillage = indexVillageUnits(villages);
  const unitsByTambon = new Map<string, Set<string>>();
  for (const v of villages) {
    const tambon = v.tambon.trim();
    unitsByTambon.set(tambon, (unitsByTambon.get(tambon) ?? new Set()).add(v.unit_code));
  }
  const soleUnitOf = (tambon: string): string => {
    const [unitCode = '', ...others] = unitsByTambon.get(tambon.trim()) ?? [];
    return others.length === 0 ? unitCode : '';
  };

  type NameLookupResult =
    { status: 'matched'; unitCode: string } | { status: 'ambiguous' } | { status: 'not_found' };

  const createFailClosedNameIndex = () => {
    const byTambonName = new Map<string, string>();
    const byDistrictName = new Map<string, string>();
    const ambiguousNames = new Set<string>();

    const register = (tambon: string, candidateName: string, unitCode: string) => {
      const key = normalizePersonKey(candidateName);
      if (!key || !unitCode) return;

      if (tambon) {
        const tbKey = `${tambon}|${key}`;
        const existingTb = byTambonName.get(tbKey);
        if (existingTb === undefined) {
          byTambonName.set(tbKey, unitCode);
        } else if (existingTb !== unitCode) {
          byTambonName.set(tbKey, '');
        }
      }

      if (!ambiguousNames.has(key)) {
        const existing = byDistrictName.get(key);
        if (existing === undefined) {
          byDistrictName.set(key, unitCode);
        } else if (existing !== unitCode) {
          byDistrictName.delete(key);
          ambiguousNames.add(key);
        }
      }
    };

    const lookup = (tambon: string, name: string): NameLookupResult => {
      if (!name) return { status: 'not_found' };
      if (tambon) {
        const tbKey = `${tambon}|${name}`;
        if (byTambonName.has(tbKey)) {
          const tbMatch = byTambonName.get(tbKey);
          return tbMatch ? { status: 'matched', unitCode: tbMatch } : { status: 'ambiguous' };
        }
      }
      if (ambiguousNames.has(name)) {
        return { status: 'ambiguous' };
      }
      const districtMatch = byDistrictName.get(name);
      return districtMatch
        ? { status: 'matched', unitCode: districtMatch }
        : { status: 'not_found' };
    };

    return { register, lookup };
  };

  const ncdsIndex = createFailClosedNameIndex();
  const personalIndex = createFailClosedNameIndex();

  const activeNcds = (ncdsMeta?.results?.[0] ?? undefined) as
    { budget_year: string; active_run_id: string } | undefined;

  if (activeNcds?.active_run_id) {
    const ncdsRows = await db
      .prepare(
        `SELECT
           tambon,
           unit_code,
           json_extract(record_json, '$."สังกัดหน่วยบริการ"') AS unit_name,
           json_extract(record_json, '$."คำนำหน้า"') AS prefix,
           json_extract(record_json, '$."ชื่อ-นามสกุล"') AS full_name
         FROM ncds_records
         WHERE budget_year = ? AND sync_run_id = ?`,
      )
      .bind(activeNcds.budget_year, activeNcds.active_run_id)
      .all<{
        tambon: string;
        unit_code: string;
        unit_name: string | null;
        prefix: string | null;
        full_name: string | null;
      }>();

    for (const row of ncdsRows.results) {
      const rawUnitName = typeof row.unit_name === 'string' ? row.unit_name.trim() : '';
      const storedCode = officeCodes.has(row.unit_code) ? '' : row.unit_code;
      const unitCode = storedCode || codeByUnitName.get(rawUnitName) || '';
      if (!unitCode) continue;

      const tambon = row.tambon.trim();
      const prefix = normalizePersonKey(row.prefix);
      const fullName = normalizePersonKey(row.full_name);
      if (!fullName) continue;

      ncdsIndex.register(tambon, fullName, unitCode);
      if (prefix) {
        ncdsIndex.register(tambon, `${prefix}${fullName}`, unitCode);
        ncdsIndex.register(tambon, `${prefix} ${fullName}`, unitCode);
      }
    }
  }

  for (const row of (personalDoctorsRes?.results ?? []) as Array<{
    tambon: string;
    doctor1_name: string;
    unit_code: string;
  }>) {
    const unitCode = row.unit_code?.trim() ?? '';
    const tambon = row.tambon?.trim() ?? '';
    const doctor1 = normalizePersonKey(row.doctor1_name);
    if (!unitCode || !doctor1) continue;

    personalIndex.register(tambon, doctor1, unitCode);
    const stripped = stripThaiPersonPrefix(doctor1);
    if (stripped) {
      personalIndex.register(tambon, stripped, unitCode);
    }
  }

  const lookupScreener = (row: SyncElderlyOkChunkRow): NameLookupResult => {
    const tambon = row.tambon.trim();
    const screener = normalizePersonKey(row.screener);
    if (!screener) return { status: 'not_found' };

    // A screener known in two units by NCDs stays ambiguous: the registry may hold only one of them
    const inNcds = ncdsIndex.lookup(tambon, screener);
    if (inNcds.status !== 'not_found') return inNcds;

    const inRegistry = personalIndex.lookup(tambon, screener);
    const stripped = stripThaiPersonPrefix(screener);
    return inRegistry.status === 'not_found' && stripped
      ? personalIndex.lookup(tambon, stripped)
      : inRegistry;
  };

  /** From what the file itself says: the screener, then the village. */
  const unitFromFile = (row: SyncElderlyOkChunkRow): string => {
    const screener = lookupScreener(row);
    return screener.status === 'matched'
      ? screener.unitCode
      : unitOfVillage(row.tambon, row.record?.['หมู่ที่']);
  };

  const unitFromRegistry = await loadUnitsByPerson(
    db,
    screenedRows.filter((row) => unitFromFile(row) === ''),
    Number(budgetYear) - 1,
    unitOfVillage,
  );

  return {
    resolveGeneric: () => '',
    resolveElderlyOk: (row) => {
      const unitCode = unitFromFile(row) || unitFromRegistry(row);
      if (unitCode) return unitCode;

      // The only unit of a tambon would be a guess for a screener who works in two units
      if (lookupScreener(row).status === 'ambiguous') return '';
      return soleUnitOf(row.tambon);
    },
  };
}
