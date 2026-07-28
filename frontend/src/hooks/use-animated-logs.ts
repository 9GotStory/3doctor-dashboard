import { useEffect, useRef, useState } from 'react'

interface LogLike {
  msg: string
}

/**
 * useAnimatedLogs — reveal log entries one-by-one with staggered timing.
 * Mimics legacy sync.html animateLogs() so logs "stream" rather than dump.
 *
 * Timing:
 *   - 40ms default (visual typing feel)
 *   - 200ms if message contains wait/sleep cue (รอ / sleep / ⏳)
 *
 * Accessibility:
 *   - When `prefers-reduced-motion: reduce` is set, all entries are shown
 *     immediately with no staggered delay.
 *
 * Cleanup:
 *   - Captures each setTimeout ID and clears it on unmount/new-entries
 *     to prevent leaks (per React docs Effect cleanup pattern).
 *   - On new entries array, animation restarts from 0.
 */
export function useAnimatedLogs<T extends LogLike>(
  entries: T[],
  onComplete?: () => void
): T[] {
  const [visibleCount, setVisibleCount] = useState(0)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    setVisibleCount(0)
    if (entries.length === 0) return

    // Respect prefers-reduced-motion: skip animation entirely
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) {
      setVisibleCount(entries.length)
      onCompleteRef.current?.()
      return
    }

    let cancelled = false
    let pendingTimeout: number | undefined
    let i = 0

    function step() {
      if (cancelled) return
      if (i >= entries.length) {
        onCompleteRef.current?.()
        return
      }
      const entry = entries[i]
      i++
      setVisibleCount(i)
      const isWait =
        entry.msg.includes('รอ') ||
        entry.msg.includes('sleep') ||
        entry.msg.includes('⏳')
      const delay = isWait ? 200 : 40
      pendingTimeout = window.setTimeout(step, delay)
    }

    step()
    return () => {
      cancelled = true
      if (pendingTimeout !== undefined) {
        clearTimeout(pendingTimeout)
      }
    }
  }, [entries])

  return entries.slice(0, visibleCount)
}
