import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const ncdsQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['ncds', budgetYear ?? ''] as const,
    queryFn: () => api.getNcdsJson(budgetYear),
    staleTime: 5 * 60 * 1000,
  });
