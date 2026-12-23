import { queryOptions } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { PersonalDoctorGapFilter } from '@/types/api';

export interface PersonalListQueryParams {
  page: number;
  hospcode: string;
  tambon: string;
  status: string;
  elderlyGroup: string;
  oskStatus: string;
  disease: string;
  doctorGap: '' | PersonalDoctorGapFilter;
  detailState: 'all' | 'synced' | 'pending';
  activeState: 'active' | 'inactive' | 'all';
  search: string;
}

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

export const personalListQueryOptions = (params: PersonalListQueryParams) =>
  queryOptions({
    queryKey: ['personalList', params] as const,
    queryFn: () =>
      api.getPersonalList({
        page: params.page,
        hospcode: params.hospcode || undefined,
        tambon: params.tambon || undefined,
        status: params.status || undefined,
        elderlyGroup: params.elderlyGroup || undefined,
        oskStatus: params.oskStatus || undefined,
        disease: params.disease || undefined,
        doctorGap: params.doctorGap || undefined,
        detailState: params.detailState !== 'all' ? params.detailState : undefined,
        activeState: params.activeState,
        search: params.search || undefined,
      }),
    staleTime: 30_000,
  });

export const personalDetailQueryOptions = (personalId: string | null) =>
  queryOptions({
    queryKey: ['personalDetail', personalId ?? ''] as const,
    queryFn: () => api.getPersonalDetail(personalId!),
    enabled: Boolean(personalId),
    staleTime: 0,
  });
