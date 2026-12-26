import type { ElderlySummaryResponse } from '@/types/api';
import type { StageGroup, StageStep } from '@/features/report/stage-groups';
import { formatCount } from '@/features/overview/format';
import type { ElderlyTrait } from '@/lib/dashboard-view';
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

/** What the people waiting may still show; `null` when there is nothing to expect. */
export function describeEstimate(
  { yearOnYear, waiting }: Pick<ElderlyTotal, 'yearOnYear' | 'waiting'>,
  isRunning: boolean,
): string | null {
  if (!isRunning || waiting === 0 || !yearOnYear || !hasLastYearResults(yearOnYear)) return null;
  const expected = estimateRisk(yearOnYear);
  return expected ? `คาดว่าจะพบความเสี่ยงในผู้รอคัดกรองอีกประมาณ ${formatCount(expected)} คน` : null;
}

/** Why nobody can be found by a dependency group. */
export const explainRegistry = (status: ElderlySummaryResponse['registryStatus']) =>
  status === 'failed' ? 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ' : 'ยังไม่มีข้อมูลจากฐานข้อมูล อสม.';

export interface PriorityGroup {
  trait: ElderlyTrait;
  name: string;
  /** `null` when the source is missing. */
  people: number | null;
  /** What the count does not say. */
  detail: string | null;
}

export function buildPriorityGroups(
  { priority, registry }: Pick<ElderlyTotal, 'priority' | 'registry'>,
  registryStatus: ElderlySummaryResponse['registryStatus'],
): PriorityGroup[] {
  const { riskLastYear, aged80, homebound } = priority;
  const among = (count: number, what: string) =>
    count > 0 ? `ในจำนวนนี้ ${formatCount(count)} คน${what}` : null;
  return [
    {
      trait: 'riskLastYear',
      name: TRAIT_NAMES.riskLastYear,
      people: riskLastYear?.people ?? null,
      detail: riskLastYear ? among(riskLastYear.threeOrMore, 'พบตั้งแต่ 3 ด้านขึ้นไป') : 'ไม่มีข้อมูลของปีก่อน',
    },
    {
      trait: 'aged80',
      name: TRAIT_NAMES.aged80,
      people: aged80.people,
      detail: among(aged80.riskLastYear ?? 0, 'พบความเสี่ยงในปีก่อนด้วย'),
    },
    {
      trait: 'homebound',
      name: TRAIT_NAMES.homebound,
      people: homebound,
      detail: registry
        ? `ติดบ้าน ${formatCount(registry.dependency.homebound.waiting)} คน และติดเตียง ${formatCount(registry.dependency.bedridden.waiting)} คน`
        : explainRegistry(registryStatus),
    },
  ];
}
