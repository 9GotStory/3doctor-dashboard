import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { PersonalFilters } from './view';

export const personalSummaryQueryOptions = queryOptions({
  queryKey: ['personalSummary'] as const,
  queryFn: () => api.getPersonalSummary(),
  staleTime: 60_000,
});

export const personalAnalyticsQueryOptions = queryOptions({
  queryKey: ['personalAnalytics'] as const,
  queryFn: () => api.getPersonalAnalytics(),
  staleTime: 60_000,
});

export const personalVulnerableQueryOptions = queryOptions({
  queryKey: ['personalVulnerable'] as const,
  queryFn: () => api.getPersonalVulnerable(),
  staleTime: 60_000,
});

export const personalPopulationQueryOptions = queryOptions({
  queryKey: ['personalPopulation'] as const,
  queryFn: () => api.getPersonalPopulation(),
  staleTime: 60_000,
});

export const personalListQueryOptions = (filters: PersonalFilters) =>
  queryOptions({
    queryKey: ['personalList', filters] as const,
    queryFn: () =>
      api.getPersonalList(
        Object.fromEntries(
          Object.entries(filters)
            .filter(([name, value]) => value !== '' && !(name === 'detailState' && value === 'all'))
            .map(([name, value]) => [name, String(value)]),
        ),
      ),
    staleTime: 30_000,
  });

export const personalDetailQueryOptions = (personalId: string | null) =>
  queryOptions({
    queryKey: ['personalDetail', personalId ?? ''] as const,
    queryFn: () => api.getPersonalDetail(personalId!),
    enabled: Boolean(personalId),
    staleTime: 0,
  });
