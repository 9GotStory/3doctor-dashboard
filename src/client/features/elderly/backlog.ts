import { SCREENER_STATES } from '@shared/index';
import type { ElderlyTotal } from './progress';

/** The last column of the histogram: this many people or more. */
export const TOP_BACKLOG_BIN = 15;

type States = ElderlyTotal['volunteers'];
type Backlog = ElderlyTotal['backlog'];

export const sumVolunteers = (states: States) =>
  SCREENER_STATES.reduce((sum, state) => sum + states[state].volunteers, 0);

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
