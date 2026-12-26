import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardUnitDetailQueryOptions } from './queries';

/** The counts behind one service unit. `containerRef` takes the focus once a retry succeeds. */
export function useUnitDetail<T extends HTMLElement>(
  budgetYear: string,
  unitCode: string,
  tambons: string[],
  enabled: boolean,
) {
  const containerRef = useRef<T>(null);
  const query = useQuery({
    ...dashboardUnitDetailQueryOptions(budgetYear, unitCode, tambons),
    enabled,
  });
  const detail = query.data && !query.data.error ? query.data : undefined;

  async function retry() {
    if (query.isFetching) return;
    const result = await query.refetch();
    if (result.isSuccess && !result.data.error) containerRef.current?.focus();
  }

  return {
    containerRef,
    detail,
    // Counted, not `isError`: a retry sets the query back to pending and would unmount its own button
    failed: !detail && (query.errorUpdateCount > 0 || Boolean(query.data?.error)),
    isPending: query.isPending,
    isFetching: query.isFetching,
    retry,
  };
}
