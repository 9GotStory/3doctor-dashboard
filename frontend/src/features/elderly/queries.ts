import { queryOptions, keepPreviousData } from '@tanstack/react-query'
import { api } from '@/lib/api'

/**
 * elderlyQueryOptions — factory accepting multi-tambon filter.
 *
 * Per TanStack Query best practice: the filter value is part of the queryKey,
 * so each tambon combination gets independent caching + automatic refetch.
 *
 * Array is SORTED in the queryKey — context7 confirms partialMatchKey compares
 * element-by-element, so ['A','B'] ≠ ['B','A']. Sorting ensures order-
 * independent cache hits (user toggling A then B = same as B then A).
 *
 * @param tambons - empty array for all subdistricts, or specific tambon names
 */
export const elderlyQueryOptions = (tambons: string[]) =>
  queryOptions({
    queryKey: ['elderly', [...tambons].sort()],
    queryFn: () => api.getElderlyJson(tambons.length > 0 ? tambons : undefined),
    staleTime: 5 * 60 * 1000,
  })

export const elderlyScreenedQueryOptions = (
  page: number,
  tambon: string,
  resultFilter: string
) =>
  queryOptions({
    queryKey: ['elderlyScreened', page, tambon, resultFilter],
    queryFn: () => api.getElderlyScreened(page, tambon, resultFilter),
    staleTime: 5 * 60 * 1000,
    placeholderData: keepPreviousData, // smooth pagination
  })
