import {
  CARB_STATUS_COLUMNS,
  NCDS_STATUS_COLUMNS,
  type VolunteersStarted,
  type VolunteersStartedResponse,
} from '@shared/index';
import { DISTRICT_OFFICE_SERVICE_TYPE } from '../services/unit-resolution';
import {
  buildTambonWhereClause,
  buildUnitWhereClause,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  resolveScreenedTambonFilter,
  SQL_COUNTED_UNIT_CODE,
  sqlNoneDone,
  stripThaiPrefix,
} from './dashboard';

interface NamedRow {
  unit_code: string;
  tambon: string;
  name: string;
}
type VolunteerRow = NamedRow & { not_started: number };
type WaitingRow = NamedRow & { people: number };

/** The rows of one name inside one service unit: one อสม., or several who share the name. */
interface Volunteer {
  unitCode: string;
  /** Rows in the area on view, per report. */
  ncds: number;
  carb: number;
  /** Rows of the longer of the two reports, in the area on view or not. */
  namesakes: number;
  jobs: Set<'ncds' | 'carb' | 'elderly'>;
}

/** Without a service unit, a name is told apart inside its tambon. */
const keyOf = ({ unit_code, tambon, name }: NamedRow) =>
  `${unit_code || `|${tambon}`}|${stripThaiPrefix(name).replace(/\s+/g, '')}`;

const emptyFigures = (): VolunteersStarted => ({
  volunteers: [0, 0, 0, 0],
  waiting: [0, 0, 0, 0],
  waitingUnmatched: 0,
});

/**
 * How many of the three jobs each อสม. has started, and the elderly people waiting with them
 * (ADR-0025). Counts only. A chosen tambon narrows the counts, not the rows that are matched.
 */
export async function queryVolunteersStarted(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: {
    tambonFilter?: readonly string[];
    unitScope?: readonly string[] | null;
    unitFilter?: readonly string[];
  } = {},
): Promise<VolunteersStartedResponse> {
  const whereTambon = buildTambonWhereClause(resolveEffectiveTambonFilter(tambonScope));
  const whereScreenedTambon = buildTambonWhereClause(
    resolveScreenedTambonFilter(tambonScope, options.unitScope),
  );
  const whereUnit = buildUnitWhereClause(
    resolveEffectiveUnitFilter(options.unitScope, options.unitFilter),
  );
  const select = (
    columns: string,
    table: string,
    moduleKey: string,
    tambon: typeof whereTambon,
    groupBy = '',
  ) =>
    db
      .prepare(
        `SELECT ${SQL_COUNTED_UNIT_CODE} AS unit_code, tambon, ${columns}
         FROM ${table}
         WHERE budget_year = ?
           AND sync_run_id = (SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = ?)${tambon.sql}${whereUnit.sql}${groupBy}`,
      )
      .bind(budgetYear, budgetYear, moduleKey, ...tambon.params, ...whereUnit.params);
  const volunteerColumns = (statusColumns: readonly string[]) => {
    const statuses = statusColumns.map(
      (column) => `trim(coalesce(json_extract(record_json, '$."${column}"'), ''))`,
    );
    return `coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name,
            ${sqlNoneDone(statuses)} AS not_started`;
  };

  const [syncedRes, unitsRes, ncdsRes, carbRes, waitingRes, screenedRes] = await db.batch([
    db
      .prepare(
        `SELECT module_key FROM sync_meta
         WHERE budget_year = ? AND active_run_id IS NOT NULL
           AND module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')`,
      )
      .bind(budgetYear),
    db
      .prepare('SELECT code, name FROM units WHERE service_type != ? ORDER BY code')
      .bind(DISTRICT_OFFICE_SERVICE_TYPE),
    select(volunteerColumns(NCDS_STATUS_COLUMNS), 'ncds_records', 'NCDS', whereTambon),
    select(volunteerColumns(CARB_STATUS_COLUMNS), 'carb_records', 'CARB', whereTambon),
    select(
      `coalesce(json_extract(record_json, '$."อสม.รับผิดชอบ"'), '') AS name, COUNT(*) AS people`,
      'elderly_wait_records',
      'ELDERLY_WAIT',
      whereTambon,
      ' GROUP BY 1, 2, 3',
    ),
    select(
      'screener AS name',
      'elderly_ok_records',
      'ELDERLY_OK',
      whereScreenedTambon,
      ' GROUP BY 1, 2, 3',
    ),
  ]);
  if ((syncedRes?.results ?? []).length < 4) return { budgetYear, total: null, units: [] };

  const areaTambons = resolveEffectiveTambonFilter(tambonScope, options.tambonFilter);
  const isInArea = ({ tambon }: NamedRow) => areaTambons === null || areaTambons.includes(tambon);

  const volunteers = new Map<string, Volunteer>();
  const readReport = (rows: VolunteerRow[], job: 'ncds' | 'carb') => {
    const rowsByKey = new Map<string, number>();
    for (const row of rows) {
      const key = keyOf(row);
      const volunteer = volunteers.get(key) ?? {
        unitCode: row.unit_code,
        ncds: 0,
        carb: 0,
        namesakes: 0,
        jobs: new Set(),
      };
      volunteers.set(key, volunteer);
      const rowsOfName = (rowsByKey.get(key) ?? 0) + 1;
      rowsByKey.set(key, rowsOfName);
      volunteer.namesakes = Math.max(volunteer.namesakes, rowsOfName);
      if (isInArea(row)) volunteer[job] += 1;
      if (!row.not_started) volunteer.jobs.add(job);
    }
  };
  readReport((ncdsRes?.results ?? []) as VolunteerRow[], 'ncds');
  readReport((carbRes?.results ?? []) as VolunteerRow[], 'carb');
  for (const row of (screenedRes?.results ?? []) as NamedRow[]) {
    volunteers.get(keyOf(row))?.jobs.add('elderly');
  }

  const total = emptyFigures();
  const byUnit = new Map<string, VolunteersStarted>();
  const addTo = (unitCode: string, add: (figures: VolunteersStarted) => void) => {
    const unit = byUnit.get(unitCode) ?? emptyFigures();
    byUnit.set(unitCode, unit);
    add(unit);
    add(total);
  };
  for (const { unitCode, ncds, carb, jobs } of volunteers.values()) {
    const people = Math.max(ncds, carb);
    if (people === 0) continue;
    addTo(unitCode, (figures) => {
      figures.volunteers[jobs.size]! += people;
    });
  }
  for (const row of ((waitingRes?.results ?? []) as WaitingRow[]).filter(isInArea)) {
    const volunteer = volunteers.get(keyOf(row));
    addTo(row.unit_code, (figures) => {
      if (volunteer?.namesakes === 1) figures.waiting[volunteer.jobs.size]! += row.people;
      else figures.waitingUnmatched += row.people;
    });
  }

  return {
    budgetYear,
    total,
    units: ((unitsRes?.results ?? []) as Array<{ code: string; name: string }>).flatMap(
      ({ code, name }) => {
        const figures = byUnit.get(code);
        return figures ? [{ unitCode: code, unitName: name, ...figures }] : [];
      },
    ),
  };
}
