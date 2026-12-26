import {
  WHOLE_YEAR,
  type DashboardTrendsResponse,
  type JobWork,
  type WorkPeriod,
} from '@shared/index';
import { DISTRICT_OFFICE_SERVICE_TYPE } from '../services/unit-resolution';
import { buildUnitWhereClause, formatBangkokDate, resolveSnapshotUnits } from './dashboard';

const DAY_MS = 86_400_000;

/** One service unit on one day. The counts of a job are `null` when that day has none for the unit. */
interface SnapshotRow {
  snapshot_date: string;
  unit_code: string;
  unit_name: string | null;
  elderly_done: number | null;
  elderly_left: number | null;
  ncds_done: number | null;
  ncds_left: number | null;
  carb_done: number | null;
  carb_left: number | null;
}

interface AreaFilter {
  tambonFilter?: readonly string[];
  unitScope?: readonly string[] | null;
  unitFilter?: readonly string[];
}

/** First and last day of a period: never before 1 October, after 30 September, or after today. */
function getPeriodDays(budgetYear: string, days: WorkPeriod, nowMs: number) {
  const endYear = Number(budgetYear) - 543;
  const yearStart = `${endYear - 1}-10-01`;
  const yearEnd = `${endYear}-09-30`;
  const today = formatBangkokDate(nowMs);
  const to = today < yearEnd ? today : yearEnd;
  if (days === WHOLE_YEAR) return { from: yearStart, to };
  const start = new Date(Date.parse(to) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  return { from: start > yearStart ? start : yearStart, to };
}

/** Compares the recorded days of one job. The first row of `rows` can be from before the period. */
function readJob(rows: readonly SnapshotRow[], job: 'elderly' | 'ncds' | 'carb'): JobWork | null {
  const byDay = new Map<string, Map<string, { name: string | null; done: number; left: number }>>();
  for (const row of rows) {
    const done = row[`${job}_done`];
    const left = row[`${job}_left`];
    if (done === null || left === null) continue;
    const day = byDay.get(row.snapshot_date) ?? new Map();
    byDay.set(row.snapshot_date, day.set(row.unit_code, { name: row.unit_name, done, left }));
  }
  const recorded = [...byDay].map(([date, units]) => ({
    date,
    units,
    total: [...units.values()].reduce((sum, { done }) => sum + done, 0),
  }));
  const first = recorded[0];
  const last = recorded.at(-1);
  if (!first || !last) return null;

  return {
    total: last.total,
    since: first.date,
    until: last.date,
    days: recorded
      .slice(1)
      .map(({ date, total }, i) => ({ date, added: total - (recorded[i]?.total ?? 0) })),
    units: [...last.units].flatMap(([unitCode, { name, done, left }]) =>
      name === null
        ? []
        : [
            {
              unitCode,
              unitName: name,
              total: done,
              added: done - (first.units.get(unitCode)?.done ?? 0),
              remaining: left,
            },
          ],
    ),
  };
}

/**
 * Work added in a period, from the daily snapshots (`GET /api/dashboard/trends`, ADR-0024). The
 * last recorded day before the period is read too, because the first day counts from it.
 */
export async function queryWorkByPeriod(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  { days, nowMs, ...area }: AreaFilter & { days: WorkPeriod; nowMs: number },
): Promise<DashboardTrendsResponse> {
  const period = getPeriodDays(budgetYear, days, nowMs);
  const unitCodes = await resolveSnapshotUnits(db, tambonScope, area);
  if (unitCodes === 'none') {
    return { budgetYear, days, ...period, jobs: { elderly: null, ncds: null, carb: null } };
  }

  const whereUnit = buildUnitWhereClause(unitCodes);
  const { results: rows } = await db
    .prepare(
      `SELECT
         snapshot_date,
         unit_code,
         (SELECT name FROM units
          WHERE code = unit_progress_snapshots.unit_code
            AND service_type != '${DISTRICT_OFFICE_SERVICE_TYPE}') AS unit_name,
         CASE WHEN elderly_screened + elderly_wait > 0 THEN elderly_screened END AS elderly_done,
         CASE WHEN elderly_screened + elderly_wait > 0 THEN elderly_wait END AS elderly_left,
         MAX(ncds_total - ncds_not_started, 0) AS ncds_done,
         ncds_not_started AS ncds_left,
         MAX(carb_total - carb_not_started, 0) AS carb_done,
         carb_not_started AS carb_left
       FROM unit_progress_snapshots
       WHERE budget_year = ?${whereUnit.sql}
         AND snapshot_date <= ?
         AND snapshot_date >= COALESCE(
           (SELECT MAX(snapshot_date) FROM unit_progress_snapshots
            WHERE budget_year = ? AND snapshot_date < ?), ?)
       ORDER BY snapshot_date ASC, unit_code ASC`,
    )
    .bind(budgetYear, ...whereUnit.params, period.to, budgetYear, period.from, period.from)
    .all<SnapshotRow>();

  return {
    budgetYear,
    days,
    ...period,
    jobs: {
      elderly: readJob(rows, 'elderly'),
      ncds: readJob(rows, 'ncds'),
      carb: readJob(rows, 'carb'),
    },
  };
}

/** People screened and waiting on every recorded day of a fiscal year, for the elderly tab. */
export async function queryElderlyDays(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  area: AreaFilter,
): Promise<Array<{ date: string; screened: number; waiting: number }>> {
  const unitCodes = await resolveSnapshotUnits(db, tambonScope, area);
  if (unitCodes === 'none') return [];
  const whereUnit = buildUnitWhereClause(unitCodes);
  const { results } = await db
    .prepare(
      `SELECT snapshot_date AS date, SUM(elderly_screened) AS screened, SUM(elderly_wait) AS waiting
       FROM unit_progress_snapshots
       WHERE budget_year = ?${whereUnit.sql}
       GROUP BY snapshot_date
       HAVING SUM(elderly_screened + elderly_wait) > 0
       ORDER BY snapshot_date ASC`,
    )
    .bind(budgetYear, ...whereUnit.params)
    .all<{ date: string; screened: number; waiting: number }>();
  return results;
}
