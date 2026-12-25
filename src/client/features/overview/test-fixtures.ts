import type { DashboardOverviewUnitRow } from '@/types/api';

/** Synthetic overview row of a unit without any data; pass `figures` for what the test needs. */
export function makeUnitRow(
  unitCode: string,
  figures: Partial<DashboardOverviewUnitRow>,
): DashboardOverviewUnitRow {
  return {
    unitCode,
    unitName: `หน่วย ${unitCode}`,
    tambon: 'บ้านกลาง',
    coveredTambons: ['บ้านกลาง'],
    villageCount: 1,
    ncdsTotal: 0,
    ncdsAvgPercent: null,
    ncdsDone: [0, 0, 0, 0, 0, 0],
    ncdsNotStarted: 0,
    carbTotal: 0,
    carbAvgPercent: null,
    carbDone: [0, 0],
    carbNotStarted: 0,
    elderlyScreened: 0,
    elderlyNormal: 0,
    elderlyRisk: 0,
    elderlyWait: 0,
    elderlyCoveragePercent: null,
    elderlyRiskPercent: null,
    ...figures,
  };
}
