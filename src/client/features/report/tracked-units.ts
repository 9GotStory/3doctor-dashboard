/** One bar per service unit: a share done, with last year's result as a marker. */
export interface TrackedUnit {
  code: string;
  name: string;
  /** `null` = unknown, never 0. */
  percent: number | null;
  previousPercent: number | null;
  /** The tooltip under the name. */
  lines: readonly string[];
  /** Short text after the figure, where there is room. */
  note?: string;
}

export const TRACK_NOTE_WIDTH = 100;
