import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const carbQueryOptions = queryOptions({
  queryKey: ['carb'],
  queryFn: () => api.getCarbJson(),
  staleTime: 5 * 60 * 1000,
})
