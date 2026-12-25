import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const carbQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['carb', budgetYear ?? ''] as const,
    queryFn: () => api.getCarbJson(budgetYear),
    staleTime: 5 * 60 * 1000,
  });

export const carbSummaryQueryOptions = (
  budgetYear: string | undefined,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    // Under `carb`, so that a finished sync refreshes it together with the list
    queryKey: [
      'carb',
      'summary',
      budgetYear ?? '',
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () => api.getCarbSummary({ budgetYear, tambons, units }),
    staleTime: 5 * 60 * 1000,
  });
