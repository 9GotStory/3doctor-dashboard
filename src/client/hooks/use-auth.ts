import { useQuery } from '@tanstack/react-query';
import { authQueryOptions } from '@/features/auth/queries';

/**
 * useAuth — current authenticated user (or null if not signed in).
 * Polling: refetch on window focus to catch session expiry quickly.
 */
export function useAuth() {
  return useQuery(authQueryOptions);
}
