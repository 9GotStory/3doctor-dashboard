import type { CarbStage } from '@shared/index';
import { formatCount } from '@/features/overview/format';
import { buildStageRows, countStarted, type CarbTotal } from './progress';

/** Stages of those who count for citizens, and of those who do not yet. */
const STARTED = ['citizensOnly', 'complete'] as const satisfies CarbStage[];
const WAITING = ['notStarted', 'selfOnly'] as const satisfies CarbStage[];

/** Shares this close, in percentage points, count as equal. */
const SAME_SHARE = 3;

type Care = NonNullable<CarbTotal['care']>;
type CareField = keyof Care['stages']['complete'];

const sumStages = (care: Care, stages: readonly CarbStage[], field: CareField) =>
  stages.reduce((sum, stage) => sum + care.stages[stage][field], 0);

/**
 * People in care, by whether their อสม. counts for citizens. All figures cover only the อสม. found
 * in the registry.
 */
export interface CareReach {
  matched: number;
  waiting: number;
  started: number;
  /** Of `started`, with อสม. whose status says how many they counted for; the rest is unknown. */
  startedStated: number;
  /** Of `startedStated`. */
  reached: number;
}

/** `null` when either side has อสม. but the registry knows none of them: half a picture misleads. */
export function summarizeReach(total: CarbTotal): CareReach | null {
  const { care } = total;
  if (!care) return null;
  const started = sumStages(care, STARTED, 'volunteers');
  const waiting = sumStages(care, WAITING, 'volunteers');
  const allStarted = countStarted(total);
  if ((allStarted > 0 && started === 0) || (total.volunteers > allStarted && waiting === 0)) {
    return null;
  }
  return {
    matched: started + waiting,
    waiting: sumStages(care, WAITING, 'people'),
    started: sumStages(care, STARTED, 'people'),
    startedStated: sumStages(care, STARTED, 'peopleStated'),
    reached: sumStages(care, STARTED, 'citizensReached'),
  };
}

/** Which registry the figures come from, and how many อสม. they cover. */
export function describeCoverage(reach: CareReach, volunteers: number, isRunning: boolean): string {
  const registry = isRunning ? 'ทะเบียน 3 หมอล่าสุด' : 'ทะเบียน 3 หมอปัจจุบัน ไม่ใช่ของปีงบประมาณนั้น';
  const matched =
    reach.matched < volunteers
      ? ` จาก อสม. ทั้งหมด ${formatCount(volunteers)} คน จับคู่กับทะเบียนได้ ${formatCount(reach.matched)} คน`
      : '';
  return `จำนวนผู้ที่อยู่ในความดูแลมาจาก${registry}${matched}`;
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
  if (!reach || reach.startedStated === 0) return lead;

  const depth = `นับได้ร้อยละ ${((reach.reached / reach.startedStated) * 100).toFixed(1)} ของผู้ที่อยู่ในความดูแลของตน`;
  if (everyone) return `${lead} โดย${depth}`;

  const uncountedStarted = reach.startedStated - reach.reached;
  const uncounted = reach.waiting + uncountedStarted;
  if (uncounted === 0) return lead;
  const isStarting = reach.waiting >= uncountedStarted;
  const largest = isStarting ? reach.waiting : uncountedStarted;
  const share = (largest / uncounted) * 100;
  const waiting = `อสม. ที่${yet}ไม่ได้นับให้ประชาชน`;
  const partly = `อสม. ที่นับให้ประชาชนแล้วแต่${yet}ไม่ครบ`;
  const people = `ผู้ที่${yet}ไม่ได้รับการนับคาร์บ ${formatCount(uncounted)} คน`;
  if (share - 50 < SAME_SHARE) {
    return `${people} อยู่ในความดูแลของ ${waiting} และ ${partly} ในจำนวนใกล้เคียงกัน`;
  }
  const portion = largest === uncounted ? 'ทั้งหมด' : `ส่วนใหญ่ (ร้อยละ ${share.toFixed(1)}) `;
  const verdict = `${people} ${portion}อยู่ในความดูแลของ ${isStarting ? waiting : partly}`;
  return isStarting ? `${verdict} ส่วน อสม. ที่นับให้ประชาชนแล้ว ${depth}` : `${verdict} โดย${depth}`;
}

export interface FollowUpGroup {
  key: string;
  name: string;
  count: number;
  /** The group's own last year; `null` when that year is unknown or the group is empty. */
  note: string | null;
}

/** กลุ่มที่ควรติดตาม (GLOSSARY.md): those who do not count for citizens, readiest first. */
export function buildFollowUpGroups(total: CarbTotal, isRunning: boolean): FollowUpGroup[] {
  const { yearOnYear, lastYear } = total;
  const before = isRunning ? 'ปีก่อน' : 'ปีก่อนหน้า';

  function describeBefore(stage?: (typeof WAITING)[number]): string | null {
    if (!yearOnYear || !lastYear) return null;
    const known = stage && yearOnYear.returning[stage];
    if (!known || known.volunteers === 0) return `กลุ่มนี้ไม่มีผลงานของ${before}ให้เทียบ`;
    const who = `${before} อสม. ในกลุ่มนี้ที่เทียบได้ ${formatCount(known.volunteers)} คน`;
    return known.citizensCountedLastYear === 0
      ? `${who} ไม่ได้นับคาร์บให้ประชาชน`
      : `${who} นับคาร์บให้ประชาชนรวม ${formatCount(known.citizensCountedLastYear)} คน`;
  }

  const rows = new Map(buildStageRows(total, isRunning).map((row) => [row.key, row]));
  const groups = [
    { key: 'selfOnly', note: describeBefore('selfOnly') },
    { key: 'listedBefore', note: describeBefore('notStarted') },
    { key: 'new', note: describeBefore() },
    // Stands for the two above when the year before is unknown
    { key: 'notStarted', note: null },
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
  const lead =
    waiting === 0
      ? 'อสม. ทุกคนนับคาร์บให้ประชาชนแล้ว'
      : `อสม. ที่${yet}ไม่ได้นับคาร์บให้ประชาชนมี ${formatCount(waiting)} คน จาก ${formatCount(total.volunteers)} คน`;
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
  if (diabetes === 0) {
    return 'ไม่มีผู้ป่วยเบาหวานที่บันทึกไว้ในความดูแลของ อสม. ที่จับคู่กับทะเบียน 3 หมอได้';
  }

  const yet = isRunning ? 'ยัง' : '';
  const ofDiabetes = sumStages(care, STARTED, 'diabetes');
  const ofPeople = sumStages(care, STARTED, 'people');
  const holders = sumStages(care, WAITING, 'volunteersWithDiabetes');
  const waiting =
    holders > 0
      ? `อสม. ที่${yet}ไม่ได้นับคาร์บให้ประชาชน ${formatCount(holders)} คน มีผู้ป่วยเบาหวานในความดูแลรวม ${formatCount(diabetes - ofDiabetes)} คน`
      : '';
  // With everyone on one side there is nothing to compare
  if (ofPeople === 0) return waiting;
  const withStarted = 'อยู่ในความดูแลของ อสม. ที่นับคาร์บให้ประชาชนแล้ว';
  if (ofPeople === people) return `ผู้ป่วยเบาหวานทุกคน (${formatCount(diabetes)} คน) ${withStarted}`;

  const share = (ofDiabetes / diabetes) * 100;
  const shareOfAll = (ofPeople / people) * 100;
  const compared = `สัดส่วนของผู้ที่อยู่ในความดูแลทั้งหมด (ร้อยละ ${shareOfAll.toFixed(1)})`;
  const verdict = () => {
    if (diabetes < MIN_DIABETES) {
      return `ผู้ป่วยเบาหวาน ${formatCount(ofDiabetes)} คน จาก ${formatCount(diabetes)} คน ${withStarted} แต่จำนวนผู้ป่วยน้อยเกินกว่าจะเทียบเป็นสัดส่วน`;
    }
    const figures = `ผู้ป่วยเบาหวานร้อยละ ${share.toFixed(1)} ${withStarted}`;
    return Math.abs(share - shareOfAll) < SAME_SHARE
      ? `${figures} ใกล้เคียงกับ${compared} จึงไม่พบว่างานเริ่มจากผู้ป่วยเบาหวานก่อน`
      : `${figures} ซึ่ง${share > shareOfAll ? 'สูง' : 'ต่ำ'}กว่า${compared}`;
  };
  return [verdict(), waiting].filter(Boolean).join(' ');
}
