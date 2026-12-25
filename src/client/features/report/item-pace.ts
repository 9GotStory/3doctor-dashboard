/** One item of a report: how many volunteers did it, against the end of the year before. */
export interface ItemPace {
  name: string;
  /** Used where the chart leaves too little room for `name`. */
  short?: string;
  done: number;
  percent: number;
  /** `null` = the year before has no data. */
  previousPercent: number | null;
}

/** Known before the chart loads, so its placeholder takes the same room. */
export const itemPaceChartHeight = (rows: number) => rows * 40 + 56;

export function buildItemPace(
  items: ReadonlyArray<Pick<ItemPace, 'name' | 'short'>>,
  now: { total: number; itemsDone: readonly number[] },
  last: { total: number; itemsDone: readonly number[] } | null,
): ItemPace[] {
  return items.map((item, i) => {
    const done = now.itemsDone[i] ?? 0;
    return {
      ...item,
      done,
      percent: now.total > 0 ? (done / now.total) * 100 : 0,
      previousPercent: last ? ((last.itemsDone[i] ?? 0) / last.total) * 100 : null,
    };
  });
}
