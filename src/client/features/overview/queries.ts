import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const dashboardUnitsQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['dashboardUnits', budgetYear ?? ''] as const,
    queryFn: () => api.getDashboardUnits(budgetYear),
    staleTime: 10 * 60 * 1000,
  });

export const dashboardOverviewQueryOptions = (
  budgetYear?: string,
  tambons: string[] = [],
  units: string[] = [],
) =>
  queryOptions({
    queryKey: [
      'dashboardOverview',
      budgetYear ?? '',
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () =>
      api.getDashboardOverview({
        budgetYear,
        tambons: tambons.length > 0 ? tambons : undefined,
        units: units.length > 0 ? units : undefined,
      }),
    staleTime: 5 * 60 * 1000,
  });
