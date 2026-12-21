import { useEffect, useRef, useState } from 'react';

interface LogLike {
  msg: string;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * useAnimatedLogs — reveals log entries smoothly while supporting both:
 *   1. Batch updates (staggered 40ms/200ms reveal), and
 *   2. Real-time streaming appends (advances smoothly without resetting already-visible lines).
 *
 * Scopes `visibleCount` by the identity of `entries[0]` so clearing/starting a new batch
 * never flashes stale counts and remains safe under React 19 StrictMode double-effects.
 */
export function useAnimatedLogs<T extends LogLike>(entries: T[], onComplete?: () => void): T[] {
  const firstEntry = entries[0];
  const [revealState, setRevealState] = useState<{ batchHead: T | undefined; count: number }>({
    batchHead: firstEntry,
    count: 0,
  });
  const onCompleteRef = useRef(onComplete);
  const reduceMotion = prefersReducedMotion();

  const currentVisible =
    revealState.batchHead === firstEntry ? Math.min(revealState.count, entries.length) : 0;

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (entries.length === 0) {
      return;
    }

    if (reduceMotion) {
      onCompleteRef.current?.();
      return;
    }

    let cancelled = false;
    let pendingTimeout: number | undefined;
    let cursor = currentVisible;

    function step() {
      if (cancelled) return;
      if (cursor >= entries.length) {
        onCompleteRef.current?.();
        return;
      }
      const entry = entries[cursor];
      cursor += 1;
      setRevealState({ batchHead: firstEntry, count: cursor });
      if (!entry || cursor >= entries.length) {
        if (cursor >= entries.length) {
          onCompleteRef.current?.();
        }
        return;
      }
      const isWait =
        entry.msg.includes('รอ') || entry.msg.includes('sleep') || entry.msg.includes('⏳');
      const delay = isWait ? 200 : 40;
      pendingTimeout = window.setTimeout(step, delay);
    }

    pendingTimeout = window.setTimeout(step, 0);
    return () => {
      cancelled = true;
      if (pendingTimeout !== undefined) {
        window.clearTimeout(pendingTimeout);
      }
    };
    // Intentionally drive stepping from `entries` & `firstEntry` rather than `currentVisible`
    // so each step schedules the next timer once instead of restarting the effect per line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, firstEntry, reduceMotion]);

  if (entries.length === 0) return entries;
  if (reduceMotion) return entries;
  return entries.slice(0, currentVisible);
}
