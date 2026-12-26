import {
  AGED60_WITHOUT_GROUP_FILTER,
  computeCidHmac,
  EARLIEST_BIRTH_YEAR,
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  isValidPersonalPiiKey,
  normalizeThaiCid,
  PERSONAL_AGE_BANDS,
  PLACEHOLDER_HOUSE_NUMBERS,
  type PersonalAgeBand,
  type PersonalDoctorGapFilter,
} from '@shared/index';
import { computeOpaqueKey, importOpaqueKeySecret } from '../lib/opaque-key';
import { parseSyncDateTime, thaiCalendarYear } from '../lib/thai-datetime';
import { SQL_VILLAGE_NO, type RegistryUnits } from './personal-units';

export interface PersonalListFilters {
  page: number;
  /** A `RegistryUnit.key`, or `UNASSIGNED_HOSPCODE_FILTER`. */
  hospcode?: string;
  tambon?: string;
  village?: { tambon: string; villageNo: number } | null;
  status?: string;
  ageBand?: PersonalAgeBand | null;
  /** A group of the source, or one of the two filters of `personal-registry.ts`. */
  elderlyGroup?: string | null;
  oskStatus?: string;
  disease?: string;
  doctorGap?: PersonalDoctorGapFilter | null;
  livingAlone?: boolean;
  homeWithoutOsk?: boolean;
  noPhone?: boolean;
  noHospcode?: boolean;
  /** Made by `computeVolunteerKey`. */
  volunteer?: string;
  detailState?: 'all' | 'synced' | 'pending';
  activeState?: 'active' | 'inactive' | 'all';
  search?: string;
}

interface Condition {
  sql: string;
  params?: (string | number)[];
}

const SQL_BIRTH_YEAR = 'CAST(pr.birth_year_be AS INTEGER)';

export const SQL_HOMEBOUND_OR_BEDRIDDEN = "pr.elderly_group IN ('กลุ่มติดบ้าน', 'กลุ่มติดเตียง')";
const SQL_WITHOUT_GROUP = "pr.elderly_group NOT IN ('กลุ่มติดสังคม', 'กลุ่มติดบ้าน', 'กลุ่มติดเตียง')";

/** Ten digits that start with 0. Hyphens and spaces between them do not count. */
export const SQL_USABLE_PHONE = `replace(replace(pr.telephone, '-', ''), ' ', '') GLOB '0${'[0-9]'.repeat(9)}'`;

export const SQL_OSK_MEMBER = "pr.osk_status = 'เป็นสมาชิก'";

const SQL_HOUSEHOLD = `pr.tambon, ${SQL_VILLAGE_NO}, trim(pr.address)`;
export const SQL_HAS_HOUSEHOLD = `pr.is_active = 1 AND ${SQL_VILLAGE_NO} > 0 AND trim(pr.address) NOT IN ('', ${PLACEHOLDER_HOUSE_NUMBERS.map((n) => `'${n}'`).join(', ')})`;

/**
 * People whose household as a whole meets `having`. Active people make it up, also those whose
 * details wait for a refresh: they keep the address they had, and leaving them out would make the
 * others look alone.
 */
const inHouseholds = (having: string): Condition => ({
  sql: `${SQL_HAS_HOUSEHOLD} AND (${SQL_HOUSEHOLD}) IN (
    SELECT ${SQL_HOUSEHOLD} FROM personal_records pr
    WHERE ${SQL_HAS_HOUSEHOLD}
    GROUP BY 1, 2, 3
    HAVING ${having}
  )`,
});

const LIVING_ALONE = inHouseholds('COUNT(*) = 1');
const HOME_WITHOUT_OSK = inHouseholds(
  `SUM(${SQL_HOMEBOUND_OR_BEDRIDDEN}) > 0 AND SUM(${SQL_OSK_MEMBER}) = 0`,
);

/** People for whom a doctor is not recorded. */
export const DOCTOR_GAPS: Record<PersonalDoctorGapFilter, string> = {
  missing_doctor1: "trim(pr.doctor1_name) = ''",
  missing_doctor2: "trim(pr.doctor2_name) = ''",
  missing_doctor3: "trim(pr.doctor3_name) = ''",
  missing_any:
    "(trim(pr.doctor1_name) = '' OR trim(pr.doctor2_name) = '' OR trim(pr.doctor3_name) = '')",
};

/** The columns that search text is looked up in. */
const SEARCH_COLUMNS = [
  'pr.first_name',
  'pr.last_name',
  "(pr.first_name || ' ' || pr.last_name)",
  'pr.hospcode',
  'pr.moo',
  'pr.tambon',
  'pr.doctor1_name',
  'pr.doctor2_name',
  'pr.doctor3_name',
];

/** The year (พ.ศ.) that ages are counted in: that of the latest list sync (ADR-0021). */
export async function queryRegistryAgeYear(db: D1Database, nowMs: number): Promise<number> {
  const meta = await db
    .prepare('SELECT last_list_sync_at FROM personal_sync_meta WHERE id = 1')
    .first<{ last_list_sync_at: string }>();
  return thaiCalendarYear(parseSyncDateTime(meta?.last_list_sync_at ?? '') ?? nowMs);
}

function agedBetween(ageYear: number, from: number, to: number | null): Condition {
  return {
    sql: `${SQL_BIRTH_YEAR} BETWEEN ? AND ?`,
    params: [to === null ? EARLIEST_BIRTH_YEAR : ageYear - to, ageYear - from],
  };
}

function inElderlyGroup(group: string, ageYear: number): Condition {
  if (group === HOMEBOUND_OR_BEDRIDDEN_FILTER) return { sql: SQL_HOMEBOUND_OR_BEDRIDDEN };
  if (group === AGED60_WITHOUT_GROUP_FILTER) {
    const aged = agedBetween(ageYear, 60, null);
    return {
      sql: `pr.detail_synced_at IS NOT NULL AND ${aged.sql} AND ${SQL_WITHOUT_GROUP}`,
      params: aged.params,
    };
  }
  return { sql: 'pr.elderly_group = ?', params: [group] };
}

export const importVolunteerHmacKey = (secret: string) =>
  importOpaqueKeySecret('registry-volunteer-key-v1', secret);

export const compactName = (name: string) => name.replace(/\s+/g, '');

/** Stands for one อสม. in a link: a doctor-1 name within a tambon, whatever its spacing. */
export function computeVolunteerKey(tambon: string, doctor1Name: string, hmacKey: CryptoKey) {
  return computeOpaqueKey(`${tambon}|${compactName(doctor1Name)}`, hmacKey);
}

/** The people of the อสม. behind `key`, or nobody when no อสม. has it. */
async function ofVolunteer(db: D1Database, key: string, hmacKey: CryptoKey): Promise<Condition> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT tambon, doctor1_name FROM personal_records WHERE trim(doctor1_name) != ''`,
    )
    .all<{ tambon: string; doctor1_name: string }>();
  const keys = await Promise.all(
    results.map((v) => computeVolunteerKey(v.tambon, v.doctor1_name, hmacKey)),
  );
  const spellings = results.filter((_, i) => keys[i] === key);
  return {
    sql: 'pr.tambon = ? AND pr.doctor1_name IN (SELECT value FROM json_each(?))',
    params: [spellings[0]?.tambon ?? '', JSON.stringify(spellings.map((v) => v.doctor1_name))],
  };
}

const escapeLikePattern = (value: string) => value.replace(/[\\%_]/g, (match) => `\\${match}`);

async function matchingSearch(search: string, piiKeyHex: string | undefined): Promise<Condition> {
  const cid = normalizeThaiCid(search);
  if (cid && isValidPersonalPiiKey(piiKeyHex)) {
    return { sql: 'pr.cid_hmac = ?', params: [await computeCidHmac(cid, piiKeyHex)] };
  }
  const pattern = `%${escapeLikePattern(search)}%`;
  return {
    sql: `(${SEARCH_COLUMNS.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')} OR pr.personal_id = ?)`,
    params: [...SEARCH_COLUMNS.map(() => pattern), search],
  };
}

export interface PersonalFilterContext {
  units: RegistryUnits;
  nowMs: number;
  piiKeyHex?: string;
  /** Needed for `filters.volunteer` only. */
  volunteerHmacKey?: CryptoKey;
}

/** The filters of the list as one condition on `personal_records pr`. All of them have to hold. */
export async function buildPersonalWhere(
  db: D1Database,
  filters: PersonalListFilters,
  { units, nowMs, piiKeyHex, volunteerHmacKey }: PersonalFilterContext,
): Promise<{ sql: string; params: (string | number)[] }> {
  const conditions: Condition[] = [];
  const equals = (column: string, value: string | undefined) => {
    if (value) conditions.push({ sql: `pr.${column} = ?`, params: [value] });
  };

  const activeState = filters.activeState ?? 'active';
  if (activeState !== 'all') {
    conditions.push({ sql: `pr.is_active = ${activeState === 'active' ? 1 : 0}` });
  }
  if (filters.hospcode) conditions.push(units.where(filters.hospcode));
  equals('tambon', filters.tambon);
  if (filters.village) {
    const { tambon, villageNo } = filters.village;
    conditions.push({
      sql: `pr.tambon = ? AND ${SQL_VILLAGE_NO} = ?`,
      params: [tambon, villageNo],
    });
  }
  equals('list_status', filters.status);
  equals('osk_status', filters.oskStatus);
  if (filters.ageBand || filters.elderlyGroup) {
    const ageYear = await queryRegistryAgeYear(db, nowMs);
    if (filters.ageBand) {
      const { from, to } = PERSONAL_AGE_BANDS[filters.ageBand];
      conditions.push(agedBetween(ageYear, from, to));
    }
    if (filters.elderlyGroup) conditions.push(inElderlyGroup(filters.elderlyGroup, ageYear));
  }
  if (filters.disease) {
    conditions.push({
      sql: 'instr(pr.diseases_json, ?) > 0',
      params: [JSON.stringify(filters.disease)],
    });
  }
  if (filters.livingAlone) conditions.push(LIVING_ALONE);
  if (filters.homeWithoutOsk) conditions.push(HOME_WITHOUT_OSK);
  if (filters.volunteer) {
    if (!volunteerHmacKey) throw new Error('The volunteer filter needs its HMAC key');
    conditions.push(await ofVolunteer(db, filters.volunteer, volunteerHmacKey));
  }

  // Before their details arrive, people have no doctor, phone number or unit code yet
  const missing = [
    filters.doctorGap && DOCTOR_GAPS[filters.doctorGap],
    filters.noPhone && `NOT ${SQL_USABLE_PHONE}`,
    filters.noHospcode && "pr.hospcode = ''",
  ].filter((sql) => typeof sql === 'string');
  if (missing.length > 0 || filters.detailState === 'synced') {
    conditions.push({ sql: 'pr.detail_synced_at IS NOT NULL' });
  }
  conditions.push(...missing.map((sql) => ({ sql })));
  if (filters.detailState === 'pending') conditions.push({ sql: 'pr.detail_synced_at IS NULL' });

  const search = filters.search?.trim();
  if (search) conditions.push(await matchingSearch(search, piiKeyHex));

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.map((c) => c.sql).join(' AND ')}` : '',
    params: conditions.flatMap((c) => c.params ?? []),
  };
}
