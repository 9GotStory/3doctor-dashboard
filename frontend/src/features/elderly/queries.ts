import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const elderlyQueryOptions = queryOptions({
  queryKey: ['elderly'],
  queryFn: () => api.getElderlyJson(),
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
