import { useEffect, useState } from 'react';

/**
 * useElapsedSeconds — counts seconds elapsed since `active` became true.
 * Returns 0 immediately when inactive or at the start of a new active run,
 * avoiding any 1-frame stale value flash between consecutive runs.
 */
export function useElapsedSeconds(active: boolean): number {
  const [state, setState] = useState<{ active: boolean; elapsed: number }>({
    active,
    elapsed: 0,
  });

  useEffect(() => {
    if (!active) return;

    const start = Date.now();
    const id = window.setInterval(() => {
      setState({ active: true, elapsed: Math.floor((Date.now() - start) / 1000) });
    }, 1000);

    return () => {
      window.clearInterval(id);
      setState({ active: false, elapsed: 0 });
    };
  }, [active]);

  return active && state.active ? state.elapsed : 0;
}
