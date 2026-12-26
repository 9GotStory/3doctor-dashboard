import { RISK_SHARE_BINS } from '@shared/index';
import { formatCount } from '@/features/overview/format';
import type { StageGroup, StageStep } from '@/features/report/stage-groups';
import { formatUnitName } from '@/lib/unit';
import type { ResultsUnit } from './results';
import { NORMAL_COLOR, SCREENED_COLOR } from './units';

const LAST_BIN = RISK_SHARE_BINS - 1;

export interface ShareBin {
  /** For the axis. */
  name: string;
  /** What the อสม. of the column recorded. */
  longName: string;
  volunteers: number;
  /** One of the two ends: the same result for everyone. */
  isUniform: boolean;
}

function nameBin(bin: number): Pick<ShareBin, 'name' | 'longName'> {
  if (bin === 0) return { name: '0', longName: 'ทุกคนมีผลปกติ' };
  if (bin === LAST_BIN) return { name: '100', longName: 'ทุกคนพบความเสี่ยง' };
  const to = bin * 10;
  const from = to - 10;
  if (bin === 1) return { name: '1–10', longName: 'พบความเสี่ยงไม่เกิน 10%' };
  return bin === LAST_BIN - 1
    ? { name: '91–99', longName: `พบความเสี่ยงมากกว่า ${from}% แต่ไม่ถึง 100%` }
    : { name: `${from + 1}–${to}`, longName: `พบความเสี่ยงมากกว่า ${from}% ถึง ${to}%` };
}

export const buildShareBins = (riskShares: readonly number[]): ShareBin[] =>
  riskShares.map((volunteers, bin) => ({
    ...nameBin(bin),
    volunteers,
    isUniform: bin === 0 || bin === LAST_BIN,
  }));

/** อสม. who recorded both results. */
export const MIXED_COLOR = '#6c80c9';

export const UNIFORM_STEPS: readonly StageStep[] = [
  { key: 'risk', short: 'บันทึกว่าทุกคนพบความเสี่ยง', color: SCREENED_COLOR },
  { key: 'normal', short: 'บันทึกว่าทุกคนมีผลปกติ', color: NORMAL_COLOR },
];

/** The units with such อสม., those with most of them first. */
export function buildUniformGroups(units: readonly ResultsUnit[]): {
  groups: StageGroup[];
  /** Units where nobody recorded one result for everyone. */
  others: number;
} {
  const known = units.filter((unit) => unit.unitCode !== '');
  const groups = known
    .map(({ unitCode, unitName, screeners: { compared, uniform } }): StageGroup => {
      const stages = { risk: uniform.risk.volunteers, normal: uniform.normal.volunteers };
      return {
        code: unitCode,
        name: formatUnitName(unitName),
        total: stages.risk + stages.normal,
        stages,
        note: `จาก ${formatCount(compared)} คน`,
      };
    })
    .filter((group) => group.total > 0)
    .toSorted((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'th'));
  return { groups, others: known.length - groups.length };
}
