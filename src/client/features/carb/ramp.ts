import type { CarbStage } from '@shared/index';

/** The four steps of the stage ramp on this tab (DESIGN.md §2.5): darker = further along. */
export const CARB_RAMP: Record<CarbStage, string> = {
  notStarted: '#a3b0e0',
  selfOnly: '#6c80c9',
  citizensOnly: '#3a4f9e',
  complete: '#1e2e5c',
};
