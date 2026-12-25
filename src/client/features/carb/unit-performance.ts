import type { CarbSummaryResponse } from '@/types/api';
import { countDone } from './progress';

const ITEMS = [
  { short: 'นับคาร์บตนเอง', color: '#ea580c' },
  { short: 'นับคาร์บประชาชน', color: '#f59e0b' },
] as const;

export interface CarbUnitPerformanceDatum {
  unit: string;
  total: number;
  averagePercent: number;
  statuses: Array<{ short: string; done: number; percent: number; color: string }>;
}

const roundToTenth = (value: number) => Math.round(value * 10) / 10;

/** Rows of the unit heatmap, lowest first. อสม. without a known unit are left out. */
export function computeUnitPerformance(
  units: CarbSummaryResponse['units'],
): CarbUnitPerformanceDatum[] {
  return units
    .filter((unit) => unit.unitCode !== '' && unit.volunteers > 0)
    .map((unit) => {
      const total = unit.volunteers;
      const done = countDone(unit);
      const statuses = ITEMS.map((item, i) => ({
        ...item,
        done: done[i] ?? 0,
        percent: roundToTenth(((done[i] ?? 0) / total) * 100),
      }));
      const sum = statuses.reduce((a, s) => a + s.percent, 0);
      return {
        unit: unit.unitName,
        total,
        averagePercent: roundToTenth(sum / statuses.length),
        statuses,
      };
    })
    .sort((a, b) => a.averagePercent - b.averagePercent || a.unit.localeCompare(b.unit, 'th'));
}
