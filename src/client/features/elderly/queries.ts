import { queryOptions, keepPreviousData } from '@tanstack/react-query';
import type { ElderlyGroup } from '@shared/index';
import { api } from '@/lib/api';

const STALE_TIME = 5 * 60 * 1000;

/** Under `elderly`, which a finished sync refreshes as a whole, like the next one. */
export const elderlySummaryQueryOptions = (
  budgetYear: string | undefined,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    queryKey: [
      'elderly',
      'summary',
      budgetYear ?? '',
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () => api.getElderlySummary({ budgetYear, tambons, units }),
    staleTime: STALE_TIME,
    // The Worker adds up each area, so a filter asks again; the page stays until the answer
    placeholderData: keepPreviousData,
  });

export const elderlyPeopleQueryOptions = ({
  budgetYear,
  tambons,
  units,
  group,
  page,
}: {
  budgetYear: string;
  tambons: string[];
  units: string[];
  group: ElderlyGroup;
  page: number;
}) =>
  queryOptions({
    queryKey: [
      'elderly',
      'people',
      budgetYear,
      [...tambons].sort(),
      [...units].sort(),
      group,
      page,
    ] as const,
    queryFn: () => api.getElderlyPeople({ budgetYear, tambons, units, group, page }),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });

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
