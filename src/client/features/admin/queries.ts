import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const ADMIN_QUERY_ROOT = ['admin'] as const;

export const adminOverviewQueryOptions = queryOptions({
  queryKey: [...ADMIN_QUERY_ROOT, 'overview'] as const,
  queryFn: () => api.getAdminOverview(),
  staleTime: 30_000,
});

export const adminUsersQueryOptions = queryOptions({
  queryKey: [...ADMIN_QUERY_ROOT, 'users'] as const,
  queryFn: () => api.getAdminUsers(),
  staleTime: 30_000,
});

export const adminUnitsQueryOptions = queryOptions({
  queryKey: [...ADMIN_QUERY_ROOT, 'units'] as const,
  queryFn: () => api.getAdminUnits(),
  staleTime: 30_000,
});

export const adminAreasQueryOptions = queryOptions({
  queryKey: [...ADMIN_QUERY_ROOT, 'areas'] as const,
  queryFn: () => api.getAdminAreas(),
  staleTime: 30_000,
});

export function adminAuditLogsQueryOptions(params: {
  page: number;
  action: string;
  search: string;
  dateFrom: string;
  dateTo: string;
  hideSync: boolean;
}) {
  return queryOptions({
    queryKey: [...ADMIN_QUERY_ROOT, 'audit-logs', params] as const,
    queryFn: () => api.getAdminAuditLogs(params),
    staleTime: 15_000,
  });
}

export async function invalidateAdminQueries(qc: QueryClient): Promise<void> {
  await qc.invalidateQueries({ queryKey: ADMIN_QUERY_ROOT });
}
