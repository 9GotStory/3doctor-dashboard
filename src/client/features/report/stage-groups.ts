/** One step of a stage ramp, in the order of the work: darker = further along. */
export interface StageStep {
  key: string;
  short: string;
  color: string;
}

/** One stacked bar: the อสม. of a service unit, a village or a sex by stage. */
export interface StageGroup {
  code: string;
  name: string;
  total: number;
  /** By `StageStep.key`. */
  stages: Readonly<Record<string, number>>;
}

export type StageBarsMode = 'percent' | 'count';

export const STAGE_AXIS_HEIGHT = 30;
