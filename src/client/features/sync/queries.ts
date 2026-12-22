import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const budgetYearsQueryOptions = queryOptions({
  queryKey: ['budgetYears'] as const,
  queryFn: () => api.getBudgetYears(),
  staleTime: 10 * 60 * 1000,
  retry: 1,
});

export const syncStatusQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['syncStatus', budgetYear ?? ''] as const,
    queryFn: () => api.getSyncStatus(budgetYear),
    refetchInterval: 30_000, // auto-refresh every 30s while on sync console
  });

export const personalSyncStatusQueryOptions = queryOptions({
  queryKey: ['personalSyncStatus'] as const,
  queryFn: () => api.getPersonalSyncStatus(),
  refetchInterval: 30_000,
});
