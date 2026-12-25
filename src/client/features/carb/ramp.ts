import { CARB_STAGES, type CarbStage } from '@shared/index';
import type { StageStep } from '@/features/report/stage-groups';
import { getStageText } from './progress';

/** The four steps of the stage ramp on this tab (DESIGN.md §2.5): darker = further along. */
export const CARB_RAMP: Record<CarbStage, string> = {
  notStarted: '#a3b0e0',
  selfOnly: '#6c80c9',
  citizensOnly: '#3a4f9e',
  complete: '#1e2e5c',
};

export const getStageSteps = (isRunning: boolean): StageStep[] =>
  CARB_STAGES.map((stage) => ({
    key: stage,
    short: getStageText(stage, isRunning).short,
    color: CARB_RAMP[stage],
  }));
