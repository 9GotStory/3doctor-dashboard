import type { DashboardOverviewResponse } from '@/types/api';
import { formatCount } from '../format';
import { CARB_ITEM_LABELS, NCDS_ITEM_LABELS } from '../roster';
import type { startWords } from '../volunteer-start';

type Totals = DashboardOverviewResponse['totals'];

export interface PaceRow {
  id: string;
  kind: 'job' | 'item' | 'gap';
  name: string;
  /** `null` = the year has no data for this job. */
  percent: number | null;
  note: string;
  previousPercent?: number | null;
}

/** The three jobs and, when `withItems`, the items inside NCDs and CARB. */
export function buildPaceRows(
  totals: Totals,
  previous: Totals | undefined,
  withItems: boolean,
  { notStarted, notScreened }: ReturnType<typeof startWords>,
): PaceRow[] {
  const job = (row: Omit<PaceRow, 'kind'>): PaceRow => ({ kind: 'job', ...row });
  const items = (
    labels: readonly string[],
    done: readonly number[],
    total: number,
    previousDone: readonly number[] = [],
    previousTotal = 0,
  ): PaceRow[] =>
    withItems && total > 0
      ? labels.map((name, i) => ({
          id: name,
          kind: 'item',
          name,
          percent: ((done[i] ?? 0) / total) * 100,
          note: `${formatCount(done[i] ?? 0)} จาก ${formatCount(total)} คน`,
          previousPercent:
            previousTotal > 0 ? ((previousDone[i] ?? 0) / previousTotal) * 100 : null,
        }))
      : [];
  const gap = (id: string): PaceRow[] =>
    withItems ? [{ id, kind: 'gap', name: '', percent: null, note: '' }] : [];

  return [
    job({
      id: 'elderly',
      name: 'คัดกรองผู้สูงอายุ',
      percent: totals.elderlyCoveragePercent,
      note: `${notScreened} ${formatCount(totals.elderlyWait)} คน`,
      previousPercent: previous?.elderlyCoveragePercent,
    }),
    ...gap('gap-ncds'),
    job({
      id: 'ncds',
      name: '5 บทบาท NCDs',
      percent: totals.ncdsAvgPercent,
      note: `อสม. ที่${notStarted} ${formatCount(totals.ncdsNotStarted)} คน`,
      previousPercent: previous?.ncdsAvgPercent,
    }),
    ...items(
      NCDS_ITEM_LABELS,
      totals.ncdsDone,
      totals.ncdsTotal,
      previous?.ncdsDone,
      previous?.ncdsTotal,
    ),
    ...gap('gap-carb'),
    job({
      id: 'carb',
      name: 'นับคาร์บ',
      percent: totals.carbAvgPercent,
      note: `อสม. ที่${notStarted} ${formatCount(totals.carbNotStarted)} คน`,
      previousPercent: previous?.carbAvgPercent,
    }),
    ...items(
      CARB_ITEM_LABELS,
      totals.carbDone,
      totals.carbTotal,
      previous?.carbDone,
      previous?.carbTotal,
    ),
  ];
}

/** Known before the chart loads, so its placeholder takes the same room. */
export function paceChartHeight(rows: readonly PaceRow[]): number {
  return rows.length * (rows.length > 3 ? 29 : 40) + 62;
}
