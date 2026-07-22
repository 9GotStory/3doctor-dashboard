import { useEffect } from 'react'
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import {
  createBrowserRouter,
  redirect,
  RouterProvider,
  type LoaderFunctionArgs,
} from 'react-router-dom'
import { Toaster } from 'sonner'
import { getSessionToken, UNAUTHORIZED_EVENT } from '@/lib/api'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
})

/**
 * authLoader — gates any route behind a session token.
 *
 * Synchronous check (token presence) — actual session validity is verified
 * by useAuth() inside the component. If invalid, the component shows login
 * overlay or redirects.
 *
 * Throwing `redirect()` from a loader tells React Router to navigate
 * before the route component renders.
 */
function authLoader(_args: LoaderFunctionArgs) {
  if (!getSessionToken()) throw redirect('/login')
  return null
}

/**
 * Router — `createBrowserRouter` enables:
 *   - Code splitting via `lazy` (each route in its own chunk)
 *   - Loader-based data fetching + auth gates (preferred over wrapper components)
 *   - Better TypeScript inference for route definitions
 */
const router = createBrowserRouter([
  {
    path: '/login',
    lazy: () => import('@/pages/login-page').then((m) => ({ Component: m.LoginPage })),
  },
  {
    // OAuth callback from Google — public route (no auth gate)
    path: '/auth/callback',
    lazy: () =>
      import('@/pages/auth-callback-page').then((m) => ({ Component: m.AuthCallbackPage })),
  },
  {
    path: '/',
    loader: authLoader,
    lazy: () =>
      import('@/pages/dashboard-page').then((m) => ({ Component: m.DashboardPage })),
  },
  {
    path: '/sync',
    loader: authLoader,
    lazy: () =>
      import('@/pages/sync-console-page').then((m) => ({ Component: m.SyncConsolePage })),
  },
  {
    path: '*',
    lazy: () => import('@/pages/not-found-page').then((m) => ({ Component: m.NotFoundPage })),
  },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <UnauthorizedHandler router={router} />
      <RouterProvider router={router} />
      <Toaster position="top-right" richColors />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}

/**
 * Listens for UNAUTHORIZED_EVENT dispatched by checkUnauthorized() in api.ts.
 * Uses router.navigate() (not useNavigate hook) because this component renders
 * OUTSIDE <RouterProvider> — hooks like useNavigate require router context.
 *
 * The router object from createBrowserRouter() has a .navigate() method that
 * works without context — per React Router v7 data router API.
 */
function UnauthorizedHandler({ router }: { router: ReturnType<typeof createBrowserRouter> }) {
  const qc = useQueryClient()

  useEffect(() => {
    function handleUnauthorized() {
      qc.clear()
      router.navigate('/login', { replace: true })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
  }, [qc, router])

  return null
}
