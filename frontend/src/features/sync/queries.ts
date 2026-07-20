import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const syncStatusQueryOptions = queryOptions({
  queryKey: ['syncStatus'],
  queryFn: () => api.getSyncStatus(),
  refetchInterval: 30_000, // auto-refresh every 30s while on sync console
})
