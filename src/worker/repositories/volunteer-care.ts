import {
  CLINICAL_DISEASE_FIELDS,
  PERSONAL_DISEASE_FIELDS,
  type NcdsCare,
  type VolunteerCare,
  type VolunteerCareSummary,
} from '@shared/index';

export interface CareVolunteer {
  unitCode: string;
  /** Prefix and name as the NCDs source writes them. */
  name: string;
  hasAdvised: boolean;
  hasVisitedHomes: boolean;
  hasBuiltOsk: boolean;
}

interface CareSqlRow {
  doctor1_name: string;
  village_code: string;
  unit_code: string;
  tambon: string;
  village_no: number;
  village_name: string;
  people: number;
  aged_35_to_59: number;
  aged_60_plus: number;
  chronic_disease: number;
  diabetes: number;
  homebound: number;
  osk_members: number;
}

interface VillageSqlRow {
  code: string;
  unit_code: string;
  tambon: string;
  village_no: number;
  name_th: string;
}

const CHRONIC_DISEASE_LABELS = CLINICAL_DISEASE_FIELDS.map((d) => JSON.stringify(d.label));

const DIABETES_LABEL = JSON.stringify(
  PERSONAL_DISEASE_FIELDS.find((d) => d.name === 'dise7')?.label ?? '',
);

const volunteerKey = (unitCode: string, name: string) => `${unitCode}|${name.replace(/\s+/g, '')}`;

const emptyCare = (): RegistryCare => ({
  village: { tambon: '', villageNo: 0, villageName: '' },
  people: 0,
  aged35To59: 0,
  aged60Plus: 0,
  chronicDisease: 0,
  diabetes: 0,
  homebound: 0,
  oskMembers: 0,
});

const emptySummary = (): VolunteerCareSummary => ({
  volunteers: 0,
  unmatched: 0,
  people: 0,
  aged35To59: 0,
  aged60Plus: 0,
  chronicDisease: 0,
  homebound: 0,
  oskMembers: 0,
  adviceForChronicDisease: { volunteers: 0, done: 0 },
  homeVisitForHomebound: { volunteers: 0, done: 0 },
  oskBuiltWithMembers: { volunteers: 0, done: 0 },
});

/** Field by field: the NCDs contract has no per-volunteer count of one disease. */
const toVolunteerCare = (care: RegistryCare): VolunteerCare => ({
  village: care.village,
  people: care.people,
  aged35To59: care.aged35To59,
  aged60Plus: care.aged60Plus,
  chronicDisease: care.chronicDisease,
  homebound: care.homebound,
  oskMembers: care.oskMembers,
});

function addVolunteer(
  summary: VolunteerCareSummary,
  volunteer: CareVolunteer,
  care: VolunteerCare | null,
): void {
  summary.volunteers += 1;
  if (!care) {
    summary.unmatched += 1;
    return;
  }
  summary.people += care.people;
  summary.aged35To59 += care.aged35To59;
  summary.aged60Plus += care.aged60Plus;
  summary.chronicDisease += care.chronicDisease;
  summary.homebound += care.homebound;
  summary.oskMembers += care.oskMembers;
  for (const [related, count, done] of [
    [summary.adviceForChronicDisease, care.chronicDisease, volunteer.hasAdvised],
    [summary.homeVisitForHomebound, care.homebound, volunteer.hasVisitedHomes],
    [summary.oskBuiltWithMembers, care.oskMembers, volunteer.hasBuiltOsk],
  ] as const) {
    if (count === 0) continue;
    related.volunteers += 1;
    if (done) related.done += 1;
  }
}

/** Care counts for use inside the Worker. `diabetes` stays out of per-volunteer responses. */
export type RegistryCare = VolunteerCare & { diabetes: number };

/** An active village of a service unit, also when the registry has nobody there. */
export interface RegistryVillage {
  unitCode: string;
  tambon: string;
  villageNo: number;
  villageName: string;
  /** Everyone in the registry who lives here, with or without หมอคนที่ 1. */
  people: number;
}

export interface RegistryCounts {
  updatedAt: string | null;
  villages: RegistryVillage[];
  /** Whether anyone in scope has a หมอคนที่ 1. */
  hasVolunteers: boolean;
  /** `name` is prefix and name as the report writes them; `null` when not matched safely. */
  careOf: (unitCode: string, name: string) => RegistryCare | null;
}

/**
 * Counts people in `personal_records` per volunteer and village (ADR-0017, ADR-0018).
 * Reads aggregates only: no citizen name, CID, address or registry row leaves the query.
 *
 * A volunteer is matched by name within the unit that owns the citizen's village. Two volunteers
 * of one name in one unit cannot be told apart, so neither gets counts. That is checked against
 * the whole run of `report`, whatever filter the caller puts on its own rows. Without a `report`
 * the caller has checked it.
 *
 * Returns `null` when the registry has nobody in `unitScope` (`null` = district-wide).
 */
export async function queryRegistryCounts(
  db: D1Database,
  budgetYear: string,
  report: { table: 'ncds_records' | 'carb_records'; runId: string } | null,
  unitScope: readonly string[] | null,
): Promise<RegistryCounts | null> {
  // The source system counts age as the calendar year in which the fiscal year starts minus birth
  const ageYear = Number(budgetYear) - 1;
  const chronicSql = CHRONIC_DISEASE_LABELS.map(() => 'instr(diseases_json, ?) > 0').join(' OR ');
  const unitSql =
    unitScope === null ? '' : ` AND unit_code IN (${unitScope.map(() => '?').join(', ')})`;

  // Grouping before the village join keeps the join to a few thousand rows instead of every citizen
  const [careRes, metaRes, villagesRes, namesRes] = await db.batch([
    db
      .prepare(
        `WITH care AS MATERIALIZED (
           SELECT
             doctor1_name,
             tambon,
             CAST(moo AS INTEGER) AS village_no,
             COUNT(*) AS people,
             SUM(CAST(birth_year_be AS INTEGER) BETWEEN ? AND ?) AS aged_35_to_59,
             SUM(CAST(birth_year_be AS INTEGER) BETWEEN 2400 AND ?) AS aged_60_plus,
             SUM(${chronicSql}) AS chronic_disease,
             SUM(instr(diseases_json, ?) > 0) AS diabetes,
             SUM(elderly_group IN ('กลุ่มติดบ้าน', 'กลุ่มติดเตียง')) AS homebound,
             SUM(osk_status = 'เป็นสมาชิก') AS osk_members
           FROM personal_records
           WHERE is_active = 1
           GROUP BY 1, 2, 3
         )
         SELECT care.*, v.unit_code, v.code AS village_code, v.name_th AS village_name
         FROM care
         INNER JOIN villages v
           ON v.tambon = care.tambon AND v.village_no = care.village_no AND v.active = 1
         WHERE v.unit_code != ''${unitSql}
         ORDER BY v.code ASC`,
      )
      .bind(
        ageYear - 59,
        ageYear - 35,
        ageYear - 60,
        ...CHRONIC_DISEASE_LABELS,
        DIABETES_LABEL,
        ...(unitScope ?? []),
      ),
    db.prepare('SELECT last_detail_sync_at FROM personal_sync_meta WHERE id = 1'),
    db
      .prepare(
        `SELECT code, unit_code, tambon, village_no, name_th
         FROM villages
         WHERE active = 1 AND unit_code != ''${unitSql}
         ORDER BY code ASC`,
      )
      .bind(...(unitScope ?? [])),
    ...(report
      ? [
          db
            .prepare(
              `SELECT unit_code,
                      coalesce(json_extract(record_json, '$."คำนำหน้า"'), '')
                        || coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name
               FROM ${report.table}
               WHERE budget_year = ? AND sync_run_id = ?${unitSql}`,
            )
            .bind(budgetYear, report.runId, ...(unitScope ?? [])),
        ]
      : []),
  ]);

  const rows = (careRes?.results ?? []) as CareSqlRow[];
  if (rows.length === 0) return null;

  // The registry may spell one name with different spacing, so rows of a village are added up first
  const careByKey = new Map<string, { care: RegistryCare; villages: Map<string, CareSqlRow> }>();
  const villageByCode = new Map(
    ((villagesRes?.results ?? []) as VillageSqlRow[]).map((v) => [
      v.code,
      {
        unitCode: v.unit_code,
        tambon: v.tambon,
        villageNo: v.village_no,
        villageName: v.name_th,
        people: 0,
      },
    ]),
  );
  for (const row of rows) {
    const village = villageByCode.get(row.village_code);
    if (village) village.people += row.people;
    if (!row.doctor1_name) continue;

    const key = volunteerKey(row.unit_code, row.doctor1_name);
    const entry = careByKey.get(key) ?? { care: emptyCare(), villages: new Map() };
    careByKey.set(key, entry);

    const { care, villages } = entry;
    care.people += row.people;
    care.aged35To59 += row.aged_35_to_59;
    care.aged60Plus += row.aged_60_plus;
    care.chronicDisease += row.chronic_disease;
    care.diabetes += row.diabetes;
    care.homebound += row.homebound;
    care.oskMembers += row.osk_members;

    const people = (villages.get(row.village_code)?.people ?? 0) + row.people;
    villages.set(row.village_code, { ...row, people });
  }
  for (const { care, villages } of careByKey.values()) {
    const [main] = [...villages.values()].sort((a, b) => b.people - a.people);
    if (!main) continue;
    care.village = {
      tambon: main.tambon,
      villageNo: main.village_no,
      villageName: main.village_name,
    };
  }

  const volunteersPerKey = new Map<string, number>();
  for (const v of (namesRes?.results ?? []) as Array<{ unit_code: string; name: string }>) {
    const key = volunteerKey(v.unit_code, v.name);
    volunteersPerKey.set(key, (volunteersPerKey.get(key) ?? 0) + 1);
  }

  const updatedAt = (metaRes?.results?.[0] as { last_detail_sync_at?: string } | undefined)
    ?.last_detail_sync_at;
  return {
    updatedAt: updatedAt && updatedAt !== '-' ? updatedAt : null,
    villages: [...villageByCode.values()],
    hasVolunteers: careByKey.size > 0,
    careOf: (unitCode, name) => {
      const key = volunteerKey(unitCode, name);
      const isMatched = report === null || volunteersPerKey.get(key) === 1;
      return isMatched ? (careByKey.get(key)?.care ?? null) : null;
    },
  };
}

/**
 * Counts the people whom each NCDs volunteer looks after (#86). `null` when the registry has
 * nobody in scope, or nobody there with a หมอคนที่ 1.
 */
export async function queryVolunteerCare(
  db: D1Database,
  budgetYear: string,
  runId: string,
  volunteers: readonly CareVolunteer[],
  unitScope: readonly string[] | null,
): Promise<NcdsCare | null> {
  const registry = await queryRegistryCounts(
    db,
    budgetYear,
    { table: 'ncds_records', runId },
    unitScope,
  );
  if (!registry?.hasVolunteers) return null;

  const totals = emptySummary();
  const byUnit = new Map<string, VolunteerCareSummary>();
  const matched = volunteers.map((volunteer) => {
    const found = registry.careOf(volunteer.unitCode, volunteer.name);
    const care = found && toVolunteerCare(found);
    const unit = byUnit.get(volunteer.unitCode) ?? emptySummary();
    byUnit.set(volunteer.unitCode, unit);
    addVolunteer(totals, volunteer, care);
    addVolunteer(unit, volunteer, care);
    return care;
  });

  return {
    registryUpdatedAt: registry.updatedAt,
    volunteers: matched,
    totals,
    units: [...byUnit]
      .map(([unitCode, summary]) => ({ unitCode, ...summary }))
      // Volunteers without a unit come last, as in the other unit lists
      .sort(
        (a, b) =>
          Number(a.unitCode === '') - Number(b.unitCode === '') ||
          a.unitCode.localeCompare(b.unitCode),
      ),
  };
}
