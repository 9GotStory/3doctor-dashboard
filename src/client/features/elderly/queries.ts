import { queryOptions, keepPreviousData } from '@tanstack/react-query';
import { api, type ElderlyListQuery } from '@/lib/api';

const STALE_TIME = 5 * 60 * 1000;

/** Under `elderly`, which a finished sync refreshes as a whole, like the next one. */
export const elderlySummaryQueryOptions = (
  budgetYear: string | undefined,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    queryKey: [
      'elderly',
      'summary',
      budgetYear ?? '',
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () => api.getElderlySummary({ budgetYear, tambons, units }),
    staleTime: STALE_TIME,
    // The Worker adds up each area, so a filter asks again; the page stays until the answer
    placeholderData: keepPreviousData,
  });

export const elderlyPeopleQueryOptions = (list: ElderlyListQuery & { page: number }) =>
  queryOptions({
    queryKey: [
      'elderly',
      'people',
      { ...list, tambons: [...list.tambons].sort(), units: [...list.units].sort() },
    ] as const,
    queryFn: () => api.getElderlyPeople(list),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });

/** Every อสม., with the token of their work sheet. */
export const elderlyVolunteersQueryOptions = (
  budgetYear: string,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    queryKey: [
      'elderly',
      'volunteers',
      budgetYear,
      [...tambons].sort(),
      [...units].sort(),
    ] as const,
    queryFn: () => api.getElderlyVolunteers({ budgetYear, tambons, units }),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });

/** Counts of ผลการคัดกรอง. */
export const elderlyResultsQueryOptions = (
  budgetYear: string,
  tambons: string[],
  units: string[],
) =>
  queryOptions({
    queryKey: ['elderly', 'results', budgetYear, [...tambons].sort(), [...units].sort()] as const,
    queryFn: () => api.getElderlyResults({ budgetYear, tambons, units }),
    staleTime: STALE_TIME,
    placeholderData: keepPreviousData,
  });
