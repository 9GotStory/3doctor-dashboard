import {
  CARB_STATUS_COLUMNS,
  countJobsStarted,
  findNextSteps,
  isBudgetYearEnded,
  listMissingItems,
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
  computeVolunteerHash,
  normalizeScreenerName,
  resolveEffectiveTambonFilter,
  resolveEffectiveUnitFilter,
  resolveScreenedTambonFilter,
  SQL_COUNTED_UNIT_CODE,
  sqlColumnIsDone,
  volunteerNameKey,
} from './dashboard';
import { queryRegistryCounts } from './volunteer-care';

interface NamedRow {
  unit_code: string;
  tambon: string;
  name: string;
}
/** `done` has a `1` or `0` for each item of the report. */
export type ReportRow = NamedRow & { prefix: string; done: string };
type PeopleRow = NamedRow & { people: number };

/** The rows of one name inside one service unit: one อสม., or several who share the name. */
interface Volunteer {
  unitCode: string;
  /** Prefix and name as the report writes them. */
  name: string;
  /** Rows in the area on view, of the longer of the two reports. */
  people: number;
  /** The same in every tambon that the reader may see: a chosen one must not hide a namesake. */
  sharedBy: number;
  /** Items that anyone of this name has done, by position; `null` when not on the report. */
  ncds: Set<number> | null;
  carb: Set<number> | null;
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

/** The columns of a `ReportRow` that come from the source row. */
export function sqlReportColumns(statusColumns: readonly string[]): string {
  const done = statusColumns.map((column) =>
    sqlColumnIsDone(`trim(coalesce(json_extract(record_json, '$."${column}"'), ''))`),
  );
  return `coalesce(json_extract(record_json, '$."ชื่อ-นามสกุล"'), '') AS name,
          coalesce(json_extract(record_json, '$."คำนำหน้า"'), '') AS prefix,
          ${done.join(' || ')} AS done`;
}

const nameOf = ({ name }: NamedRow) => volunteerNameKey(name);

/** Without a service unit, a name is told apart inside its tambon. */
const keyOf = (row: NamedRow) => `${row.unit_code || `|${row.tambon}`}|${nameOf(row)}`;

const countJobs = ({ ncds, carb, screened }: Volunteer) =>
  countJobsStarted({ ncdsDone: ncds?.size ?? 0, carbDone: carb?.size ?? 0, screened });

/** Whose item it is cannot be told for a shared name. */
const findMissing = (done: Set<number> | null, columns: readonly string[], sharedBy: number) =>
  done && sharedBy === 1 ? listMissingItems(columns.map((_, item) => done.has(item))) : null;

const emptyFigures = (): VolunteersStarted => ({
  volunteers: [0, 0, 0, 0],
  waiting: [0, 0, 0, 0],
  waitingUnmatched: 0,
});

/**
 * Every อสม. of the area with their work in the three jobs, matched by name (ADR-0025). A chosen
 * tambon hides neither what its อสม. did in another one nor a namesake there. `null` when one of
 * the jobs has no data for the year.
 */
async function loadVolunteers(
  db: D1Database,
  budgetYear: string,
  tambonScope: readonly string[],
  options: AreaOptions,
): Promise<AreaVolunteers | null> {
  const tambons = resolveEffectiveTambonFilter(tambonScope, options.tambonFilter);
  const whereTambon = buildTambonWhereClause(tambons);
  const whereReportTambon = buildTambonWhereClause(resolveEffectiveTambonFilter(tambonScope));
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

  const [syncedRes, ncdsRes, carbRes, waitingRes, screenedRes] = await db.batch([
    db
      .prepare(
        `SELECT module_key FROM sync_meta
         WHERE budget_year = ? AND active_run_id IS NOT NULL
           AND module_key IN ('NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK')`,
      )
      .bind(budgetYear),
    select(sqlReportColumns(NCDS_STATUS_COLUMNS), 'ncds_records', 'NCDS', whereReportTambon),
    select(sqlReportColumns(CARB_STATUS_COLUMNS), 'carb_records', 'CARB', whereReportTambon),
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
    const rowsByKey = new Map<string, { inArea: number; all: number }>();
    for (const row of rows) {
      const key = keyOf(row);
      const volunteer = volunteers.get(key) ?? {
        unitCode: row.unit_code,
        name: '',
        people: 0,
        sharedBy: 0,
        ncds: null,
        carb: null,
        screened: 0,
        waiting: 0,
      };
      volunteers.set(key, volunteer);
      const rowsOfName = rowsByKey.get(key) ?? { inArea: 0, all: 0 };
      rowsByKey.set(key, rowsOfName);
      rowsOfName.all += 1;
      if (tambons === null || tambons.includes(row.tambon)) {
        rowsOfName.inArea += 1;
        volunteer.name ||= normalizeScreenerName(`${row.prefix}${row.name}`);
      }
      volunteer.people = Math.max(volunteer.people, rowsOfName.inArea);
      volunteer.sharedBy = Math.max(volunteer.sharedBy, rowsOfName.all);
      const itemsDone = (volunteer[job] ??= new Set());
      [...row.done].forEach((done, item) => {
        if (done === '1') itemsDone.add(item);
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
    if (volunteer?.sharedBy === 1 && volunteer.people === 1) volunteer.waiting += row.people;
    else unmatched.push({ unitCode: row.unit_code, people: row.people });
  }
  return { volunteers: [...volunteers.values()].filter(({ people }) => people > 0), unmatched };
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
      figures.volunteers[jobs] += volunteer.people;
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

/**
 * Main villages from the registry, for names that `loadVolunteers` found once in the unit. The list
 * of อสม. stays usable without them.
 */
async function readMainVillages(db: D1Database, budgetYear: string, unitCode: string) {
  try {
    const registry = await queryRegistryCounts(db, budgetYear, null, [unitCode]);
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
  options: Omit<AreaOptions, 'unitFilter'> & {
    maskNames: boolean;
    screenerHmacKey: CryptoKey;
    nowMs: number;
  },
): Promise<UnitVolunteersResponse> {
  const area = await loadVolunteers(db, budgetYear, tambonScope, {
    ...options,
    unitFilter: [unitCode],
  });
  const isYearEnded = isBudgetYearEnded(budgetYear, options.nowMs);
  if (!area) {
    return {
      budgetYear,
      unitCode,
      isYearEnded,
      volunteers: null,
      waitingUnmatched: 0,
      registryStatus: null,
    };
  }

  const { status, villageOf } = await readMainVillages(db, budgetYear, unitCode);
  const sorted = area.volunteers.toSorted(
    (a, b) =>
      countJobs(a) - countJobs(b) || b.waiting - a.waiting || a.name.localeCompare(b.name, 'th'),
  );
  return {
    budgetYear,
    unitCode,
    isYearEnded,
    volunteers: await Promise.all(
      sorted.map(async ({ name, people, sharedBy, ncds, carb, screened, waiting }) => {
        const ncdsMissing = findMissing(ncds, NCDS_STATUS_COLUMNS, sharedBy);
        const carbMissing = findMissing(carb, CARB_STATUS_COLUMNS, sharedBy);
        return {
          name: options.maskNames ? maskName(name) : name,
          people,
          sharedBy,
          village: sharedBy === 1 ? villageOf(name) : null,
          ncdsDone: ncds?.size ?? 0,
          carbDone: carb?.size ?? 0,
          notOnReports: [...(ncds ? [] : ['ncds' as const]), ...(carb ? [] : ['carb' as const])],
          ncdsMissing,
          carbMissing,
          nextSteps: findNextSteps({ ncdsMissing, carbMissing, waiting }, isYearEnded),
          screened,
          waiting,
          screenerHash:
            waiting > 0
              ? await computeVolunteerHash(unitCode, name, options.screenerHmacKey)
              : null,
        };
      }),
    ),
    waitingUnmatched: area.unmatched.reduce((sum, { people }) => sum + people, 0),
    registryStatus: status,
  };
}
