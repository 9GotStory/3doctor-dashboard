import type { PersonalSnapshotsResponse, RegistrySnapshotCounts } from '@shared/index';
import { formatBangkokDate } from './dashboard';
import { groupOfUnit, hasOsk, isAged, loadRegistry, type RegistryPerson } from './personal-people';

/** Weekly aggregates per service unit (`personal_unit_snapshots`, ADR-0022). Head counts only. */

const COLUMNS = {
  people: 'people',
  aged60: 'aged60',
  aged80: 'aged80',
  homebound: 'homebound',
  bedridden: 'bedridden',
  dependentsWithoutThreeDoctors: 'dependents_without_three_doctors',
  aged60WithoutGroup: 'aged60_without_group',
  missingDoctor1: 'missing_doctor1',
  missingDoctor2: 'missing_doctor2',
  missingDoctor3: 'missing_doctor3',
  withPhone: 'with_phone',
  withDisease: 'with_disease',
  homes: 'homes',
  homesWithOsk: 'homes_with_osk',
} as const satisfies Record<keyof RegistrySnapshotCounts, string>;

const FIELDS = Object.keys(COLUMNS) as (keyof RegistrySnapshotCounts)[];

/** A year of weekly refreshes. Older ones stay in the table. */
const MAX_SNAPSHOTS = 53;

const emptyCounts = () =>
  Object.fromEntries(FIELDS.map((field) => [field, 0])) as RegistrySnapshotCounts;

function addPerson(counts: RegistrySnapshotCounts, person: RegistryPerson) {
  const [no1, no2, no3] = person.missingDoctors;
  const add = (field: keyof RegistrySnapshotCounts, isCounted: boolean) => {
    if (isCounted) counts[field] += 1;
  };
  add('people', true);
  add('aged60', isAged(person, 60));
  add('aged80', isAged(person, 80));
  add('homebound', person.group === 'homebound');
  add('bedridden', person.group === 'bedridden');
  add('dependentsWithoutThreeDoctors', person.dependent && (no1 || no2 || no3));
  add('aged60WithoutGroup', isAged(person, 60) && person.group === null);
  add('missingDoctor1', no1);
  add('missingDoctor2', no2);
  add('missingDoctor3', no3);
  add('withPhone', person.phone);
  add('withDisease', person.disease);
}

/** A refresh takes one to two hours. An older start would let old scans pass for this one. */
const MAX_REFRESH_MS = 24 * 60 * 60 * 1000;

/**
 * Of the active people, how many may wait for details. A few fail for their own reasons each week.
 * More than this would show as a drop in every count.
 */
const MAX_WAITING_SHARE = 0.01;

/**
 * Whether the refresh that started then reached everybody. Another scan during the refresh does no
 * harm: it sees people again.
 */
async function isRefreshComplete(db: D1Database, startedMs: number, nowMs: number) {
  if (startedMs > nowMs || nowMs - startedMs > MAX_REFRESH_MS) return false;
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS active,
              COALESCE(SUM(list_synced_at < ?), 0) AS unseen,
              COALESCE(SUM(detail_synced_at IS NULL), 0) AS waiting
       FROM personal_records
       WHERE is_active = 1`,
    )
    // Same format as the stored timestamps, which compare as text
    .bind(new Date(startedMs).toISOString())
    .first<{ active: number; unseen: number; waiting: number }>();
  return (
    row !== null &&
    row.active > 0 &&
    row.unseen === 0 &&
    row.waiting <= row.active * MAX_WAITING_SHARE
  );
}

/**
 * Keeps the aggregates of a completed refresh under the day on which it started. A second refresh
 * on the same day replaces that day. `null` when the refresh is not complete: nothing is written.
 */
export async function captureRegistrySnapshot(
  db: D1Database,
  startedMs: number,
  nowMs: number,
): Promise<{ snapshotDate: string; unitCount: number } | null> {
  if (!(await isRefreshComplete(db, startedMs, nowMs))) return null;

  const { units, people, households } = await loadRegistry(db, nowMs);
  // Every working unit gets a row, so that a unit without people differs from one not yet there
  const rows = new Map(units.all.map((unit) => [unit.code, emptyCounts()]));
  const countsOf = (unit: { code: string } | null) => {
    const code = unit?.code ?? '';
    const counts = rows.get(code) ?? emptyCounts();
    rows.set(code, counts);
    return counts;
  };
  for (const person of people) addPerson(countsOf(person.unit), person);
  for (const home of households) {
    const counts = countsOf(home.unit);
    counts.homes += 1;
    if (hasOsk(home)) counts.homesWithOsk += 1;
  }

  const snapshotDate = formatBangkokDate(startedMs);
  const capturedAt = new Date(nowMs).toISOString();
  const insertSql = `
    INSERT INTO personal_unit_snapshots (
      snapshot_date, unit_code, captured_at, ${FIELDS.map((field) => COLUMNS[field]).join(', ')}
    ) VALUES (?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`;
  // One transaction: a failure keeps what the day had before
  await db.batch([
    db.prepare('DELETE FROM personal_unit_snapshots WHERE snapshot_date = ?').bind(snapshotDate),
    ...[...rows].map(([code, counts]) =>
      db
        .prepare(insertSql)
        .bind(snapshotDate, code, capturedAt, ...FIELDS.map((field) => counts[field])),
    ),
  ]);
  return { snapshotDate, unitCount: rows.size };
}

type SnapshotRow = RegistrySnapshotCounts & {
  date: string;
  code: string;
  name: string | null;
  hospcode9: string | null;
};

/** The snapshots of the last year, oldest first: `GET /api/personal/snapshots`. */
export async function queryRegistrySnapshots(db: D1Database): Promise<PersonalSnapshotsResponse> {
  const { results } = await db
    .prepare(
      `SELECT s.snapshot_date AS date, s.unit_code AS code, u.name, u.hospcode9,
              ${FIELDS.map((field) => `s.${COLUMNS[field]} AS ${field}`).join(', ')}
       FROM personal_unit_snapshots s
       LEFT JOIN units u ON u.code = s.unit_code
       WHERE s.snapshot_date IN (
         SELECT DISTINCT snapshot_date FROM personal_unit_snapshots
         ORDER BY snapshot_date DESC LIMIT ${MAX_SNAPSHOTS}
       )
       ORDER BY s.snapshot_date, s.unit_code = '', s.unit_code`,
    )
    .all<SnapshotRow>();

  const snapshots = new Map<string, PersonalSnapshotsResponse['snapshots'][number]>();
  for (const { date, code, name, hospcode9, ...counts } of results) {
    const snapshot = snapshots.get(date) ?? { date, units: [] };
    snapshots.set(date, snapshot);
    // A unit that has been deleted since then still has its code
    const unit = code
      ? { key: hospcode9 || code, code, hospcode9: hospcode9 ?? '', name: name ?? code }
      : null;
    snapshot.units.push({ ...groupOfUnit(unit), ...counts });
  }
  return { snapshots: [...snapshots.values()] };
}
