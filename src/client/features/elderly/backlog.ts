import { SCREENER_STATES } from '@shared/index';
import { describeShare, formatCount } from '@/features/overview/format';
import { nameWaitingPeople, type ElderlyTotal } from './progress';

/** The last column of the histogram: this many people or more. */
export const TOP_BACKLOG_BIN = 15;

type States = ElderlyTotal['volunteers'];
type Backlog = ElderlyTotal['backlog'];

export const sumVolunteers = (states: States) =>
  SCREENER_STATES.reduce((sum, state) => sum + states[state].volunteers, 0);

/** Who holds the people still waiting: อสม. who have started, or those who have not. */
export function describeBacklog(
  states: States,
  /** People waiting whose row names no อสม. */
  withoutVolunteer: number,
  isRunning: boolean,
): string {
  const { finished, partWay, notStarted } = states;
  const total = sumVolunteers(states);
  const yet = isRunning ? 'ยัง' : '';
  const waiting = partWay.waiting + notStarted.waiting;
  const waits = isRunning ? 'ผู้ที่ยังรอคัดกรอง' : 'ผู้ที่ไม่ได้รับการคัดกรอง';

  if (finished.volunteers === total) {
    return `อสม. ทั้ง ${formatCount(total)} คนคัดกรองผู้สูงอายุในความรับผิดชอบครบแล้ว`;
  }
  if (notStarted.volunteers === total) {
    return `${yet}ไม่มี อสม. คนใดเริ่มคัดกรอง จากทั้งหมด ${formatCount(total)} คน มี${waits} ${formatCount(waiting)} คน`;
  }

  const started = finished.volunteers + partWay.volunteers;
  const finishedShare = (finished.volunteers / started) * 100;
  const finishers = `คัดกรองครบแล้ว ${formatCount(finished.volunteers)} คน คิดเป็น${describeShare(finishedShare)}`;
  if (notStarted.volunteers === 0) {
    return `อสม. ทั้ง ${formatCount(total)} คนเริ่มคัดกรองแล้ว ในจำนวนนี้${finishers} ${waits} ${formatCount(waiting)} คนอยู่ในความรับผิดชอบของ อสม. ที่คัดกรองแล้วบางส่วน ${formatCount(partWay.volunteers)} คน`;
  }
  const idleShare = (notStarted.waiting / waiting) * 100;
  const conclusion =
    isRunning && finishedShare > 50 && idleShare > 50
      ? ' งานจึงค้างอยู่ที่การเริ่มต้นมากกว่าความเร็วหลังเริ่ม'
      : '';
  return `อสม. ที่เริ่มคัดกรองแล้ว ${formatCount(started)} คน ${finishers} ส่วน อสม. ที่${yet}ไม่ได้คัดกรองผู้ใด ${formatCount(notStarted.volunteers)} คน รับผิดชอบ${waits} ${formatCount(notStarted.waiting)} คน คิดเป็น${describeShare(idleShare)} ของ${waits}${withoutVolunteer > 0 ? 'ซึ่งบัญชีระบุชื่อ อสม.' : 'ทั้งหมด'}${conclusion}`;
}

export interface BacklogBin {
  waiting: number;
  volunteers: number;
}

export function buildBacklogBins(backlog: Backlog): BacklogBin[] {
  const bins = Array.from({ length: TOP_BACKLOG_BIN }, (_, i) => ({
    waiting: i + 1,
    volunteers: 0,
  }));
  for (const { waiting, volunteers } of backlog) {
    bins[Math.min(waiting, TOP_BACKLOG_BIN) - 1]!.volunteers += volunteers;
  }
  return bins;
}

/** The smallest number of people that at least `share` of the อสม. do not exceed. */
function findQuantile(backlog: Backlog, share: number): number {
  const goal = backlog.reduce((sum, b) => sum + b.volunteers, 0) * share;
  let passed = 0;
  for (const { waiting, volunteers } of backlog) {
    passed += volunteers;
    if (passed >= goal) return waiting;
  }
  return 0;
}

/** `backlog` in ascending order, with somebody in it. */
export function describeSpread(backlog: Backlog, isRunning: boolean): string {
  const volunteers = backlog.reduce((sum, b) => sum + b.volunteers, 0);
  const lead = `นับเฉพาะ อสม. ${formatCount(volunteers)} คนที่${isRunning ? 'ยังมีผู้รอคัดกรอง' : 'คัดกรองไม่ครบ'}`;
  const most = backlog.at(-1)?.waiting ?? 0;
  const waits = nameWaitingPeople(isRunning);
  if (backlog.length === 1) return `${lead} แต่ละคนมี${waits} ${formatCount(most)} คน`;
  // More than half of all อสม. are between the quartiles, both included
  const [low, high] = [findQuantile(backlog, 0.25), findQuantile(backlog, 0.75)];
  const range = low === high ? formatCount(low) : `${formatCount(low)} ถึง ${formatCount(high)}`;
  return `${lead} เกินครึ่งมี${waits}คนละ ${range} คน และมากที่สุดคนละ ${formatCount(most)} คน`;
}
