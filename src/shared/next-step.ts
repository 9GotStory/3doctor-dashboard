/**
 * Missing items and ขั้นต่อไป of one อสม. (ADR-0028). The Worker applies these rules and a page only
 * puts the answer into words. They state what the data shows, never why.
 */
export interface NextSteps {
  /** Do these items, by position in the status columns of the job. */
  ncds: { kind: 'items'; items: number[] } | null;
  carb: { kind: 'items'; items: number[] } | null;
  /** Screen the elderly people still waiting. */
  elderly: { kind: 'screen'; people: number } | null;
}

/** Positions of the items not done, in the order of the source. */
export const listMissingItems = (done: readonly boolean[]): number[] =>
  done.flatMap((isDone, item) => (isDone ? [] : [item]));

/** What is left of the three jobs; `null` for a job in which it is not known. */
export interface WorkLeft {
  ncdsMissing: readonly number[] | null;
  carbMissing: readonly number[] | null;
  waiting: number;
}

/**
 * The first NCDs item not done, every นับคาร์บ item not done, and the people waiting. `null` where
 * nothing is left, and for every job of a fiscal year that has ended.
 */
export function findNextSteps(
  { ncdsMissing, carbMissing, waiting }: WorkLeft,
  isYearEnded: boolean,
): NextSteps {
  if (isYearEnded) return { ncds: null, carb: null, elderly: null };
  const doItems = (items: readonly number[] = []): NextSteps['ncds'] =>
    items.length > 0 ? { kind: 'items', items: [...items] } : null;
  return {
    ncds: doItems(ncdsMissing?.slice(0, 1)),
    carb: doItems(carbMissing ?? []),
    elderly: waiting > 0 ? { kind: 'screen', people: waiting } : null,
  };
}
