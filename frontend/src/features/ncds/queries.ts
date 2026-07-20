import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const ncdsQueryOptions = queryOptions({
  queryKey: ['ncds'],
  queryFn: () => api.getNcdsJson(),
  staleTime: 5 * 60 * 1000,
})
