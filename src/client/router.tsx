import { isDistrictRole, ROLES } from '@shared/index';
import {
  redirect,
  type LoaderFunctionArgs,
  type RouteObject,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';
import type { QueryClient } from '@tanstack/react-query';
import { RouteHydrateFallback } from '@/components/route-fallback';
import { authQueryOptions } from '@/features/auth/queries';
import { api } from '@/lib/api';
import { rememberReturnPath } from '@/lib/return-path';
import type { User } from '@/types/api';

/**
 * Verifies the HttpOnly cookie session via `/api/auth/me` (silently so the
 * loader owns the redirect cleanly without firing a duplicate UNAUTHORIZED_EVENT).
 * Caches authorized user into TanStack Query so `useAuth()` resolves immediately.
 */
const AUTH_LOADER_STALE_MS = 5 * 60 * 1000;

async function resolveAuthenticatedUser(queryClient: QueryClient): Promise<User | null> {
  try {
    const state = queryClient.getQueryState<User | null>(authQueryOptions.queryKey);
    const isFresh =
      state !== undefined &&
      state.dataUpdatedAt > 0 &&
      Date.now() - state.dataUpdatedAt < AUTH_LOADER_STALE_MS;
    if (isFresh && state.data?.authorized) {
      return state.data;
    }

    const me = await api.getMe({ silent: true });
    if (me.authorized) {
      queryClient.setQueryData(authQueryOptions.queryKey, me);
      return me;
    }
  } catch {
    // Fail-closed: network or unexpected server error treats user as unauthenticated
  }

  queryClient.removeQueries({ queryKey: authQueryOptions.queryKey });
  return null;
}

/** Sends a signed-out user to `/login`, remembering the requested page (ADR-0014). */
function redirectToLogin(request: Request): Response {
  const { pathname, search } = new URL(request.url);
  rememberReturnPath(`${pathname}${search}`);
  return redirect('/login');
}

/** Filters live in the query string; changing one is not a page visit to re-authorize. */
function isPageVisit({ currentUrl, nextUrl }: ShouldRevalidateFunctionArgs): boolean {
  return currentUrl.pathname !== nextUrl.pathname;
}

export function createAppRoutes(queryClient: QueryClient): RouteObject[] {
  async function authLoader({ request }: LoaderFunctionArgs) {
    const user = await resolveAuthenticatedUser(queryClient);
    if (!user) throw redirectToLogin(request);
    return null;
  }

  async function superAdminLoader({ request }: LoaderFunctionArgs) {
    const user = await resolveAuthenticatedUser(queryClient);
    if (!user) throw redirectToLogin(request);
    if (user.role !== ROLES.SUPER_ADMIN) throw redirect('/');
    return null;
  }

  async function districtAdminLoader({ request }: LoaderFunctionArgs) {
    const user = await resolveAuthenticatedUser(queryClient);
    if (!user) throw redirectToLogin(request);
    if (!isDistrictRole(user)) throw redirect('/');
    return null;
  }

  return [
    {
      path: '/login',
      HydrateFallback: RouteHydrateFallback,
      lazy: () => import('@/pages/login-page').then((m) => ({ Component: m.LoginPage })),
    },
    {
      // OAuth callback from Google — public route (no auth gate)
      path: '/auth/callback',
      HydrateFallback: RouteHydrateFallback,
      lazy: () =>
        import('@/pages/auth-callback-page').then((m) => ({ Component: m.AuthCallbackPage })),
    },
    {
      path: '/',
      loader: authLoader,
      shouldRevalidate: isPageVisit,
      HydrateFallback: RouteHydrateFallback,
      lazy: () => import('@/pages/dashboard-page').then((m) => ({ Component: m.DashboardPage })),
    },
    {
      path: '/personal',
      loader: districtAdminLoader,
      shouldRevalidate: isPageVisit,
      HydrateFallback: RouteHydrateFallback,
      lazy: () => import('@/pages/personal-page').then((m) => ({ Component: m.PersonalPage })),
    },
    {
      path: '/admin',
      loader: superAdminLoader,
      HydrateFallback: RouteHydrateFallback,
      lazy: () => import('@/pages/admin-page').then((m) => ({ Component: m.AdminPage })),
    },
    {
      path: '/sync',
      loader: superAdminLoader,
      HydrateFallback: RouteHydrateFallback,
      lazy: () =>
        import('@/pages/sync-console-page').then((m) => ({ Component: m.SyncConsolePage })),
    },
    {
      path: '*',
      HydrateFallback: RouteHydrateFallback,
      lazy: () => import('@/pages/not-found-page').then((m) => ({ Component: m.NotFoundPage })),
    },
  ];
}
