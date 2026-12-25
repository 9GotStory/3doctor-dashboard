const PAGE_SIZE = 50;

/** One page of a list that is already in memory. A page past the end gives the last page. */
export function paginate<T>(all: readonly T[], requested: number) {
  const pages = Math.ceil(all.length / PAGE_SIZE);
  const page = Math.max(1, Math.min(requested, pages));
  return {
    items: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: all.length,
    page,
    pages,
  };
}
