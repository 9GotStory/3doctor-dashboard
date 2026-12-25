import type { ElderlySummaryResponse } from '@/types/api';
import type { StageGroup, StageStep } from '@/features/report/stage-groups';
import { describeShare, formatCount } from '@/features/overview/format';
import type { ElderlyTrait } from '@/lib/dashboard-view';
import { ALIKE, MIN_GROUP } from './group-coverage';
import { getGroupName, type ElderlyTotal } from './progress';
import { NORMAL_COLOR, SCREENED_COLOR, WAITING_COLOR } from './units';

type YearOnYear = NonNullable<ElderlyTotal['yearOnYear']>;

export const TRAIT_NAMES: Record<ElderlyTrait, string> = {
  riskLastYear: 'ปีก่อนพบความเสี่ยง',
  aged80: 'มีอายุ 80 ปีขึ้นไป',
  homebound: 'ติดบ้านหรือติดเตียง',
  noLastYear: 'ไม่มีผลของปีก่อน',
};

/** Normal and at risk are the two parts of the screened; `DESIGN.md` lists the colours. */
export const getOutcomeSteps = (isRunning: boolean): StageStep[] => [
  { key: 'risk', short: 'พบความเสี่ยง', color: SCREENED_COLOR },
  { key: 'normal', short: 'ผลปกติทุกด้าน', color: NORMAL_COLOR },
  { key: 'waiting', short: getGroupName('waiting', isRunning), color: WAITING_COLOR },
  { key: 'notListed', short: 'ไม่มีชื่อในบัญชีแล้ว', color: '#dde3f0' },
];

/** One bar per result of last year, without the results that nobody had. */
export function buildLastYearGroups(yearOnYear: YearOnYear): StageGroup[] {
  const rows = [
    ['risk', 'ปีก่อนพบความเสี่ยง', yearOnYear.risk],
    ['normal', 'ปีก่อนมีผลปกติ', yearOnYear.normal],
    ['noResult', 'ไม่มีผลของปีก่อน', { ...yearOnYear.noResult, notListed: 0 }],
  ] as const;
  return rows
    .map(([code, name, { risk, normal, waiting, notListed }]) => ({
      code,
      name,
      total: risk + normal + waiting + notListed,
      stages: { risk, normal, waiting, notListed },
    }))
    .filter((group) => group.total > 0);
}

/** Fewer screened people say too little about those who still wait. */
const MIN_SCREENED = 30;

/**
 * How many of the people waiting would be at risk if each group of last year's result keeps the
 * share found among its screened people. `null` when a group has too few of them.
 */
export function estimateRisk({ risk, normal, noResult }: YearOnYear): number | null {
  let expected = 0;
  for (const group of [risk, normal, noResult]) {
    if (group.waiting === 0) continue;
    const screened = group.risk + group.normal;
    if (screened < MIN_SCREENED) return null;
    expected += (group.waiting * group.risk) / screened;
  }
  return expected >= 100 ? Math.round(expected / 10) * 10 : Math.round(expected);
}

export const hasLastYearResults = ({ risk, normal }: YearOnYear) =>
  [risk, normal].some((g) => g.risk + g.normal + g.waiting + g.notListed > 0);

function compareWaiting(yearOnYear: YearOnYear, isRunning: boolean): string {
  const groups = buildLastYearGroups(yearOnYear);
  const risk = groups.find((group) => group.code === 'risk');
  const normal = groups.find((group) => group.code === 'normal');
  const waits = getGroupName('waiting', isRunning);
  if (!risk) return 'ไม่มีผู้สูงอายุที่ปีก่อนพบความเสี่ยง';
  const waiting = risk.stages.waiting ?? 0;
  if (waiting === 0) return `ไม่มีผู้ที่ปีก่อนพบความเสี่ยงคนใด${waits}`;
  const share = (waiting / risk.total) * 100;
  const lead = `ผู้ที่ปีก่อนพบความเสี่ยง${waits} ${formatCount(waiting)} คน จาก ${formatCount(risk.total)} คน`;
  if (risk.total < MIN_GROUP) return lead;
  const own = `${lead} คิดเป็น${describeShare(share)}`;
  if (!normal || normal.total < MIN_GROUP) return own;
  const other = ((normal.stages.waiting ?? 0) / normal.total) * 100;
  const relation =
    Math.abs(share - other) < ALIKE ? 'ใกล้เคียงกับ' : share > other ? 'มากกว่า' : 'น้อยกว่า';
  return `${own} ซึ่ง${relation}ผู้ที่ปีก่อนมีผลปกติ (${describeShare(other)})`;
}

/** Whether last year's risk decided who came first, and what the people waiting may still show. */
export function describePriority(
  { yearOnYear, waiting }: Pick<ElderlyTotal, 'yearOnYear' | 'waiting'>,
  isRunning: boolean,
): string {
  if (waiting === 0) {
    return `ผู้สูงอายุในบัญชีได้รับการคัดกรองครบทุกคนแล้ว จึงไม่มีผู้ที่${isRunning ? 'ต้องคัดกรองก่อน' : 'ไม่ได้รับการคัดกรอง'}`;
  }
  if (!yearOnYear) return 'ยังไม่มีข้อมูลของปีก่อน จึงยังไม่ทราบว่าผู้ใดเคยพบความเสี่ยง';
  if (!hasLastYearResults(yearOnYear)) {
    return 'ไม่มีผู้ใดในพื้นที่ที่เลือกมีผลการคัดกรองของปีก่อน จึงยังไม่ทราบว่าผู้ใดเคยพบความเสี่ยง';
  }
  const comparison = compareWaiting(yearOnYear, isRunning);
  if (!isRunning) return comparison;
  const expected = estimateRisk(yearOnYear);
  if (expected === null) {
    return `${comparison} ทั้งนี้ยังมีผู้ที่คัดกรองแล้วน้อยเกินกว่าจะประมาณได้ว่าจะพบความเสี่ยงอีกกี่คน`;
  }
  return `${comparison} หากผู้ที่ยังรอคัดกรองมีผลในสัดส่วนเดียวกับผู้ที่คัดกรองแล้วซึ่งมีผลของปีก่อนแบบเดียวกัน ${expected > 0 ? `คาดว่าจะพบความเสี่ยงอีกประมาณ ${formatCount(expected)} คน` : 'คาดว่าจะไม่พบความเสี่ยงเพิ่ม'}`;
}

/** Why nobody can be found by a dependency group. */
export const explainRegistry = (status: ElderlySummaryResponse['registryStatus']) =>
  status === 'failed' ? 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ' : 'ยังไม่มีข้อมูลจากฐานข้อมูล อสม.';

export interface PriorityGroup {
  trait: ElderlyTrait;
  name: string;
  /** `null` when the source is missing. */
  people: number | null;
  reason: string;
}

export function buildPriorityGroups(
  { priority, registry }: Pick<ElderlyTotal, 'priority' | 'registry'>,
  registryStatus: ElderlySummaryResponse['registryStatus'],
  isRunning: boolean,
): PriorityGroup[] {
  const { riskLastYear, aged80, homebound } = priority;
  const should = isRunning ? 'จึงควรคัดกรองซ้ำก่อนผู้อื่น' : 'และไม่ได้รับการคัดกรองซ้ำ';
  return [
    {
      trait: 'riskLastYear',
      name: TRAIT_NAMES.riskLastYear,
      people: riskLastYear?.people ?? null,
      reason: riskLastYear
        ? riskLastYear.threeOrMore > 0
          ? `เคยพบความเสี่ยงแล้ว ${should} ในจำนวนนี้ ${formatCount(riskLastYear.threeOrMore)} คนพบตั้งแต่ 3 ด้านขึ้นไป`
          : `เคยพบความเสี่ยงแล้ว ${should}`
        : 'ยังไม่มีข้อมูลของปีก่อน',
    },
    {
      trait: 'aged80',
      name: TRAIT_NAMES.aged80,
      people: aged80.people,
      reason: aged80.riskLastYear
        ? `เป็นกลุ่มที่มีอายุมากที่สุด ในจำนวนนี้ ${formatCount(aged80.riskLastYear)} คนพบความเสี่ยงในปีก่อนด้วย`
        : 'เป็นกลุ่มที่มีอายุมากที่สุดในบัญชี',
    },
    {
      trait: 'homebound',
      name: TRAIT_NAMES.homebound,
      people: homebound,
      reason: registry
        ? `เดินทางมารับการคัดกรองเองได้ยาก แบ่งเป็นติดบ้าน ${formatCount(registry.dependency.homebound.waiting)} คน และติดเตียง ${formatCount(registry.dependency.bedridden.waiting)} คน`
        : explainRegistry(registryStatus),
    },
  ];
}
