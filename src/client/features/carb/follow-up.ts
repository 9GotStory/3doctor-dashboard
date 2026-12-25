import type { CarbStage } from '@shared/index';
import { formatCount } from '@/features/overview/format';
import { buildStageRows, isCountUnstated, type CarbTotal } from './progress';

/** Stages of those who count for citizens, and of those who do not yet. */
const STARTED = ['citizensOnly', 'complete'] as const satisfies CarbStage[];
const WAITING = ['notStarted', 'selfOnly'] as const satisfies CarbStage[];

/** Shares this close, in percentage points, count as equal. */
const SAME_SHARE = 3;

type Care = NonNullable<CarbTotal['care']>;
type CareField = keyof Care['stages']['complete'];

const sumStages = (care: Care, stages: readonly CarbStage[], field: CareField) =>
  stages.reduce((sum, stage) => sum + care.stages[stage][field], 0);

export const countStarted = ({ stages }: Pick<CarbTotal, 'stages'>) =>
  stages.citizensOnly + stages.complete;

const formatShare = (part: number, whole: number) => ((part / whole) * 100).toFixed(1);

/** People in care, by whether their อสม. counts for citizens and how many of them that reaches. */
export interface CareReach {
  /** อสม. found in the registry; the figures below cover these only. */
  matched: number;
  waiting: number;
  started: number;
  /** Of `started`; `null` when no status says how many. */
  reached: number | null;
}

/** `null` when no อสม. on view is found in the registry. */
export function summarizeReach(total: CarbTotal): CareReach | null {
  const { care } = total;
  const matched = care ? sumStages(care, [...WAITING, ...STARTED], 'volunteers') : 0;
  if (!care || matched === 0) return null;
  return {
    matched,
    waiting: sumStages(care, WAITING, 'people'),
    started: sumStages(care, STARTED, 'people'),
    reached: isCountUnstated(total) ? null : sumStages(care, STARTED, 'reached'),
  };
}

/** Says from the figures whether more of the uncounted people are with those who have not started. */
export function describeBottleneck(
  total: CarbTotal,
  reach: CareReach | null,
  isRunning: boolean,
): string {
  const started = countStarted(total);
  const yet = isRunning ? 'ยัง' : '';
  if (started === 0) return `${yet}ไม่มี อสม. คนใดนับคาร์บให้ประชาชน`;

  const everyone = started === total.volunteers;
  const lead = everyone
    ? 'อสม. ทุกคนนับคาร์บให้ประชาชนแล้ว'
    : `อสม. ${formatCount(started)} คน จาก ${formatCount(total.volunteers)} คน นับคาร์บให้ประชาชนแล้ว`;
  if (!reach || reach.reached === null) return lead;

  const depth =
    reach.started > 0
      ? `นับได้ร้อยละ ${formatShare(reach.reached, reach.started)} ของผู้ที่อยู่ในความดูแลของตน`
      : null;
  if (everyone) return depth ? `${lead} โดย${depth}` : lead;

  const uncountedStarted = reach.started - reach.reached;
  const uncounted = reach.waiting + uncountedStarted;
  if (uncounted === 0) return lead;
  const isStarting = reach.waiting >= uncountedStarted;
  const share = ((isStarting ? reach.waiting : uncountedStarted) / uncounted) * 100;
  const waiting = `อสม. ที่${yet}ไม่ได้เริ่มนับให้ประชาชน`;
  const partly = `อสม. ที่เริ่มแล้วแต่${yet}นับได้ไม่ครบ`;
  const verdict =
    share - 50 < SAME_SHARE
      ? `ผู้ที่${yet}ไม่ได้รับการนับคาร์บอยู่กับ ${waiting} และ ${partly} ในจำนวนใกล้เคียงกัน`
      : `ผู้ที่${yet}ไม่ได้รับการนับคาร์บส่วนใหญ่ (ร้อยละ ${share.toFixed(1)}) อยู่กับ ${isStarting ? waiting : partly}`;
  return depth ? `${verdict} ส่วน อสม. ที่เริ่มแล้ว ${formatCount(started)} คน ${depth}` : verdict;
}

export interface FollowUpGroup {
  key: string;
  name: string;
  count: number;
  /** What is known about the group; `null` when nothing is. */
  note: string | null;
}

/** กลุ่มที่ควรติดตาม (GLOSSARY.md): those who do not count for citizens, readiest first. */
export function buildFollowUpGroups(total: CarbTotal, isRunning: boolean): FollowUpGroup[] {
  const { yearOnYear, lastYear } = total;
  const before = isRunning ? 'ปีก่อน' : 'ปีก่อนหน้า';
  const rows = new Map(buildStageRows(total, isRunning).map((row) => [row.key, row]));

  function note(stage: (typeof WAITING)[number]): string | null {
    const known = lastYear && yearOnYear?.returning[stage];
    return known && known.volunteers > 0
      ? `${before} อสม. ${formatCount(known.volunteers)} คนในกลุ่มนี้นับคาร์บให้ประชาชนรวม ${formatCount(known.citizensCountedLastYear)} คน`
      : null;
  }

  const groups = [
    { key: 'selfOnly', note: note('selfOnly') },
    { key: 'listedBefore', note: note('notStarted') },
    { key: 'new', note: `กลุ่มนี้ไม่มีผลงานของ${before}ให้เทียบ` },
    { key: 'notStarted', note: note('notStarted') },
  ];
  return groups.flatMap(({ key, note }) => {
    const row = rows.get(key);
    return row
      ? [{ key, name: row.name, count: row.count, note: row.count > 0 ? note : null }]
      : [];
  });
}

export function describeFollowUp(total: CarbTotal, isRunning: boolean): string {
  const waiting = total.volunteers - countStarted(total);
  const yet = isRunning ? 'ยัง' : '';
  if (waiting === 0) return 'อสม. ทุกคนนับคาร์บให้ประชาชนแล้ว';
  const lead = `อสม. ที่${yet}ไม่ได้นับคาร์บให้ประชาชนมี ${formatCount(waiting)} คน จาก ${formatCount(total.volunteers)} คน`;
  const shortfall = total.yearOnYear
    ? Object.values(total.yearOnYear.returning).reduce((sum, group) => sum + group.shortfall, 0)
    : 0;
  return isRunning && shortfall > 0
    ? `${lead} หาก อสม. ที่เทียบกับปีก่อนได้ทุกคนทำได้อย่างน้อยเท่ากับที่ตนเองเคยทำ จะมีประชาชนได้รับการนับคาร์บเพิ่มอีก ${formatCount(shortfall)} คน`
    : lead;
}

/** Below this many people with diabetes, a share moves too much with each of them. */
const MIN_DIABETES = 30;

/** Whether people with diabetes are with อสม. who have started more often than others in care. */
export function describeDiabetes(care: Care, isRunning: boolean): string {
  const diabetes = sumStages(care, [...WAITING, ...STARTED], 'diabetes');
  const people = sumStages(care, [...WAITING, ...STARTED], 'people');
  if (diabetes === 0) return 'ไม่มีผู้ป่วยเบาหวานที่บันทึกไว้ในความดูแลของ อสม. ในพื้นที่นี้';

  const yet = isRunning ? 'ยัง' : '';
  const ofDiabetes = sumStages(care, STARTED, 'diabetes');
  const ofPeople = sumStages(care, STARTED, 'people');
  const holders = sumStages(care, WAITING, 'volunteersWithDiabetes');
  const waiting =
    holders > 0
      ? ` อสม. ที่${yet}ไม่ได้นับคาร์บให้ประชาชน ${formatCount(holders)} คน มีผู้ป่วยเบาหวานในความดูแลรวม ${formatCount(diabetes - ofDiabetes)} คน`
      : '';
  // With everyone on one side there is nothing to compare
  if (ofPeople === 0) return waiting.trim();
  if (ofPeople === people) {
    return `ผู้ป่วยเบาหวานทั้ง ${formatCount(diabetes)} คน อยู่กับ อสม. ที่นับคาร์บให้ประชาชนแล้ว`;
  }
  if (diabetes < MIN_DIABETES) {
    return `ผู้ป่วยเบาหวาน ${formatCount(ofDiabetes)} คน จาก ${formatCount(diabetes)} คน อยู่กับ อสม. ที่นับคาร์บให้ประชาชนแล้ว จำนวนผู้ป่วยน้อยเกินกว่าจะเทียบสัดส่วนกับผู้ที่อยู่ในความดูแลทั้งหมด${waiting}`;
  }
  const share = (ofDiabetes / diabetes) * 100;
  const shareOfAll = (ofPeople / people) * 100;
  const figures = `ผู้ป่วยเบาหวานร้อยละ ${share.toFixed(1)} อยู่กับ อสม. ที่นับคาร์บให้ประชาชนแล้ว`;
  const compared = `ผู้ที่อยู่ในความดูแลทั้งหมด (ร้อยละ ${shareOfAll.toFixed(1)})`;
  const verdict =
    Math.abs(share - shareOfAll) < SAME_SHARE
      ? `ใกล้เคียงกับ${compared} จึงไม่พบว่างานเริ่มจากผู้ป่วยเบาหวานก่อน`
      : `ซึ่ง${share > shareOfAll ? 'สูง' : 'ต่ำ'}กว่า${compared}`;
  return `${figures} ${verdict}${waiting}`;
}
