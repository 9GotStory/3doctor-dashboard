import { queryOptions, keepPreviousData } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * elderlyQueryOptions — factory accepting multi-tambon and multi-unit filters.
 * Arrays are sorted in the queryKey for order-independent TanStack Query cache hits.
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
