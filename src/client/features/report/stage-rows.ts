/** One bar of the header: a ขั้นของงาน and the volunteers in it. */
export interface StageRow {
  key: string;
  name: string;
  /** Used where the bar is too narrow for `name`. */
  short: string;
  count: number;
}

/** Known before the chart loads, so its placeholder takes the same room. */
export const stageChartHeight = (rows: number, wide: boolean) => rows * (wide ? 40 : 54);
