import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const carbSummaryQueryOptions = (
  budgetYear: string | undefined,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    // Under `carb`, which a finished sync refreshes as a whole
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
