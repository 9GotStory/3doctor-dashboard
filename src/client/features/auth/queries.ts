import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * Auth query — current authenticated user (or null).
 * Polling: staleTime 5 min so we don't re-fetch on every focus.
 */
export const authQueryOptions = queryOptions({
  queryKey: ['auth'],
  queryFn: async () => {
    const me = await api.getMe();
    return me.authorized ? me : null;
  },
  staleTime: 5 * 60 * 1000,
  retry: false,
});
