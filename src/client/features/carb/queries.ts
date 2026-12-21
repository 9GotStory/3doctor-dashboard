import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const carbQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['carb', budgetYear ?? ''] as const,
    queryFn: () => api.getCarbJson(budgetYear),
    staleTime: 5 * 60 * 1000,
  });
