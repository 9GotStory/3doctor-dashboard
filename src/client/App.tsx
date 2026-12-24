import { useEffect, useRef } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { createBrowserRouter, RouterProvider, type DataRouter } from 'react-router';
import { Toaster } from 'sonner';
import { UNAUTHORIZED_EVENT } from '@/lib/api';
import { rememberReturnPath } from '@/lib/return-path';
import { createAppRoutes } from './router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

const router = createBrowserRouter(createAppRoutes(queryClient));

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <UnauthorizedHandler router={router} />
      <RouterProvider router={router} />
      <Toaster position="top-right" richColors />
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  );
}

/**
 * Listens for UNAUTHORIZED_EVENT dispatched by `api.ts` on HTTP 401.
 * Uses `router.navigate()` directly because this component renders outside `<RouterProvider>`.
 */
export function UnauthorizedHandler({ router: activeRouter }: { router: DataRouter }) {
  const qc = useQueryClient();
  const handlingRef = useRef(false);

  useEffect(() => {
    function handleUnauthorized() {
      if (handlingRef.current) return;
      handlingRef.current = true;
      const { pathname, search } = activeRouter.state.location;
      rememberReturnPath(`${pathname}${search}`);
      void (async () => {
        try {
          await qc.cancelQueries();
          await activeRouter.navigate('/login', { replace: true });
          qc.clear();
        } finally {
          handlingRef.current = false;
        }
      })();
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [qc, activeRouter]);

  return null;
}

export default App;
