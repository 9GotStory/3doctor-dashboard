import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

/**
 * useAuth — current authenticated user (or null if not signed in).
 * Polling: refetch on window focus to catch session expiry quickly.
 */
export function useAuth() {
  return useQuery({
    queryKey: ['auth'],
    queryFn: async () => {
      const me = await api.getMe()
      return me.authorized ? me : null
    },
    staleTime: 5 * 60 * 1000, // 5 min
    retry: false,
  })
}
