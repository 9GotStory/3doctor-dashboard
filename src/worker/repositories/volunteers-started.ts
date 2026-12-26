import {
  CARB_STATUS_COLUMNS,
  maskName,
  NCDS_STATUS_COLUMNS,
  type UnitVolunteersResponse,
  type VolunteersStarted,
  type VolunteersStartedResponse,
} from '@shared/index';
import { DISTRICT_OFFICE_SERVICE_TYPE } from '../services/unit-resolution';
import {
  buildTambonWhereClause,
  buildUnitWhereClause,
  normalizeScreenerName,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  resolveScreenedTambonFilter,
  SQL_COUNTED_UNIT_CODE,
  sqlColumnIsDone,
  stripThaiPrefix,
} from './dashboard';
import { queryRegistryCounts } from './volunteer-care';

interface NamedRow {
  unit_code: string;
  tambon: string;
  name: string;
}
/** `done` has a `1` or `0` for each item of the report. */
type ReportRow = NamedRow & { prefix: string; done: string };
type PeopleRow = NamedRow & { people: number };

/** The rows of one name inside one service unit: one อสม., or several who share the name. */
interface Volunteer {
  unitCode: string;
  /** Prefix and name as the report writes them. */
  name: string;
  /** Rows of the longer of the two reports. */
  sharedBy: number;
  /** Items that anyone of this name has done, by position. */
  ncds: Set<number>;
  carb: Set<number>;
  screened: number;
  /** Stays 0 for a shared name, whose people are not matched. */
  waiting: number;
}

interface AreaVolunteers {
  volunteers: Volunteer[];
  /** People waiting without a known อสม., by the unit of their row. */
  unmatched: Array<{ unitCode: string; people: number }>;
}

interface AreaOptions {
  tambonFilter?: readonly string[];
  unitScope?: readonly string[] | null;
  unitFilter?: readonly string[];
}

const nameOf = ({ name }: NamedRow) => stripThaiPrefix(name).replace(/\s+/g, '');

/** Without a service unit, a name is told apart inside its tambon. */
const keyOf = (row: NamedRow) => `${row.unit_code || `|${row.tambon}`}|${nameOf(row)}`;

const countJobs = ({ ncds, carb, screened }: Volunteer) =>
  (Number(ncds.size > 0) + Number(carb.size > 0) + Number(screened > 0)) as 0 | 1 | 2 | 3;

const emptyFigures = (): VolunteersStarted => ({
  volunteers: [0, 0, 0, 0],
  waiting: [0, 0, 0, 0],
  waitingUnmatched: 0,
});

/**
 * Every อสม. of the area with their work in the three jobs, matched by name (ADR-0025). A chosen
 * tambon does not hide what its อสม. screened in another one. `null` when one of the jobs has no
 * data for the year.
 */
async function loadVolunteers(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: AreaOptions,
): Promise<AreaVolunteers | null> {
  const whereTambon = buildTambonWhereClause(
    resolveEffectiveTambonFilter(tambonScope, options.tambonFilter),
  );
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
  const reportColumns = (statusColumns: readonly string[]) => {
    const done = statusColumns.map((column) =>
      sqlColumnIsDone(`trim(coalesce(json_extract(record_json, '$."${column}"'), ''))`),
    );
    return `coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name,
            coalesce(json_extract(record_json, '$."คำนำหน้า"'), '') AS prefix,
            ${done.join(' || ')} AS done`;
  };

  const [syncedRes, ncdsRes, carbRes, waitingRes, screenedRes] = await db.batch([
    db
      .prepare(
        `SELECT module_key FROM sync_meta
         WHERE budget_year = ? AND active_run_id IS NOT NULL
           AND module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')`,
      )
      .bind(budgetYear),
    select(reportColumns(NCDS_STATUS_COLUMNS), 'ncds_records', 'NCDS', whereTambon),
    select(reportColumns(CARB_STATUS_COLUMNS), 'carb_records', 'CARB', whereTambon),
    select(
      `coalesce(json_extract(record_json, '$."อสม.รับผิดชอบ"'), '') AS name, COUNT(*) AS people`,
      'elderly_wait_records',
      'ELDERLY_WAIT',
      whereTambon,
      ' GROUP BY 1, 2, 3',
    ),
    select(
      'screener AS name, COUNT(*) AS people',
      'elderly_ok_records',
      'ELDERLY_OK',
      whereScreenedTambon,
      ' GROUP BY 1, 2, 3',
    ),
  ]);
  if ((syncedRes?.results ?? []).length < 4) return null;

  const volunteers = new Map<string, Volunteer>();
  const readReport = (rows: ReportRow[], job: 'ncds' | 'carb') => {
    const rowsByKey = new Map<string, number>();
    for (const row of rows) {
      const key = keyOf(row);
      const volunteer = volunteers.get(key) ?? {
        unitCode: row.unit_code,
        name: normalizeScreenerName(`${row.prefix}${row.name}`),
        sharedBy: 0,
        ncds: new Set(),
        carb: new Set(),
        screened: 0,
        waiting: 0,
      };
      volunteers.set(key, volunteer);
      const rowsOfName = (rowsByKey.get(key) ?? 0) + 1;
      rowsByKey.set(key, rowsOfName);
      volunteer.sharedBy = Math.max(volunteer.sharedBy, rowsOfName);
      [...row.done].forEach((done, item) => {
        if (done === '1') volunteer[job].add(item);
      });
    }
  };
  readReport((ncdsRes?.results ?? []) as ReportRow[], 'ncds');
  readReport((carbRes?.results ?? []) as ReportRow[], 'carb');

  // A row of a report without a name is nobody's อสม.
  const find = (row: NamedRow) => (nameOf(row) === '' ? undefined : volunteers.get(keyOf(row)));
  for (const row of (screenedRes?.results ?? []) as PeopleRow[]) {
    const volunteer = find(row);
    if (volunteer) volunteer.screened += row.people;
  }
  const unmatched: AreaVolunteers['unmatched'] = [];
  for (const row of (waitingRes?.results ?? []) as PeopleRow[]) {
    const volunteer = find(row);
    if (volunteer?.sharedBy === 1) volunteer.waiting += row.people;
    else unmatched.push({ unitCode: row.unit_code, people: row.people });
  }
  return { volunteers: [...volunteers.values()], unmatched };
}

/**
 * How many of the three jobs each อสม. has started, and the elderly people waiting with them
 * (ADR-0025). Counts only.
 */
export async function queryVolunteersStarted(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: AreaOptions = {},
): Promise<VolunteersStartedResponse> {
  const [area, units] = await Promise.all([
    loadVolunteers(db, budgetYear, tambonScope, options),
    db
      .prepare('SELECT code, name FROM units WHERE service_type != ? ORDER BY code')
      .bind(DISTRICT_OFFICE_SERVICE_TYPE)
      .all<{ code: string; name: string }>(),
  ]);
  if (!area) return { budgetYear, total: null, units: [] };

  const total = emptyFigures();
  const byUnit = new Map<string, VolunteersStarted>();
  const addTo = (unitCode: string, add: (figures: VolunteersStarted) => void) => {
    const unit = byUnit.get(unitCode) ?? emptyFigures();
    byUnit.set(unitCode, unit);
    add(unit);
    add(total);
  };
  for (const volunteer of area.volunteers) {
    const jobs = countJobs(volunteer);
    addTo(volunteer.unitCode, (figures) => {
      figures.volunteers[jobs] += volunteer.sharedBy;
      figures.waiting[jobs] += volunteer.waiting;
    });
  }
  for (const { unitCode, people } of area.unmatched) {
    addTo(unitCode, (figures) => {
      figures.waitingUnmatched += people;
    });
  }

  return {
    budgetYear,
    total,
    units: units.results.flatMap(({ code, name }) => {
      const figures = byUnit.get(code);
      return figures ? [{ unitCode: code, unitName: name, ...figures }] : [];
    }),
  };
}

/** Main villages from the registry. The list of อสม. stays usable without them. */
async function readMainVillages(db: D1Database, budgetYear: string, unitCode: string) {
  try {
    const meta = await db
      .prepare("SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = 'NCDS'")
      .bind(budgetYear)
      .first<{ active_run_id: string | null }>();
    const registry = await queryRegistryCounts(
      db,
      { table: 'ncds_records', budgetYear, runId: meta?.active_run_id ?? '' },
      [unitCode],
    );
    return {
      status: registry?.hasVolunteers ? ('ok' as const) : ('empty' as const),
      villageOf: (name: string) => registry?.careOf(unitCode, name)?.village ?? null,
    };
  } catch (err) {
    console.error('[overview] villages skipped:', err instanceof Error ? err.message : 'unknown');
    return { status: 'failed' as const, villageOf: () => null };
  }
}

/**
 * Every อสม. of one service unit by name, with the three jobs side by side (ADR-0026). The caller
 * has checked that the reader may see the unit.
 */
export async function queryUnitVolunteers(
  db: D1Database,
  budgetYear: string,
  unitCode: string,
  tambonScope: readonly string[],
  options: Omit<AreaOptions, 'unitFilter'> & { maskNames: boolean },
): Promise<UnitVolunteersResponse> {
  const area = await loadVolunteers(db, budgetYear, tambonScope, {
    ...options,
    unitFilter: [unitCode],
  });
  if (!area) {
    return { budgetYear, unitCode, volunteers: null, waitingUnmatched: 0, registryStatus: null };
  }

  const { status, villageOf } = await readMainVillages(db, budgetYear, unitCode);
  return {
    budgetYear,
    unitCode,
    volunteers: area.volunteers
      .toSorted(
        (a, b) =>
          countJobs(a) - countJobs(b) ||
          b.waiting - a.waiting ||
          a.name.localeCompare(b.name, 'th'),
      )
      .map(({ name, sharedBy, ncds, carb, screened, waiting }) => ({
        name: options.maskNames ? maskName(name) : name,
        sharedBy,
        village: sharedBy === 1 ? villageOf(name) : null,
        ncdsDone: ncds.size,
        carbDone: carb.size,
        screened,
        waiting,
      })),
    waitingUnmatched: area.unmatched.reduce((sum, { people }) => sum + people, 0),
    registryStatus: status,
  };
}
