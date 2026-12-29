import { getUnitOnView, type AreaChoice } from '@/lib/unit-on-view';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { formatCount } from './format';

type UnitRow = DashboardOverviewUnitRow;

const hasRows = (row: UnitRow) =>
  row.ncdsTotal + row.carbTotal + row.elderlyScreened + row.elderlyWait > 0;

/** The row of the one unit on view. This tab also lists the units of the area without data. */
export function getOnlyUnit(units: readonly UnitRow[], area: AreaChoice): UnitRow | undefined {
  const mapped = units.filter((row) => !row.isUnmapped);
  const codesOf = (rows: readonly UnitRow[]) => rows.map((row) => row.unitCode);
  const code = getUnitOnView(area, codesOf(mapped.filter(hasRows)), codesOf(mapped));
  return mapped.find((row) => row.unitCode === code);
}

/** Positions in `ncdsDone` and `carbDone`, which keep the order of the source columns. */
export const NCDS_ITEM_LABELS = [
  'คัดกรองตนเอง',
  'คัดกรองประชาชน',
  'ให้คำแนะนำ',
  'สร้าง อสค.',
  'เยี่ยมบ้าน',
  'ร่วมรณรงค์',
] as const;
export const CARB_ITEM_LABELS = ['นับของตนเอง', 'นับให้ประชาชน'] as const;
const HOME_VISIT = 4;
const CAMPAIGN = 5;
export const COUNT_CITIZENS = 1;

export type RosterFilter = 'all' | 'slow' | 'wait' | 'visit' | 'carb';

export const ROSTER_FILTERS: ReadonlyArray<{ key: RosterFilter; label: string }> = [
  { key: 'all', label: 'ทุกหน่วยบริการ' },
  { key: 'slow', label: 'ช้ากว่าเวลาทั้ง 3 งาน' },
  { key: 'wait', label: 'รอคัดกรองมากที่สุด' },
  { key: 'visit', label: 'ยังไม่มีผลงานเยี่ยมบ้านและรณรงค์' },
  { key: 'carb', label: 'ยังไม่นับคาร์บให้ประชาชน' },
];

/** The fewest units that together hold two thirds of the elderly backlog. */
export function unitsHoldingMostWaiting(rows: readonly UnitRow[]): Set<string> {
  const total = rows.reduce((sum, r) => sum + r.elderlyWait, 0);
  const codes = new Set<string>();
  let held = 0;
  for (const row of rows.toSorted((a, b) => b.elderlyWait - a.elderlyWait)) {
    if (held * 3 >= total * 2) break;
    held += row.elderlyWait;
    codes.add(row.unitCode);
  }
  return codes;
}

export function describeMostWaiting(rows: readonly UnitRow[]): string {
  const codes = unitsHoldingMostWaiting(rows);
  const sum = (list: readonly UnitRow[]) => list.reduce((n, r) => n + r.elderlyWait, 0);
  const held = sum(rows.filter((r) => codes.has(r.unitCode)));
  return `รอคัดกรองรวมกัน ${formatCount(held)} จาก ${formatCount(sum(rows))} คน`;
}

export function matchesFilter(
  row: UnitRow,
  filter: RosterFilter,
  context: { elapsedPercent: number; rows: readonly UnitRow[] },
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'slow':
      return [row.elderlyCoveragePercent, row.ncdsAvgPercent, row.carbAvgPercent].every(
        (percent) => percent !== null && percent < context.elapsedPercent,
      );
    case 'wait':
      return unitsHoldingMostWaiting(context.rows).has(row.unitCode);
    case 'visit':
      return row.ncdsTotal > 0 && !row.ncdsDone[HOME_VISIT] && !row.ncdsDone[CAMPAIGN];
    case 'carb':
      return row.carbTotal > 0 && !row.carbDone[COUNT_CITIZENS];
  }
}

export type RosterSort = 'progress' | 'wait' | 'ncds' | 'carb' | 'name';

export const ROSTER_SORTS: ReadonlyArray<{ key: RosterSort; label: string }> = [
  { key: 'progress', label: 'ความคืบหน้ารวม จากน้อยไปมาก' },
  { key: 'wait', label: 'ผู้สูงอายุที่รอคัดกรอง จากมากไปน้อย' },
  { key: 'ncds', label: 'อสม. ที่ยังไม่เริ่มงาน NCDs จากมากไปน้อย' },
  { key: 'carb', label: 'อสม. ที่ยังไม่เริ่มงานนับคาร์บ จากมากไปน้อย' },
  { key: 'name', label: 'ชื่อหน่วยบริการ ตามลำดับอักษร' },
];

/** Sort value in ascending order, or `null` for a unit without data, which always comes last. */
function sortValue(row: UnitRow, sort: Exclude<RosterSort, 'name'>): number | null {
  switch (sort) {
    case 'progress': {
      const percents = [row.elderlyCoveragePercent, row.ncdsAvgPercent, row.carbAvgPercent].filter(
        (percent) => percent !== null,
      );
      return percents.length === 0
        ? null
        : percents.reduce((sum, percent) => sum + percent, 0) / percents.length;
    }
    case 'wait':
      return row.elderlyCoveragePercent === null ? null : -row.elderlyWait;
    case 'ncds':
      return row.ncdsTotal === 0 ? null : -row.ncdsNotStarted;
    case 'carb':
      return row.carbTotal === 0 ? null : -row.carbNotStarted;
  }
}

export function sortUnits(rows: readonly UnitRow[], sort: RosterSort): UnitRow[] {
  const byName = (a: UnitRow, b: UnitRow) => a.unitName.localeCompare(b.unitName, 'th');
  if (sort === 'name') return rows.toSorted(byName);
  return rows.toSorted((a, b) => {
    const valueA = sortValue(a, sort);
    const valueB = sortValue(b, sort);
    if (valueA === valueB) return byName(a, b);
    if (valueA === null) return 1;
    if (valueB === null) return -1;
    return valueA - valueB;
  });
}
