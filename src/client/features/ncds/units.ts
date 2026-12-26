import { NCDS_STAGES, readCitizensScreened, type NcdsStage } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { formatUnitName } from '@/lib/unit';
import type { StageStep } from '@/features/report/stage-groups';
import { getStageText, summarizeProgress, type NcdsProgress, type StageGroup } from './progress';
import type { NcdsRecord } from './types';

/** Fill of each stage in stacked bars (DESIGN.md 2.5). */
const STAGE_COLORS: Record<NcdsStage, string> = {
  notStarted: '#a3b0e0',
  selfPending: '#8798d6',
  citizensPending: '#6c80c9',
  advicePending: '#5268b8',
  partial: '#3a4f9e',
  complete: '#1e2e5c',
};

export const getStageSteps = (isRunning: boolean): StageStep[] =>
  NCDS_STAGES.map((stage) => ({
    key: stage,
    short: getStageText(isRunning)[stage],
    color: STAGE_COLORS[stage],
  }));

export interface UnitProgress extends NcdsProgress, StageGroup {
  records: readonly NcdsRecord[];
  tambons: string[];
  /** Citizens screened, from the statuses that state a head count. `null` when none of them does. */
  citizensScreened: number | null;
  /** Volunteers who screened citizens without a head count in the status. */
  withoutHeadCount: number;
}

function countCitizens(rows: readonly NcdsRecord[]) {
  const headCounts = rows.map(readCitizensScreened);
  const withoutHeadCount = headCounts.filter((count) => count === null).length;
  const sum = headCounts.reduce<number>((total, count) => total + (count ?? 0), 0);
  return { citizensScreened: withoutHeadCount > 0 && sum === 0 ? null : sum, withoutHeadCount };
}

/** One entry per service unit. Volunteers whose unit is unknown are counted apart. */
export function summarizeUnits(records: readonly NcdsRecord[]): {
  units: UnitProgress[];
  withoutUnit: number;
} {
  const byCode = new Map<string, NcdsRecord[]>();
  let withoutUnit = 0;
  for (const record of records) {
    const code = String(record.unit_code ?? '').trim();
    if (!code) {
      withoutUnit += 1;
      continue;
    }
    const rows = byCode.get(code);
    if (rows) rows.push(record);
    else byCode.set(code, [record]);
  }

  const units = [...byCode].map(([code, rows]) => ({
    ...summarizeProgress(rows),
    records: rows,
    code,
    name: formatUnitName(String(rows[0]?.['สังกัดหน่วยบริการ'] || code)),
    tambons: [...new Set(rows.map((r) => String(r['ตำบล'] ?? '').trim()))]
      .filter(Boolean)
      .toSorted((a, b) => a.localeCompare(b, 'th')),
    ...countCitizens(rows),
  }));
  return { units, withoutUnit };
}

const shareNotStarted = (unit: NcdsProgress) => (unit.stages.notStarted / unit.total) * 100;
/** Share of all items done; every unit has the same six items, so it ranks overall progress. */
const shareDone = (unit: NcdsProgress) =>
  unit.itemsDone.reduce((sum, done) => sum + done, 0) / unit.total;

/** The unit with the largest share of volunteers who have not started comes first. */
export const sortByNotStarted = (units: readonly UnitProgress[]) =>
  units.toSorted(
    (a, b) => shareNotStarted(b) - shareNotStarted(a) || a.name.localeCompare(b.name, 'th'),
  );

/** The unit that has done the least overall comes first. */
export const sortByProgress = (units: readonly UnitProgress[]) =>
  units.toSorted((a, b) => shareDone(a) - shareDone(b) || a.name.localeCompare(b.name, 'th'));

/** The items done least, unless every item is done equally often. */
function itemPoint({ itemsDone, total }: UnitProgress, isRunning: boolean): string[] {
  const least = Math.min(...itemsDone);
  const items = NCDS_ITEM_LABELS.filter((_, i) => itemsDone[i] === least);
  if (items.length === itemsDone.length) return [];
  const names = `${items.length > 1 ? 'ได้แก่' : 'คือ'} ${joinThaiList(items)}`;
  if (least === 0) return [`งานที่${isRunning ? 'ยัง' : ''}ไม่มี อสม. ทำ ${names}`];
  const figures = `${formatCount(least)} จาก ${formatCount(total)} คน`;
  return [`งานที่มี อสม. ทำน้อยที่สุด ${names} ${items.length > 1 ? 'รายการละ ' : ''}${figures}`];
}

/** What to raise with a unit beyond the figures of its card, from this report only. */
export function buildUnitPoints(unit: UnitProgress, isRunning: boolean): string[] {
  const { advicePending } = unit.stages;
  return [
    ...(advicePending > 0
      ? [
          `อสม. ${formatCount(advicePending)} คนคัดกรองทั้งตนเองและประชาชนแล้ว แต่${getStageText(isRunning).advicePending}`,
        ]
      : []),
    ...itemPoint(unit, isRunning),
  ];
}
