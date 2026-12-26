import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { PersonalFilters, VolunteerView } from './view';

export const personalSummaryQueryOptions = queryOptions({
  queryKey: ['personalSummary'] as const,
  queryFn: () => api.getPersonalSummary(),
  staleTime: 60_000,
});

export const personalCompletenessQueryOptions = queryOptions({
  queryKey: ['personalCompleteness'] as const,
  queryFn: () => api.getPersonalCompleteness(),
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

export const personalDoctorsQueryOptions = queryOptions({
  queryKey: ['personalDoctors'] as const,
  queryFn: () => api.getPersonalDoctors(),
  staleTime: 60_000,
});

export const personalVolunteersQueryOptions = ({
  volunteerUnit,
  load,
  volunteerPage,
}: Omit<VolunteerView, 'show'>) =>
  queryOptions({
    queryKey: ['personalVolunteers', volunteerUnit, load, volunteerPage] as const,
    queryFn: () =>
      api.getPersonalVolunteers({
        page: String(volunteerPage),
        ...(volunteerUnit && { hospcode: volunteerUnit }),
        ...(load && { load }),
      }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

/** The filters as the API reads them. */
export const toListParams = (filters: PersonalFilters) =>
  Object.fromEntries(
    Object.entries(filters)
      .filter(([name, value]) => value !== '' && !(name === 'detailState' && value === 'all'))
      .map(([name, value]) => [name, String(value)]),
  );

export const personalListQueryOptions = (filters: PersonalFilters) =>
  queryOptions({
    queryKey: ['personalList', filters] as const,
    queryFn: () => api.getPersonalList(toListParams(filters)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

export const personalDetailQueryOptions = (personalId: string | null) =>
  queryOptions({
    queryKey: ['personalDetail', personalId ?? ''] as const,
    queryFn: () => api.getPersonalDetail(personalId!),
    enabled: Boolean(personalId),
    staleTime: 0,
    // Each request writes to the audit log, so opening the dialog sends exactly one: never a second
    // by itself, and never none because an earlier answer is still in the cache
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
