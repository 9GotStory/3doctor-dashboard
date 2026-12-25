import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const dashboardUnitsQueryOptions = (budgetYear?: string) =>
  queryOptions({
    queryKey: ['dashboardUnits', budgetYear ?? ''] as const,
    queryFn: () => api.getDashboardUnits(budgetYear),
    staleTime: 10 * 60 * 1000,
  });

export type TrendDaysRange = 30 | 90 | 365;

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

export const dashboardUnitDetailQueryOptions = (
  budgetYear: string,
  unitCode: string,
  tambons: string[],
) =>
  queryOptions({
    queryKey: ['dashboardUnitDetail', budgetYear, unitCode, [...tambons].sort()] as const,
    queryFn: () => api.getDashboardUnitDetail({ budgetYear, unitCode, tambons }),
    staleTime: 5 * 60 * 1000,
  });

export const dashboardTrendsQueryOptions = (
  budgetYear?: string,
  days: TrendDaysRange = 30,
  tambons: string[] = [],
  units: string[] = [],
) =>
  queryOptions({
    queryKey: [
      'dashboardTrends',
      budgetYear ?? '',
      days,
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () =>
      api.getDashboardTrends({
        budgetYear,
        days,
        tambons: tambons.length > 0 ? tambons : undefined,
        units: units.length > 0 ? units : undefined,
      }),
    staleTime: 5 * 60 * 1000,
  });
