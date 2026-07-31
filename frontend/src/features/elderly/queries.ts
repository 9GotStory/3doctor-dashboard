import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

/**
 * elderlyQueryOptions — factory accepting a tambon filter.
 *
 * Per TanStack Query best practice: the filter value is part of the queryKey,
 * so each tambon gets independent caching + automatic refetch on change.
 * Switching A → B → A: third switch is a cache hit (instant).
 *
 * @param tambon - '' for all subdistricts, or a specific tambon name
 */
export const elderlyQueryOptions = (tambon: string) =>
  queryOptions({
    queryKey: ['elderly', tambon],
    queryFn: () => api.getElderlyJson(tambon || undefined),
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
    placeholderData: (prev) => prev, // smooth pagination
  })
