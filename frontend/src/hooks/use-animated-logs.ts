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
 * Cleanup: clears pending timeout on unmount or new entries to prevent leaks.
 * On new entries array, animation restarts from 0.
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

    let cancelled = false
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
      window.setTimeout(step, delay)
    }

    step()
    return () => {
      cancelled = true
    }
  }, [entries])

  return entries.slice(0, visibleCount)
}
