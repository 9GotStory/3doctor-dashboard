import { queryOptions, keepPreviousData } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * elderlyQueryOptions — lightweight overview summary (KPIs + charts + per-unit stats).
 * Wait-list records are fetched lazily via `elderlyWaitQueryOptions` only when the
 * user opens the `รอคัดกรอง` sub-tab (ADR-0011).
 */
export const elderlyQueryOptions = (tambons: string[], budgetYear?: string, units: string[] = []) =>
  queryOptions({
    queryKey: ['elderly', budgetYear ?? '', [...tambons].sort(), [...units].sort()] as const,
    queryFn: () =>
      api.getElderlyJson(
        tambons.length > 0 ? tambons : undefined,
        budgetYear,
        units.length > 0 ? units : undefined,
      ),
    staleTime: 5 * 60 * 1000,
  });

export const elderlyWaitQueryOptions = (params: {
  page: number;
  tambons: string[];
  units: string[];
  village: string;
  search: string;
  sort: string;
  budgetYear?: string;
}) => {
  const sortedTambons = [...params.tambons].sort();
  const sortedUnits = [...params.units].sort();
  return queryOptions({
    queryKey: [
      'elderlyWait',
      params.budgetYear ?? '',
      params.page,
      sortedTambons,
      sortedUnits,
      params.village,
      params.search,
      params.sort,
    ] as const,
    queryFn: () =>
      api.getElderlyWait({
        page: params.page,
        tambons: sortedTambons.length > 0 ? sortedTambons : undefined,
        units: sortedUnits.length > 0 ? sortedUnits : undefined,
        village: params.village || undefined,
        search: params.search || undefined,
        sort: params.sort || undefined,
        budgetYear: params.budgetYear,
      }),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
};

export const elderlyActionPlanQueryOptions = (
  tambons: string[],
  budgetYear?: string,
  units: string[] = [],
) => {
  const sortedTambons = [...tambons].sort();
  const sortedUnits = [...units].sort();
  return queryOptions({
    queryKey: ['elderlyActionPlan', budgetYear ?? '', sortedTambons, sortedUnits] as const,
    queryFn: () =>
      api.getElderlyActionPlan({
        tambons: sortedTambons.length > 0 ? sortedTambons : undefined,
        units: sortedUnits.length > 0 ? sortedUnits : undefined,
        budgetYear,
      }),
    staleTime: 5 * 60 * 1000,
  });
};

export const elderlyScreenedQueryOptions = (
  page: number,
  tambons: string | string[],
  resultFilter: string,
  budgetYear?: string,
  units: string[] = [],
) => {
  const normalizedTambons = Array.isArray(tambons) ? [...tambons].sort() : tambons ? [tambons] : [];
  const normalizedUnits = [...units].sort();

  return queryOptions({
    queryKey: [
      'elderlyScreened',
      budgetYear ?? '',
      page,
      normalizedTambons,
      normalizedUnits,
      resultFilter,
    ] as const,
    queryFn: () =>
      api.getElderlyScreened(
        page,
        normalizedTambons.length > 0 ? normalizedTambons : '',
        resultFilter,
        budgetYear,
        normalizedUnits.length > 0 ? normalizedUnits : undefined,
      ),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData, // smooth pagination
  });
};
