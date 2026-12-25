import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const ncdsQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['ncds', budgetYear ?? ''] as const,
    queryFn: () => api.getNcdsJson(budgetYear),
    staleTime: 5 * 60 * 1000,
  });

export const ncdsLastYearQueryOptions = (budgetYear: string, tambons: string[], units: string[]) =>
  queryOptions({
    // Under `ncds`, so that a finished sync refreshes it together with the list
    queryKey: ['ncds', 'last-year', budgetYear, tambons, units] as const,
    queryFn: () => api.getNcdsLastYear({ budgetYear, tambons, units }),
    staleTime: 5 * 60 * 1000,
  });
