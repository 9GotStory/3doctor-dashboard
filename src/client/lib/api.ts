/**
 * Same-origin REST API client for the Cloudflare Worker `/api/*` backend.
 *
 * Security & Auth invariants (ADR-0007):
 *   - Uses `credentials: 'same-origin'` so `HttpOnly; Secure; SameSite=Lax` session cookies
 *     are automatically attached without exposing session tokens to JavaScript (`sessionStorage`
 *     and `?token=` URL handoffs are eliminated).
 *   - Sends `X-Requested-With: 3doctor-spa` + `Content-Type: application/json` on all
 *     state-changing requests to satisfy Worker CSRF middleware (`requireCsrf()`).
 *   - Dispatches `UNAUTHORIZED_EVENT` on HTTP 401 so `<UnauthorizedHandler>` clears
 *     TanStack Query caches and navigates to `/login` cleanly via React Router.
 */

import type { ElderlyGroup } from '@shared/index';
import type { ElderlyTrait } from '@/lib/dashboard-view';
import type {
  AdminAreasResponse,
  AdminAuditLogsResponse,
  AdminBulkAssignVillagesRequest,
  AdminCreateUnitRequest,
  AdminCreateUserRequest,
  AdminOverviewResponse,
  AdminUnitItem,
  AdminUnitsResponse,
  AdminUpdateUnitRequest,
  AdminUpdateUserRequest,
  AdminUpdateVillageRequest,
  AdminUserItem,
  AdminUsersResponse,
  AdminVillageItem,
  AuthLogoutResponse,
  AuthStartResponse,
  AuthUser,
  BudgetYearsResponse,
  CarbSummaryResponse,
  DashboardOverviewResponse,
  DashboardUnitDetailResponse,
  DashboardTrendsResponse,
  DashboardUnitsResponse,
  ElderlySummaryResponse,
  ElderlyPeopleResponse,
  ElderlyResultsResponse,
  ElderlyActionPlanResponse,
  ElderlyScreenedListResponse,
  ElderlyWaitListResponse,
  NcdsLastYearResponse,
  NcdsResponse,
  PersonalAnalyticsResponse,
  PersonalDetailResponse,
  PersonalDoctorGapFilter,
  PersonalListResponse,
  PersonalSummaryResponse,
  PersonalSyncDetailBatchRequest,
  PersonalSyncDetailBatchResponse,
  PersonalSyncListBatchRequest,
  PersonalSyncListBatchResponse,
  PersonalSyncStatusResponse,
  SyncStatusResponse,
  TambonsResponse,
  User,
} from '@/types/api';

/** CSRF header required by Worker `requireCsrf()` on all state-changing cookie requests. */
export const CSRF_HEADER_NAME = 'X-Requested-With' as const;
export const CSRF_HEADER_VALUE = '3doctor-spa' as const;

/** Event name dispatched when an authenticated API call receives HTTP 401. */
export const UNAUTHORIZED_EVENT = '3doctor:unauthorized';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function extractApiError(
  data: unknown,
  fallback: string,
): { code?: string; message: string } {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    const err = (data as { error?: unknown }).error;
    if (typeof err === 'string' && err.trim().length > 0) {
      return { message: err.trim() };
    }
    if (typeof err === 'object' && err !== null) {
      const code =
        'code' in err && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : undefined;
      const message =
        'message' in err && typeof (err as { message?: unknown }).message === 'string'
          ? (err as { message: string }).message.trim()
          : '';
      if (message) {
        return { code, message };
      }
    }
  }
  return { message: fallback };
}

export function dispatchUnauthorized(): void {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname;
  if (path !== '/login' && path !== '/auth/callback') {
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }
}

async function readJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function buildApiUrl(path: string, params?: Record<string, string | undefined>): string {
  const normalizedPath = path.startsWith('/api/')
    ? path
    : `/api${path.startsWith('/') ? path : `/${path}`}`;
  if (!params) return normalizedPath;

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, value);
    }
  }
  const qs = search.toString();
  return qs ? `${normalizedPath}?${qs}` : normalizedPath;
}

interface RequestOptions {
  skipUnauthorizedEvent?: boolean;
}

async function apiGet<T>(
  path: string,
  params?: Record<string, string | undefined>,
  options?: RequestOptions,
): Promise<T> {
  const url = buildApiUrl(path, params);
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await readJsonSafe(res);

  if (res.status === 401) {
    if (!options?.skipUnauthorizedEvent) {
      dispatchUnauthorized();
    }
    const { code, message } = extractApiError(data, `API GET ${path} HTTP 401`);
    throw new ApiError(401, message, code ?? 'UNAUTHORIZED');
  }

  if (!res.ok) {
    const { code, message } = extractApiError(data, `API GET ${path} HTTP ${res.status}`);
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  return apiMutate<T>('POST', path, body, options);
}

export async function apiPatch<T>(
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  return apiMutate<T>('PATCH', path, body, options);
}

async function apiMutate<T>(
  method: 'POST' | 'PATCH',
  path: string,
  body: unknown,
  options?: RequestOptions,
): Promise<T> {
  const url = buildApiUrl(path);
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
    },
    body: JSON.stringify(body),
  });

  const data = await readJsonSafe(res);

  if (res.status === 401) {
    if (!options?.skipUnauthorizedEvent) {
      dispatchUnauthorized();
    }
    const { code, message } = extractApiError(data, `API ${method} ${path} HTTP 401`);
    throw new ApiError(401, message, code ?? 'UNAUTHORIZED');
  }

  if (!res.ok) {
    const { code, message } = extractApiError(data, `API ${method} ${path} HTTP ${res.status}`);
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

/**
 * Exchange Google OAuth authorization code + PKCE state for an HttpOnly session cookie.
 * Called by `/auth/callback`. Returns `{ authorized: false, error }` on 400/401/403
 * without dispatching `UNAUTHORIZED_EVENT` so the callback page can display the exact reason.
 */
export async function exchangeOAuthCode(code: string, state: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/exchange', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
    },
    body: JSON.stringify({ code, state }),
  });

  const data = await readJsonSafe(res);

  if (res.ok && typeof data === 'object' && data !== null && 'authorized' in data) {
    return data as AuthUser;
  }

  if (
    (res.status === 400 || res.status === 401 || res.status === 403) &&
    typeof data === 'object' &&
    data !== null &&
    'authorized' in data &&
    (data as { authorized?: unknown }).authorized === false
  ) {
    return data as AuthUser;
  }

  const { code: errCode, message } = extractApiError(
    data,
    `API POST /auth/exchange HTTP ${res.status}`,
  );
  throw new ApiError(res.status, message, errCode);
}

/**
 * Verify current cookie-backed session via `GET /api/auth/me`.
 * Returns `{ authorized: false, error }` on HTTP 401 and dispatches `UNAUTHORIZED_EVENT`
 * unless `silent: true` (used by route loaders that throw `redirect('/login')` directly).
 */
async function getMe(options?: { silent?: boolean }): Promise<User> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await readJsonSafe(res);

  if (res.status === 401) {
    if (!options?.silent) {
      dispatchUnauthorized();
    }
    const { message } = extractApiError(data, 'unauthorized');
    return { authorized: false, error: message };
  }

  if (!res.ok) {
    const { code, message } = extractApiError(data, `API GET /auth/me HTTP ${res.status}`);
    throw new ApiError(res.status, message, code);
  }

  return data as User;
}

interface AreaParams {
  budgetYear?: string;
  tambons: string[];
  units: string[];
}

/** `buildApiUrl` leaves empty values out. */
const toAreaQuery = ({ budgetYear, tambons, units }: AreaParams) => ({
  budgetYear,
  tambon: tambons.join(','),
  unit: units.join(','),
});

/**
 * Public same-origin REST API surface.
 */
export const api = {
  // Auth
  startOAuth: () => apiPost<AuthStartResponse>('/auth/start', {}, { skipUnauthorizedEvent: true }),
  exchangeCode: (code: string, state: string) => exchangeOAuthCode(code, state),
  getMe,
  logout: () => apiPost<AuthLogoutResponse>('/auth/logout', {}, { skipUnauthorizedEvent: true }),

  // Dashboard data
  getBudgetYears: () => apiGet<BudgetYearsResponse>('/budget-years'),
  getTambons: (budgetYear?: string) =>
    apiGet<TambonsResponse>('/tambons', budgetYear ? { budgetYear } : undefined),
  getDashboardUnits: (budgetYear?: string) =>
    apiGet<DashboardUnitsResponse>('/dashboard/units', budgetYear ? { budgetYear } : undefined),
  getDashboardOverview: (params?: { budgetYear?: string; tambons?: string[]; units?: string[] }) =>
    apiGet<DashboardOverviewResponse>('/dashboard/overview', {
      ...(params?.budgetYear ? { budgetYear: params.budgetYear } : {}),
      ...(params?.tambons && params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
      ...(params?.units && params.units.length > 0 ? { unit: params.units.join(',') } : {}),
    }),
  getDashboardUnitDetail: (params: { budgetYear: string; unitCode: string; tambons: string[] }) =>
    apiGet<DashboardUnitDetailResponse>('/dashboard/unit-detail', {
      budgetYear: params.budgetYear,
      unit: params.unitCode,
      ...(params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
    }),
  getDashboardTrends: (params?: {
    budgetYear?: string;
    days?: 30 | 90 | 365;
    tambons?: string[];
    units?: string[];
  }) =>
    apiGet<DashboardTrendsResponse>('/dashboard/trends', {
      ...(params?.budgetYear ? { budgetYear: params.budgetYear } : {}),
      ...(params?.days ? { days: String(params.days) } : {}),
      ...(params?.tambons && params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
      ...(params?.units && params.units.length > 0 ? { unit: params.units.join(',') } : {}),
    }),
  getNcdsJson: (budgetYear?: string) =>
    apiGet<NcdsResponse>('/ncds', { ...(budgetYear ? { budgetYear } : {}), care: '1' }),
  getNcdsLastYear: (params: { budgetYear: string; tambons: string[]; units: string[] }) =>
    apiGet<NcdsLastYearResponse>('/ncds/last-year', {
      budgetYear: params.budgetYear,
      ...(params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
      ...(params.units.length > 0 ? { unit: params.units.join(',') } : {}),
    }),
  getCarbSummary: (area: AreaParams) =>
    apiGet<CarbSummaryResponse>('/carb/summary', toAreaQuery(area)),
  getElderlySummary: (area: AreaParams) =>
    apiGet<ElderlySummaryResponse>('/elderly/summary', toAreaQuery(area)),
  getElderlyResults: (area: AreaParams) =>
    apiGet<ElderlyResultsResponse>('/elderly/results', toAreaQuery(area)),
  getElderlyPeople: ({
    group,
    only,
    dimension,
    page,
    ...area
  }: AreaParams & {
    /** `null` = every group. */
    group: ElderlyGroup | null;
    only: readonly ElderlyTrait[];
    /** At risk in this one of the nine, from 1. */
    dimension: number | null;
    page: number;
  }) =>
    apiGet<ElderlyPeopleResponse>('/elderly/people', {
      ...toAreaQuery(area),
      ...(group && { group }),
      ...(dimension && { dimension: String(dimension) }),
      ...Object.fromEntries(only.map((trait) => [trait, '1'])),
      page: String(page),
    }),
  getElderlyScreened: (
    page = 1,
    tambon: string | string[] = '',
    resultFilter = '',
    budgetYear?: string,
    units?: string[],
  ) => {
    const tambonParam = Array.isArray(tambon) ? tambon.join(',') : tambon;
    return apiGet<ElderlyScreenedListResponse>('/elderly/screened', {
      page: String(page),
      ...(tambonParam ? { tambon: tambonParam } : {}),
      ...(units && units.length > 0 ? { unit: units.join(',') } : {}),
      ...(resultFilter ? { resultFilter } : {}),
      ...(budgetYear ? { budgetYear } : {}),
    });
  },
  getElderlyWait: (params?: {
    page?: number;
    tambons?: string[];
    units?: string[];
    village?: string;
    screenerHash?: string;
    search?: string;
    sort?: string;
    budgetYear?: string;
  }) =>
    apiGet<ElderlyWaitListResponse>('/elderly/wait', {
      page: String(params?.page ?? 1),
      ...(params?.tambons && params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
      ...(params?.units && params.units.length > 0 ? { unit: params.units.join(',') } : {}),
      ...(params?.village ? { village: params.village } : {}),
      ...(params?.screenerHash ? { screenerHash: params.screenerHash } : {}),
      ...(params?.search ? { search: params.search } : {}),
      ...(params?.sort ? { sort: params.sort } : {}),
      ...(params?.budgetYear ? { budgetYear: params.budgetYear } : {}),
    }),
  getElderlyActionPlan: (params?: { tambons?: string[]; units?: string[]; budgetYear?: string }) =>
    apiGet<ElderlyActionPlanResponse>('/elderly/action-plan', {
      ...(params?.tambons && params.tambons.length > 0 ? { tambon: params.tambons.join(',') } : {}),
      ...(params?.units && params.units.length > 0 ? { unit: params.units.join(',') } : {}),
      ...(params?.budgetYear ? { budgetYear: params.budgetYear } : {}),
    }),

  // Sync console metadata
  getSyncStatus: (budgetYear?: string) =>
    apiGet<SyncStatusResponse>('/sync/status', budgetYear ? { budgetYear } : undefined),
  getPersonalSyncStatus: () => apiGet<PersonalSyncStatusResponse>('/sync/personal/status'),
  syncPersonalListBatch: (body: Partial<PersonalSyncListBatchRequest>) =>
    apiPost<PersonalSyncListBatchResponse>('/sync/personal/sync-list-batch', body),
  syncPersonalDetailBatch: (body: Partial<PersonalSyncDetailBatchRequest>) =>
    apiPost<PersonalSyncDetailBatchResponse>('/sync/personal/sync-detail-batch', body),

  // Personal Registry (SUPER_ADMIN / ADMIN read-only)
  getPersonalSummary: () => apiGet<PersonalSummaryResponse>('/personal/summary'),
  getPersonalAnalytics: () => apiGet<PersonalAnalyticsResponse>('/personal/analytics'),
  getPersonalList: (params: {
    page?: number;
    hospcode?: string;
    tambon?: string;
    status?: string;
    elderlyGroup?: string;
    oskStatus?: string;
    disease?: string;
    doctorGap?: PersonalDoctorGapFilter;
    detailState?: 'all' | 'synced' | 'pending';
    activeState?: 'active' | 'inactive' | 'all';
    search?: string;
  }) =>
    apiGet<PersonalListResponse>('/personal', {
      page: params.page ? String(params.page) : undefined,
      hospcode: params.hospcode,
      tambon: params.tambon,
      status: params.status,
      elderlyGroup: params.elderlyGroup,
      oskStatus: params.oskStatus,
      disease: params.disease,
      doctorGap: params.doctorGap,
      detailState: params.detailState,
      activeState: params.activeState,
      search: params.search,
    }),
  getPersonalDetail: (personalId: string) =>
    apiGet<PersonalDetailResponse>(`/personal/${encodeURIComponent(personalId)}`),

  // Admin Portal (SUPER_ADMIN only)
  getAdminOverview: () => apiGet<AdminOverviewResponse>('/admin/overview'),
  getAdminUsers: () => apiGet<AdminUsersResponse>('/admin/users'),
  createAdminUser: (body: AdminCreateUserRequest) => apiPost<AdminUserItem>('/admin/users', body),
  updateAdminUser: (email: string, body: AdminUpdateUserRequest) =>
    apiPatch<AdminUserItem>(`/admin/users/${encodeURIComponent(email)}`, body),
  getAdminUnits: () => apiGet<AdminUnitsResponse>('/admin/units'),
  createAdminUnit: (body: AdminCreateUnitRequest) => apiPost<AdminUnitItem>('/admin/units', body),
  updateAdminUnit: (code: string, body: AdminUpdateUnitRequest) =>
    apiPatch<AdminUnitItem>(`/admin/units/${encodeURIComponent(code)}`, body),
  getAdminAreas: () => apiGet<AdminAreasResponse>('/admin/areas'),
  updateAdminVillage: (code: string, body: AdminUpdateVillageRequest) =>
    apiPatch<AdminVillageItem>(`/admin/villages/${encodeURIComponent(code)}`, body),
  bulkAssignAdminVillages: (body: AdminBulkAssignVillagesRequest) =>
    apiPost<{ updatedCount: number; unitCode: string }>('/admin/villages/bulk-assign', body),
  getAdminAuditLogs: (params: {
    page?: number;
    action?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    hideSync?: boolean;
  }) =>
    apiGet<AdminAuditLogsResponse>('/admin/audit-logs', {
      page: params.page ? String(params.page) : undefined,
      action: params.action,
      search: params.search,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      hideSync: params.hideSync ? '1' : undefined,
    }),
};
