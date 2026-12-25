import {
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
  unit_code: string;
  tambon: string;
  village_no: number;
  village_name: string;
  people: number;
  aged_35_to_59: number;
  aged_60_plus: number;
  chronic_disease: number;
  homebound: number;
  osk_members: number;
}

const CHRONIC_DISEASE_LABELS = PERSONAL_DISEASE_FIELDS.filter((d) => d.name !== 'dise_no').map(
  (d) => JSON.stringify(d.label),
);

const volunteerKey = (unitCode: string, name: string) => `${unitCode}|${name.replace(/\s+/g, '')}`;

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

/**
 * Counts the people whom each volunteer looks after, from `personal_records` (#86, ADR-0017).
 * Reads aggregates only: no citizen name, CID, address or registry row leaves the query.
 *
 * A volunteer is matched by name within the unit that owns the citizen's village. Two volunteers
 * of one name in one unit cannot be told apart, so neither gets counts.
 *
 * Returns `null` when the registry has nobody in `unitScope` (`null` = district-wide).
 */
export async function queryVolunteerCare(
  db: D1Database,
  budgetYear: string,
  volunteers: readonly CareVolunteer[],
  unitScope: readonly string[] | null,
): Promise<NcdsCare | null> {
  // The source system counts age as the calendar year in which the fiscal year starts minus birth
  const ageYear = Number(budgetYear) - 1;
  const chronicSql = CHRONIC_DISEASE_LABELS.map(() => 'instr(diseases_json, ?) > 0').join(' OR ');
  const unitSql =
    unitScope === null ? '' : ` AND v.unit_code IN (${unitScope.map(() => '?').join(', ')})`;

  // Grouping before the village join keeps the join to a few thousand rows instead of every citizen
  const [careRes, metaRes] = await db.batch([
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
             SUM(elderly_group IN ('กลุ่มติดบ้าน', 'กลุ่มติดเตียง')) AS homebound,
             SUM(osk_status = 'เป็นสมาชิก') AS osk_members
           FROM personal_records
           WHERE is_active = 1 AND doctor1_name != ''
           GROUP BY 1, 2, 3
         )
         SELECT care.*, v.unit_code, v.name_th AS village_name
         FROM care
         INNER JOIN villages v
           ON v.tambon = care.tambon AND v.village_no = care.village_no AND v.active = 1
         WHERE v.unit_code != ''${unitSql}
         ORDER BY care.people DESC, v.code ASC`,
      )
      .bind(
        ageYear - 59,
        ageYear - 35,
        ageYear - 60,
        ...CHRONIC_DISEASE_LABELS,
        ...(unitScope ?? []),
      ),
    db.prepare('SELECT last_detail_sync_at FROM personal_sync_meta WHERE id = 1'),
  ]);

  const rows = (careRes?.results ?? []) as CareSqlRow[];
  if (rows.length === 0) return null;

  // Largest village first, so the row that creates an entry is the volunteer's main village
  const careByKey = new Map<string, VolunteerCare>();
  for (const row of rows) {
    const key = volunteerKey(row.unit_code, row.doctor1_name);
    const care = careByKey.get(key);
    if (!care) {
      careByKey.set(key, {
        village: {
          tambon: row.tambon,
          villageNo: row.village_no,
          villageName: row.village_name,
        },
        people: row.people,
        aged35To59: row.aged_35_to_59,
        aged60Plus: row.aged_60_plus,
        chronicDisease: row.chronic_disease,
        homebound: row.homebound,
        oskMembers: row.osk_members,
      });
      continue;
    }
    care.people += row.people;
    care.aged35To59 += row.aged_35_to_59;
    care.aged60Plus += row.aged_60_plus;
    care.chronicDisease += row.chronic_disease;
    care.homebound += row.homebound;
    care.oskMembers += row.osk_members;
  }

  const volunteersPerKey = new Map<string, number>();
  for (const v of volunteers) {
    const key = volunteerKey(v.unitCode, v.name);
    volunteersPerKey.set(key, (volunteersPerKey.get(key) ?? 0) + 1);
  }

  const totals = emptySummary();
  const byUnit = new Map<string, VolunteerCareSummary>();
  const matched = volunteers.map((volunteer) => {
    const key = volunteerKey(volunteer.unitCode, volunteer.name);
    const care = volunteersPerKey.get(key) === 1 ? (careByKey.get(key) ?? null) : null;
    const unit = byUnit.get(volunteer.unitCode) ?? emptySummary();
    byUnit.set(volunteer.unitCode, unit);
    addVolunteer(totals, volunteer, care);
    addVolunteer(unit, volunteer, care);
    return care;
  });

  const updatedAt = (metaRes?.results?.[0] as { last_detail_sync_at?: string } | undefined)
    ?.last_detail_sync_at;

  return {
    registryUpdatedAt: updatedAt && updatedAt !== '-' ? updatedAt : null,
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
