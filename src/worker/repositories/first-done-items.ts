import { CARB_STATUS_COLUMNS, NCDS_STATUS_COLUMNS, type DatasetModuleKey } from '@shared/index';
import { formatBangkokDate, SQL_COUNTED_UNIT_CODE, volunteerNameKey } from './dashboard';
import { sqlReportColumns, type ReportRow } from './volunteers-started';

const REPORTS: Partial<
  Record<DatasetModuleKey, { table: string; statusColumns: readonly string[] }>
> = {
  NCDS: { table: 'ncds_records', statusColumns: NCDS_STATUS_COLUMNS },
  CARB: { table: 'carb_records', statusColumns: CARB_STATUS_COLUMNS },
};

/**
 * Records for each อสม. and item of the report in use the first day on which a sync saw it done
 * (ADR-0028, decision 11). Rows are only added, so the first day stays whatever the source sends
 * later. The elderly lists have no items and record nothing.
 */
export async function recordFirstDoneItems(
  db: D1Database,
  {
    budgetYear,
    moduleKey,
    nowMs,
  }: { budgetYear: string; moduleKey: DatasetModuleKey; nowMs: number },
): Promise<void> {
  const report = REPORTS[moduleKey];
  if (!report) return;

  const { results } = await db
    .prepare(
      `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, tambon, ${sqlReportColumns(report.statusColumns)}
       FROM ${report.table}
       WHERE budget_year = ?
         AND sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = ?)
       ORDER BY tambon, row_index`,
    )
    .bind(budgetYear, budgetYear, moduleKey)
    .all<ReportRow>();
  // Recording begins with a file that has rows, else the next one would read as work of its day
  if (results.length === 0) return;

  const volunteers = results.flatMap((row) => {
    const nameKey = volunteerNameKey(row.name);
    const items = [...row.done].flatMap((done, item) => (done === '1' ? [item] : []));
    // A row without a name is nobody's อสม.
    if (nameKey === '' || items.length === 0) return [];
    return {
      unitCode: row.unit_code,
      tambon: row.unit_code === '' ? row.tambon : '',
      nameKey,
      name: `${row.prefix}${row.name}`,
      items,
    };
  });

  const today = formatBangkokDate(nowMs);
  // One transaction: recording has begun only once the items of its first day are stored
  await db.batch([
    db
      .prepare(
        `INSERT INTO volunteer_item_first_done (
           budget_year, module_key, unit_code, tambon, name_key, name, item, first_seen_on, done_at_start
         )
         SELECT m.budget_year, m.module_key, v.value ->> 'unitCode', v.value ->> 'tambon',
                v.value ->> 'nameKey', v.value ->> 'name', i.value, ?, m.items_recorded_since IS NULL
         FROM sync_meta m, json_each(?) v, json_each(v.value, '$.items') i
         WHERE m.budget_year = ? AND m.module_key = ?
         ON CONFLICT (budget_year, module_key, unit_code, tambon, name_key, item) DO NOTHING`,
      )
      .bind(today, JSON.stringify(volunteers), budgetYear, moduleKey),
    db
      .prepare(
        `UPDATE sync_meta SET items_recorded_since = ?
         WHERE budget_year = ? AND module_key = ? AND items_recorded_since IS NULL`,
      )
      .bind(today, budgetYear, moduleKey),
  ]);
}
