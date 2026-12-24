import { useCallback, useContext } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext } from 'react-router';

/**
 * useLatestSearchParams — returns a getter for the query string as it is now, not as last rendered.
 *
 * React Router renders URL changes in a transition, so a second click can arrive while
 * `useSearchParams()`, and the `prev` of its functional setter, still hold the old value. Build the
 * next URL from this getter in event handlers and effects; keep rendering from `useSearchParams()`.
 *
 * It reads the router instead of remembering the last write, because Back can undo a write
 * before it is ever rendered. The router context is exported as `UNSAFE_`, so a React Router upgrade
 * may rename it; the "#59" page tests cover the behaviour.
 */
export function useLatestSearchParams(): () => URLSearchParams {
  const router = useContext(DataRouterContext)?.router;
  if (!router) throw new Error('useLatestSearchParams must be used inside a <RouterProvider>');
  return useCallback(() => new URLSearchParams(router.state.location.search), [router]);
}
