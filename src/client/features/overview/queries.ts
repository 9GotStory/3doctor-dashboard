import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { WorkPeriod } from '@/types/api';

/** Long enough to go through the people of an อสม. and find the tab as it was with Back. */
const GC_TIME = 30 * 60 * 1000;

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
    gcTime: GC_TIME,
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
    gcTime: GC_TIME,
  });

export const dashboardTrendsQueryOptions = (
  budgetYear?: string,
  days: WorkPeriod = 7,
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
    gcTime: GC_TIME,
  });

export const volunteersStartedQueryOptions = (
  budgetYear?: string,
  tambons: string[] = [],
  units: string[] = [],
) =>
  queryOptions({
    queryKey: [
      'volunteersStarted',
      budgetYear ?? '',
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () => api.getVolunteersStarted({ budgetYear, tambons, units }),
    staleTime: 5 * 60 * 1000,
    gcTime: GC_TIME,
  });

export const unitVolunteersQueryOptions = (
  budgetYear: string,
  unitCode: string,
  tambons: string[],
) =>
  queryOptions({
    queryKey: ['unitVolunteers', budgetYear, unitCode, [...tambons].sort()] as const,
    queryFn: () => api.getUnitVolunteers({ budgetYear, unitCode, tambons }),
    staleTime: 5 * 60 * 1000,
    gcTime: GC_TIME,
  });
