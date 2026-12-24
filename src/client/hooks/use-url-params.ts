import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router';

export type HistoryMode = 'push' | 'replace';

/**
 * useUrlParams — page state kept in the query string, with an explicit history mode per update.
 *
 * Ignores an update that is already under way: navigation completes asynchronously, and Radix Tabs
 * reports one click twice (mousedown, then focus), which would otherwise push two history entries.
 */
export function useUrlParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const pendingRef = useRef<string | null>(null);

  useEffect(() => {
    pendingRef.current = null;
  }, [locationKey]);

  const updateUrlParams = useCallback(
    (next: URLSearchParams, history: HistoryMode) => {
      const target = next.toString();
      if (target === (pendingRef.current ?? searchParams.toString())) return;
      pendingRef.current = target;
      setSearchParams(next, { replace: history === 'replace' });
    },
    [searchParams, setSearchParams],
  );

  return [searchParams, updateUrlParams] as const;
}
