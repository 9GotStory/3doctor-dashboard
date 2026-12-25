import { useState } from 'react';

/** The page of a list that starts again at the first one when `scope` changes. */
export function usePage(scope: string): [number, (page: number) => void] {
  const [chosen, setChosen] = useState({ scope, page: 1 });
  // Forgotten, not only passed over: it must not return when a filter is removed again
  if (chosen.scope !== scope) setChosen({ scope, page: 1 });
  return [chosen.scope === scope ? chosen.page : 1, (page: number) => setChosen({ scope, page })];
}

const PAGE_SIZE = 50;

/** One page of a list that is here as a whole. */
export function takePage<T>(rows: readonly T[], page: number) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  return { rows: rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), page: current, pages };
}
