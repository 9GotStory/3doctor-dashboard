import { NCDS_STATUS_COLUMNS } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { formatUnitName } from '@/lib/unit';
import { summarizeProgress, type NcdsProgress } from './progress';
import type { NcdsRecord } from './types';

/** Fill of each stage in stacked bars, in the order of `NCDS_STAGES` (DESIGN.md 2.5). */
export const STAGE_COLORS = [
  '#a3b0e0',
  '#8798d6',
  '#6c80c9',
  '#5268b8',
  '#3a4f9e',
  '#1e2e5c',
] as const;
export const UNIT_AXIS_HEIGHT = 30;

export interface UnitProgress extends NcdsProgress {
  code: string;
  name: string;
  tambons: string[];
  /** Citizens screened, as written in the status, for example `ดำเนินการสำเร็จ (3 คน)`. */
  citizensScreened: number;
}

export function readCitizensScreened(record: NcdsRecord): number {
  const match = /\(([\d,]+)\s*คน\)/.exec(String(record[NCDS_STATUS_COLUMNS[1]] ?? ''));
  return match?.[1] ? Number(match[1].replaceAll(',', '')) : 0;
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
    code,
    name: formatUnitName(String(rows[0]?.['สังกัดหน่วยบริการ'] || code)),
    tambons: [...new Set(rows.map((r) => String(r['ตำบล'] ?? '').trim()))]
      .filter(Boolean)
      .toSorted((a, b) => a.localeCompare(b, 'th')),
    citizensScreened: rows.reduce((sum, r) => sum + readCitizensScreened(r), 0),
  }));
  return { units, withoutUnit };
}

export const shareNotStarted = (unit: NcdsProgress) => (unit.stages.notStarted / unit.total) * 100;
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

/** Answers the heading of the unit section: where the most volunteers have yet to start. */
export function describeUnits(units: readonly UnitProgress[], isRunning: boolean): string {
  const most = Math.max(...units.map(shareNotStarted));
  if (most === 0) return 'อสม. ของทุกหน่วยบริการเริ่มงานแล้ว';
  const top = units.filter((unit) => shareNotStarted(unit) === most);
  const idle = `อสม. ซึ่ง${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มงาน`;
  if (top.length === units.length) {
    return `ทุกหน่วยบริการมีสัดส่วน ${idle}เท่ากัน คือ ร้อยละ ${most.toFixed(1)}`;
  }
  const names =
    top.length > 3
      ? `หน่วยบริการ ${top.length} แห่ง`
      : joinThaiList(top.map((unit) => unit.name)).trim();
  return `หน่วยบริการที่มีสัดส่วน ${idle}มากที่สุด คือ ${names} ร้อยละ ${most.toFixed(1)}`;
}

function notStartedPoint(
  unit: UnitProgress,
  units: readonly UnitProgress[],
  isRunning: boolean,
): string {
  const { notStarted } = unit.stages;
  if (notStarted === 0) return 'อสม. ทุกคนเริ่มงานแล้ว';
  if (notStarted === unit.total) {
    return isRunning ? 'ยังไม่มี อสม. คนใดเริ่มงาน' : 'ไม่มี อสม. คนใดเริ่มงาน';
  }
  const text = `อสม. ${formatCount(notStarted)} คน จาก ${formatCount(unit.total)} คน ${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มงานรายการใดเลย`;
  if (units.length < 2) return text;
  const rank = units.filter((other) => shareNotStarted(other) > shareNotStarted(unit)).length + 1;
  return `${text} คิดเป็นสัดส่วนมากเป็นอันดับ ${rank} จากหน่วยบริการ ${units.length} แห่ง`;
}

function itemPoint({ itemsDone, total }: UnitProgress, isRunning: boolean): string {
  const nounsOf = (count: number) =>
    joinThaiList(NCDS_ITEM_LABELS.filter((_, i) => itemsDone[i] === count).map((n) => `การ${n}`));
  const least = Math.min(...itemsDone);
  if (least === 0) {
    const none = itemsDone.filter((done) => done === 0).length;
    const verb = `${isRunning ? 'ยัง' : ''}ไม่มี อสม. คนใดทำ`;
    return none === 1 ? `${verb}${nounsOf(0)}` : `${verb}งาน ${none} รายการ ได้แก่ ${nounsOf(0)}`;
  }
  const tied = itemsDone.filter((done) => done === least).length;
  const figures = `${tied > 1 ? 'รายการละ ' : ''}${formatCount(least)} คน จาก ${formatCount(total)} คน`;
  return tied === itemsDone.length
    ? `ทุกรายการมี อสม. ทำแล้วเท่ากัน ${figures}`
    : `รายการที่มีผู้ทำน้อยที่สุดคือ${nounsOf(least)} มี อสม. ทำแล้ว ${figures}`;
}

/** What to raise with a unit, from this report only. */
export function buildUnitPoints(
  unit: UnitProgress,
  units: readonly UnitProgress[],
  isRunning: boolean,
): string[] {
  const { stages, total } = unit;
  if (stages.complete === total) return ['อสม. ทุกคนทำครบทั้ง 6 รายการแล้ว'];
  const points = [notStartedPoint(unit, units, isRunning)];
  if (stages.notStarted === total) return points;

  if (stages.selfPending > 0) {
    const text = `อสม. ${formatCount(stages.selfPending)} คนคัดกรองประชาชนแล้ว แต่`;
    points.push(
      isRunning ? `${text}ยังไม่ได้คัดกรองตนเอง ซึ่งเป็นรายการที่ทำได้ทันที` : `${text}ไม่ได้คัดกรองตนเอง`,
    );
  }
  if (stages.advicePending > 0) {
    const text = `อสม. ${formatCount(stages.advicePending)} คนคัดกรองทั้งตนเองและประชาชนแล้ว`;
    points.push(isRunning ? `${text} งานที่ควรทำต่อคือการให้คำแนะนำ` : `${text} แต่ไม่ได้ให้คำแนะนำ`);
  }
  points.push(itemPoint(unit, isRunning));
  return points;
}
